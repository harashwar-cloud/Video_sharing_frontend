import React, { useCallback, useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Globe, Key, Lock, PlaySquare, Plus, RefreshCw, Tv, Users } from 'lucide-react';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { SectionHeader } from '../components/media';
import {
  AlertBanner,
  Button,
  ConfirmDialog,
  EmptyState,
  InputField,
  SkeletonBlock,
} from '../components/ui';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import {
  classifyRoomJoinError,
  markRoomJustJoined,
  normalizeRoomCode,
} from '../utils/roomAccess.ts';
import type { UserProfileResponse } from '../utils/authValidation.ts';

export const RoomsPage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const showToast = useToast();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const initialAction = searchParams.get('action');
  const initialTab = searchParams.get('tab');

  const [roomActionTab, setRoomActionTab] = useState<'create' | 'join'>(() => {
    if (initialAction === 'join') return 'join';
    if (initialAction === 'create' && getRole() === 'ROLE_ADMIN') return 'create';
    return getRole() === 'ROLE_ADMIN' ? 'create' : 'join';
  });

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const [newRoomName, setNewRoomName] = useState(
    initialTab === 'browser' ? 'Shared Browser Session' : ''
  );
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
    const requestedAction = searchParams.get('action') || searchParams.get('tab');
    if (requestedAction === 'join') {
      setRoomActionTab('join');
    } else if (requestedAction === 'create' && isAdmin) {
      setRoomActionTab('create');
    }
  }, [isAdmin, searchParams]);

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
        setAuthData(token, me.username, me.role);
        if (initialAction !== 'join') {
          setRoomActionTab(me.role === 'ROLE_ADMIN' ? 'create' : 'join');
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [initialAction]);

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
      const created = await api.createRoom(newRoomName.trim());
      navigate(`/room/${created.code}`, { state: { generatedRoomPassword: created.generatedPassword } });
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
      navigate(`/room/${room.code}`);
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
      navigate(`/room/${joined.code}`);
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
    <AppShell
      activeRoomsCount={rooms.length}
      userProfile={userProfile}
    >
      <div className="space-y-8">
        {/* Top Banner + Create / Join Panel */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
          {/* Left: Watch Together & Shared Browser Overview */}
          <div className="lg:col-span-7 rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 flex flex-col justify-between gap-6">
            <div>
              <span className="inline-flex items-center gap-2 rounded-full border border-[var(--mb-accent-secondary)]/30 bg-[var(--mb-purple-soft)] px-3 py-1 text-xs font-semibold text-[var(--mb-accent-secondary)]">
                <Tv className="h-3.5 w-3.5" aria-hidden="true" />
                Synchronized Rooms &amp; Shared Browser
              </span>
              <h1 className="mt-4 text-2xl sm:text-3xl font-bold tracking-tight text-[var(--mb-text-primary)]">
                Watch Together in Real Time
              </h1>
              <p className="mt-2 text-sm text-[var(--mb-text-muted)] max-w-xl leading-relaxed">
                Every Movbee room includes sub-second synchronized video playback, room chat,
                an automatically generated room password, a dedicated Shared Browser session, and a built-in
                YouTube Watch module.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                  <Globe className="h-4 w-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
                  Shared Browser
                </div>
                <p className="mt-1 text-xs text-[var(--mb-text-muted)]">
                  Open collaborative browser tabs inside any room with host-controlled navigation
                  permissions.
                </p>
              </div>
              <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
                  <PlaySquare className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                  Dedicated YouTube Theater
                </div>
                <p className="mt-1 text-xs text-[var(--mb-text-muted)]">
                  Switch straight to YouTube Watch inside your room with synchronized viewing.
                </p>
              </div>
            </div>
          </div>

          {/* Right: Create / Join Room Form */}
          <div className="lg:col-span-5 rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6">
            {isAdmin && (
              <div className="mb-5">
                <TabList
                  aria-label="Room action mode"
                  role="tablist"
                  layout="fill"
                  hasDivider
                  value={roomActionTab}
                  onChange={(next) => {
                    if (next === 'create' || next === 'join') {
                      setRoomActionTab(next);
                      const params = new URLSearchParams(searchParams);
                      params.delete('action');
                      params.set('tab', next);
                      setSearchParams(params, { replace: true });
                      setError('');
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
                <div className="flex items-center gap-2 text-base font-bold text-[var(--mb-text-primary)]">
                  <Plus className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                  Create a Watch Room
                </div>
                <InputField
                  label="Room name"
                  value={newRoomName}
                  onChange={(e) => setNewRoomName(e.target.value)}
                  placeholder="Saturday Movie Night"
                  required
                  disabled={creatingRoom}
                />
                <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/50 p-3 text-xs text-[var(--mb-text-muted)]">
                  A unique password will be generated automatically after the room is created and shown to you for sharing.
                </div>
                <Button type="submit" variant="primary" fullWidth loading={creatingRoom}>
                  {creatingRoom ? 'Creating Room...' : 'Create & Enter Room'}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleJoinRoom} className="space-y-4">
                <div className="flex items-center gap-2 text-base font-bold text-[var(--mb-text-primary)]">
                  <Key className="h-4 w-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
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
                    helperText="This room is password-protected."
                    leadingIcon={<Lock className="h-4 w-4 text-amber-300" aria-hidden="true" />}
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

        {/* Active Watch Rooms Grid */}
        <section aria-label="Active Rooms">
          <SectionHeader
            title={`Active Room Join Codes (${rooms.length})`}
            subtitle="Use a code to join an active room"
            rightSlot={
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void loadRooms()}
                aria-label="Refresh rooms list"
              >
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </Button>
            }
          />

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <SkeletonBlock className="h-48 w-full rounded-2xl" />
              <SkeletonBlock className="h-48 w-full rounded-2xl" />
              <SkeletonBlock className="h-48 w-full rounded-2xl hidden lg:block" />
            </div>
          ) : rooms.length === 0 ? (
            <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-8">
              <EmptyState
                icon={<Users className="w-6 h-6" aria-hidden="true" />}
                title="No active watch rooms"
                description={
                  isAdmin
                    ? 'Use the Create Room panel above to launch a synchronized watch party.'
                    : 'No rooms are active right now. When a host creates one, it will appear here.'
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.map((room) => (
                <div key={room.code} className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-xs text-[var(--mb-text-muted)]">Join code</p>
                    <p className="mt-1 font-mono text-xl font-bold tracking-[0.18em] text-[var(--mb-accent-secondary)]">{room.code}</p>
                  </div>
                  <Button variant="primary" size="sm" onClick={() => handleQuickJoinCard(room)}>Join</Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(roomToEnd)}
        onCancel={() => setRoomToEnd(null)}
        onConfirm={handleConfirmEndRoom}
        title="End Watch Room?"
        description={`Are you sure you want to close "${roomToEnd?.name || ''}"? Connected viewers will be disconnected cleanly.`}
        confirmLabel="End Room"
        busy={endingRoom}
      />
    </AppShell>
  );
};
