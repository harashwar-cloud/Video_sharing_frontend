import React, { useEffect, useState } from 'react';
import { Lock, Plus, Users } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import type { MediaVideoItem } from '../../context/MediaPlaybackContext';
import { api, type RoomSummary } from '../../services/api';
import { classifyRoomJoinError, markRoomJustJoined, normalizeRoomCode } from '../../utils/roomAccess.ts';
import { AlertBanner, Button, Dialog, InputField } from '../ui';

interface WatchTogetherModalProps {
  open: boolean;
  onClose: () => void;
  video: MediaVideoItem | null;
  isAdmin: boolean;
  rooms: RoomSummary[];
}

export const WatchTogetherModal: React.FC<WatchTogetherModalProps> = ({
  open,
  onClose,
  video,
  isAdmin,
  rooms,
}) => {
  const navigate = useNavigate();
  const [roomName, setRoomName] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [joinPassword, setJoinPassword] = useState('');
  const [joinNeedsPassword, setJoinNeedsPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setError('');
    setRoomPassword('');
    setJoinPassword('');
    setJoinNeedsPassword(false);
    if (video) {
      setRoomName(`${video.title.slice(0, 36)} Room`);
    } else {
      setRoomName('Movbee Watch Party');
    }
  }, [open, video]);

  const handleCreateWithVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roomName.trim() || !isAdmin) return;
    setBusy(true);
    setError('');
    try {
      const created = await api.createRoom(roomName.trim(), roomPassword || undefined);
      if (video) {
        try {
          await api.changeVideo(created.code, video.id);
        } catch {
          // Room creation succeeded; user can still select video inside the room
        }
      }
      onClose();
      navigate(`/room/${created.code}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to start watch room.');
    } finally {
      setBusy(false);
    }
  };

  const handleJoinCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = normalizeRoomCode(joinCode);
    if (!code) return;
    setBusy(true);
    setError('');
    try {
      const joined = await api.joinRoom(code, joinPassword || undefined);
      markRoomJustJoined(joined.code);
      onClose();
      navigate(`/room/${joined.code}`);
    } catch (err: unknown) {
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required' || classified.kind === 'incorrect_password') {
        setJoinNeedsPassword(true);
      }
      setError(classified.message || 'Unable to join room.');
    } finally {
      setBusy(false);
    }
  };

  const handleOpenExistingRoom = async (room: RoomSummary) => {
    setBusy(true);
    setError('');
    try {
      const joined = await api.joinRoom(room.code);
      markRoomJustJoined(joined.code);
      onClose();
      navigate(`/room/${joined.code}`);
    } catch (err: unknown) {
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required') {
        setJoinCode(room.code);
        setJoinNeedsPassword(true);
        setError('This room requires a password. Enter it below to continue.');
      } else {
        setError(classified.message || 'Unable to enter room.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={video ? `Watch "${video.title}" Together` : 'Start Watch Together Session'}
      subtitle={
        isAdmin
          ? 'Create a synchronized watch room or jump straight into an active session.'
          : 'Enter a room code or pick an active room below to watch together in sync.'
      }
    >
      <div className="space-y-5">
        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        {isAdmin && (
          <form onSubmit={handleCreateWithVideo} className="space-y-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4">
            <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
              <Plus className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
              Create New Watch Room
            </h3>
            <InputField
              label="Room name"
              value={roomName}
              onChange={(e) => setRoomName(e.target.value)}
              placeholder="Friday Movie Night"
              required
              disabled={busy}
            />
            <InputField
              label="Room password (optional)"
              type="password"
              value={roomPassword}
              onChange={(e) => setRoomPassword(e.target.value)}
              placeholder="Leave blank for open room"
              autoComplete="new-password"
              disabled={busy}
            />
            <Button type="submit" variant="primary" fullWidth loading={busy}>
              Launch Synchronized Room
            </Button>
          </form>
        )}

        <form onSubmit={handleJoinCode} className="space-y-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4">
          <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
            Join Active Room by Code
          </h3>
          <InputField
            label="Room code"
            value={joinCode}
            onChange={(e) => {
              setJoinCode(normalizeRoomCode(e.target.value));
              setJoinNeedsPassword(false);
            }}
            placeholder="e.g. ABCD12"
            maxLength={12}
            className="uppercase tracking-widest font-mono"
            required
            disabled={busy}
          />
          {joinNeedsPassword && (
            <InputField
              label="Room password"
              type="password"
              value={joinPassword}
              onChange={(e) => setJoinPassword(e.target.value)}
              placeholder="Enter room password"
              required
              disabled={busy}
            />
          )}
          <Button type="submit" variant="secondary" fullWidth loading={busy}>
            Join Room
          </Button>
        </form>

        {rooms.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
              Active Rooms ({rooms.length})
            </p>
            <div className="max-h-40 overflow-y-auto space-y-1.5 pr-1">
              {rooms.slice(0, 6).map((rm) => (
                <button
                  key={rm.code}
                  type="button"
                  disabled={busy}
                  onClick={() => handleOpenExistingRoom(rm)}
                  className="w-full flex items-center justify-between gap-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] px-3 py-2 text-left transition-colors"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold text-[var(--mb-text-primary)] truncate">{rm.name}</p>
                    <p className="text-[11px] font-mono text-[var(--mb-text-muted)]">{rm.code}</p>
                  </div>
                  <span className="shrink-0 inline-flex items-center gap-1 text-xs text-[var(--mb-accent-secondary)]">
                    {rm.isPasswordProtected && <Lock className="h-3 w-3 text-amber-500" aria-hidden="true" />}
                    Enter
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </div>
    </Dialog>
  );
};
