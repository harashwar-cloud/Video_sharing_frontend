import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Globe, Key, Lock, PlaySquare, Plus, RefreshCw, Tv, Users } from 'lucide-react';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { RoomCard, SectionHeader } from '../components/media';
import {
  AlertBanner,
  Button,
  ConfirmDialog,
  EmptyState,
  InputField,
  PageHeader,
  SkeletonBlock,
} from '../components/ui';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import {
  classifyRoomJoinError,
  markRoomJustJoined,
  normalizeRoomCode,
  resolveRoomsIntent,
} from '../utils/roomAccess.ts';
import type { UserProfileResponse } from '../utils/authValidation.ts';

export const RoomsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const showToast = useToast();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const intent = resolveRoomsIntent(searchParams, isAdmin);
  const isBrowserIntent = intent === 'browser';

  const [roomActionTab, setRoomActionTab] = useState<'create' | 'join'>(() => {
    const startIntent = resolveRoomsIntent(searchParams, getRole() === 'ROLE_ADMIN');
    if (startIntent === 'join') return 'join';
    return getRole() === 'ROLE_ADMIN' ? 'create' : 'join';
  });

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [newRoomName, setNewRoomName] = useState(() =>
    isBrowserIntent ? 'Shared Browser Session' : ''
  );
  const [newRoomPassword, setNewRoomPassword] = useState('');
  const [creatingRoom, setCreatingRoom] = useState(false);

  const [joinRoomCode, setJoinRoomCode] = useState('');
  const [joinRoomPassword, setJoinRoomPassword] = useState('');
  const [joinPasswordRequired, setJoinPasswordRequired] = useState(false);
  const [joiningRoom, setJoiningRoom] = useState(false);

  const [roomToEnd, setRoomToEnd] = useState<RoomSummary | null>(null);
  const [endingRoom, setEndingRoom] = useState(false);

  const loadRooms = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const list = await api.getRooms();
      setRooms(Array.isArray(list) ? list.filter((r) => r.active) : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load active watch rooms.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const nextIntent = resolveRoomsIntent(searchParams, isAdmin);
    if (nextIntent === 'join') {
      setRoomActionTab('join');
    } else if (nextIntent === 'create' && isAdmin) {
      setRoomActionTab('create');
    } else if (nextIntent === 'browser') {
      setRoomActionTab(isAdmin ? 'create' : 'join');
      setNewRoomName((prev) => prev || 'Shared Browser Session');
    }
  }, [searchParams, isAdmin]);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    api
      .getCurrentUser()
      .then((me) => {
        if (cancelled) return;
        setUserProfile(me);
        setRole(me.role);
        setAuthData(token, me.username, me.role, Boolean(me.isTeamMember));
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    void loadRooms();
  }, [loadRooms]);

  const handleCreateRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newRoomName.trim() || !isAdmin) return;
    setCreatingRoom(true);
    setError('');
    setSuccessMsg('');
    try {
      const created = await api.createRoom(newRoomName.trim(), newRoomPassword || undefined);
      setNewRoomPassword('');
      navigate(`/room/${created.code}${isBrowserIntent ? '?mode=browser' : ''}`);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to create watch room.');
    } finally {
      setCreatingRoom(false);
    }
  };

  const handleJoinRoom = async (e: React.FormEvent) => {
    e.preventDefault();
    const normalizedCode = normalizeRoomCode(joinRoomCode);
    if (!normalizedCode) return;

    setJoiningRoom(true);
    setError('');
    try {
      const room = await api.joinRoom(normalizedCode, joinRoomPassword || undefined);
      setJoinRoomPassword('');
      setJoinPasswordRequired(false);
      markRoomJustJoined(room.code);
      navigate(`/room/${room.code}${isBrowserIntent ? '?mode=browser' : ''}`);
    } catch (err: unknown) {
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required' || classified.kind === 'incorrect_password') {
        setJoinPasswordRequired(true);
      }
      setError(classified.message || 'Failed to join room. Verify code.');
    } finally {
      setJoiningRoom(false);
    }
  };

  const handleQuickJoinCard = async (room: RoomSummary) => {
    setError('');
    try {
      const joined = await api.joinRoom(room.code);
      markRoomJustJoined(joined.code);
      navigate(`/room/${joined.code}${isBrowserIntent ? '?mode=browser' : ''}`);
    } catch (err: unknown) {
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required') {
        setRoomActionTab('join');
        setJoinRoomCode(room.code);
        setJoinPasswordRequired(true);
        setError(`Room "${room.name}" requires a password. Enter it in the Join form.`);
      } else {
        setError(classified.message || 'Unable to enter room.');
      }
    }
  };

  const handleConfirmEndRoom = async () => {
    if (!roomToEnd) return;
    setEndingRoom(true);
    setError('');
    try {
      await api.endSession(roomToEnd.code);
      setSuccessMsg(`Ended room "${roomToEnd.name}".`);
      showToast({ body: `Ended room "${roomToEnd.name}"`, uniqueID: 'room-ended' });
      setRoomToEnd(null);
      await loadRooms();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to end room.');
    } finally {
      setEndingRoom(false);
    }
  };

  const showCreateForm = isAdmin && roomActionTab === 'create';

  return (
    <AppShell activeRoomsCount={rooms.length} userProfile={userProfile}>
      <div className="space-y-8">
        <PageHeader
          eyebrow={isBrowserIntent ? 'Collaborative Browsing' : 'Rooms Workspace'}
          title={isBrowserIntent ? 'Shared Browser Sessions' : 'Watch Together'}
          description="Create or join a synchronized room for movie playback, YouTube Theater, or collaborative Shared Browser tabs."
        />

        {/* Workspace Split */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Capabilities Overview */}
          <div className="lg:col-span-7 space-y-4">
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
              <h2 className="text-base font-semibold text-[var(--mb-text-primary)]">
                Inside every Movbee room
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-3.5 space-y-1.5">
                  <Tv className="h-4 w-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--mb-text-primary)]">Watch Video</p>
                  <p className="text-[11px] text-[var(--mb-text-muted)] leading-relaxed">
                    Synced playback for uploads, Drive, or SHA-256 matched local files.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-3.5 space-y-1.5">
                  <Globe className="h-4 w-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--mb-text-primary)]">Shared Browser</p>
                  <p className="text-[11px] text-[var(--mb-text-muted)] leading-relaxed">
                    Isolated multi-tab remote Chromium session with delegated mouse &amp; keyboard.
                  </p>
                </div>
                <div className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-3.5 space-y-1.5">
                  <PlaySquare className="h-4 w-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                  <p className="text-xs font-semibold text-[var(--mb-text-primary)]">YouTube Theater</p>
                  <p className="text-[11px] text-[var(--mb-text-muted)] leading-relaxed">
                    Dedicated isolated YouTube browsing workspace inside the room.
                  </p>
                </div>
              </div>
            </div>

            {isBrowserIntent && (
              <div className="rounded-xl border border-[var(--mb-accent-control)]/30 bg-[var(--mb-accent-soft)] px-4 py-3 text-xs text-[var(--mb-text-secondary)]">
                <p className="font-semibold text-[var(--mb-text-primary)] flex items-center gap-1.5">
                  <Globe className="h-3.5 w-3.5 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
                  Shared Browser Quick Start
                </p>
                <p className="mt-1">
                  {isAdmin
                    ? 'Create or open a room on the right — it will open directly with Shared Browser controls ready.'
                    : 'Join an active room with a code on the right or pick one below to open the host Shared Browser view.'}
                </p>
              </div>
            )}
          </div>

          {/* Right: Create / Join Room Panel */}
          <div className="lg:col-span-5 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5">
            {isAdmin && (
              <div className="mb-4">
                <TabList
                  aria-label="Room action mode"
                  role="tablist"
                  layout="fill"
                  hasDivider
                  value={roomActionTab}
                  onChange={(next) => {
                    if (next === 'create' || next === 'join') {
                      setRoomActionTab(next);
                      setError('');
                      const params = new URLSearchParams(searchParams);
                      params.delete('action');
                      params.set('tab', next);
                      setSearchParams(params, { replace: true });
                    }
                  }}
                >
                  <Tab value="create" label="Create Room" />
                  <Tab value="join" label="Join by Code" />
                </TabList>
              </div>
            )}

            {error && (
              <div className="mb-4">
                <AlertBanner tone="error">{error}</AlertBanner>
              </div>
            )}
            {successMsg && (
              <div className="mb-4">
                <AlertBanner tone="success">{successMsg}</AlertBanner>
              </div>
            )}

            {showCreateForm ? (
              <form onSubmit={handleCreateRoom} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                  <Plus className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                  Create Watch Room
                </div>
                <InputField
                  label="Room name"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Saturday Screening"
                  required
                  disabled={creatingRoom}
                />
                <InputField
                  label="Room password (optional)"
                  type="password"
                  value={newRoomPassword}
                  onChange={(e) => setNewRoomPassword(e.target.value)}
                  placeholder="Leave blank for open room"
                  autoComplete="new-password"
                  helperText="Protected rooms prompt invitees for this password before entry."
                  disabled={creatingRoom}
                />
                <Button type="submit" variant="brand" fullWidth loading={creatingRoom}>
                  {creatingRoom ? 'Creating Room...' : 'Create & Enter Room'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleJoinRoom} className="space-y-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                  <Key className="h-4 w-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
                  Join with Room Code
                </div>
                <InputField
                  label="Room code"
                  value={joinRoomCode}
                  onChange={(e) => {
                    setJoinRoomCode(normalizeRoomCode(e.target.value));
                    setJoinPasswordRequired(false);
                  }}
                  placeholder="Enter 6-character code"
                  maxLength={12}
                  className="uppercase tracking-widest font-mono"
                  required
                  disabled={joiningRoom}
                />
                {joinPasswordRequired && (
                  <InputField
                    label="Room password"
                    type="password"
                    value={joinRoomPassword}
                    onChange={(e) => setJoinRoomPassword(e.target.value)}
                    placeholder="Enter room password"
                    autoComplete="off"
                    helperText="This room requires the host password."
                    leadingIcon={<Lock className="h-4 w-4 text-amber-400" aria-hidden="true" />}
                    required
                    disabled={joiningRoom}
                  />
                )}
                <Button type="submit" variant="primary" fullWidth loading={joiningRoom}>
                  {joiningRoom ? 'Joining Room...' : 'Join Watch Room'}
                </Button>
              </form>
            )}
          </div>
        </section>

        {/* Active Watch Rooms */}
        <section aria-label="Active Rooms">
          <SectionHeader
            title={`Active Watch Rooms (${rooms.length})`}
            subtitle="Select a room below to join live"
            rightSlot={
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadRooms()}
                aria-label="Refresh rooms list"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </Button>
            }
          />

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <SkeletonBlock className="h-44 rounded-xl" />
              <SkeletonBlock className="h-44 rounded-xl" />
              <SkeletonBlock className="h-44 rounded-xl hidden lg:block" />
            </div>
          ) : rooms.length === 0 ? (
            <EmptyState
              icon={<Users className="w-5 h-5" aria-hidden="true" />}
              title="No active watch rooms"
              description={
                isAdmin
                  ? 'Use the Create Room panel above to launch a synchronized session.'
                  : 'No open rooms are running right now. Enter a private room code above or check back soon.'
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <RoomCard
                  key={room.code}
                  room={room}
                  canManage={
                    isAdmin &&
                    (room.creator?.username === userProfile?.username || !room.creator?.username)
                  }
                  onJoin={handleQuickJoinCard}
                  onEndRoom={setRoomToEnd}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(roomToEnd)}
        onCancel={() => {
          if (!endingRoom) setRoomToEnd(null);
        }}
        onConfirm={handleConfirmEndRoom}
        title="End room session?"
        description={`Closing "${roomToEnd?.name || ''}" disconnects all participants currently inside the room.`}
        confirmLabel="End Room"
        busy={endingRoom}
      />
    </AppShell>
  );
};
