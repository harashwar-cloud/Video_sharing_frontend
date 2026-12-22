import React, { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Clock,
  Film,
  Flag,
  HardDrive,
  History,
  RefreshCw,
  Search,
  ShieldCheck,
  Trash2,
  Tv,
  UploadCloud,
  Users,
} from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { TextArea } from '@astryxdesign/core/TextArea';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import {
  formatMediaDate,
  formatMediaSize,
  SectionHeader,
  VideoCard,
  WatchTogetherModal,
} from '../components/media';
import {
  AlertBanner,
  Button,
  ConfirmDialog,
  Dialog,
  EmptyState,
  InputField,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  UserAvatar,
} from '../components/ui';
import { useMediaPlayback, type MediaVideoItem } from '../context/MediaPlaybackContext';
import { api, getToken, setAuthData, type PublicLibraryReport, type RoomSummary } from '../services/api';
import { formatDriveUserError } from '../utils/googleDriveHelpers';
import { formatRoomRoleBadge } from '../utils/roomMapHelpers';
import {
  isTeamMemberUser,
  ROOM_FULL_ACCESS_CAPABILITIES_COPY,
  type PermissionAuditEvent,
  type RoomMemberItem,
  type UserProfileResponse,
} from '../utils/authValidation.ts';

type AdminSectionTab = 'overview' | 'users' | 'rooms' | 'reports' | 'history';

export const AdminDashboardPage: React.FC = () => {
  const navigate = useNavigate();
  const { playVideo } = useMediaPlayback();
  const showToast = useToast();

  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);
  const [activeTab, setActiveTab] = useState<AdminSectionTab>('overview');

  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [usersList, setUsersList] = useState<UserProfileResponse[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [auditEvents, setAuditEvents] = useState<PermissionAuditEvent[]>([]);
  const [publicReports, setPublicReports] = useState<PublicLibraryReport[]>([]);
  const [resolvingReportId, setResolvingReportId] = useState<string | null>(null);

  // Selected Room Participants / Full Access management
  const [selectedRoomCode, setSelectedRoomCode] = useState<string>('');
  const [roomMembers, setRoomMembers] = useState<RoomMemberItem[]>([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [grantMemberModal, setGrantMemberModal] = useState<{
    roomCode: string;
    member: RoomMemberItem;
  } | null>(null);
  const [updatingMemberPerm, setUpdatingMemberPerm] = useState<string | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  // Video upload state
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  // Google Drive import state
  const [driveUrl, setDriveUrl] = useState('');
  const [importingDrive, setImportingDrive] = useState(false);

  // Delete / End Session dialogs
  const [videoToDelete, setVideoToDelete] = useState<MediaVideoItem | null>(null);
  const [deletingVideo, setDeletingVideo] = useState(false);
  const [roomToEnd, setRoomToEnd] = useState<RoomSummary | null>(null);
  const [endingRoom, setEndingRoom] = useState(false);

  // Watch Together launcher
  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const hasTeamAccess = isTeamMemberUser(userProfile);

  const loadRoomMembersForAdmin = useCallback(async (code: string) => {
    if (!code) {
      setRoomMembers([]);
      return;
    }
    setLoadingMembers(true);
    try {
      const res = await api.getRoomMembers(code);
      setRoomMembers(res.members || []);
    } catch {
      setRoomMembers([]);
    } finally {
      setLoadingMembers(false);
    }
  }, []);

  const loadUsers = useCallback(async (query?: string) => {
    if (!hasTeamAccess) return;
    try {
      const res = await api.getAdminUsers(query);
      setUsersList(res.users || []);
    } catch {
      // Errors surfaced at parent refresh if needed
    }
  }, [hasTeamAccess]);

  const loadAdminData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      let profile = userProfile;
      const token = getToken();
      if (!profile && token) {
        try {
          profile = await api.getCurrentUser();
          setUserProfile(profile);
          setAuthData(token, profile.username, profile.role, Boolean(profile.isTeamMember));
        } catch {
          // Leave null if session check fails; handled below
        }
      }

      const teamAllowed = isTeamMemberUser(profile);

      const [videoRes, roomRes] = await Promise.allSettled([api.getVideos(), api.getRooms()]);
      const videoList = videoRes.status === 'fulfilled' && Array.isArray(videoRes.value) ? videoRes.value : [];
      const rawRooms = roomRes.status === 'fulfilled' && Array.isArray(roomRes.value) ? roomRes.value : [];
      const activeRooms = rawRooms.filter((r) => r.active);

      setVideos(videoList);
      setRooms(activeRooms);

      const nextSelectedRoom =
        activeRooms.length > 0
          ? activeRooms.some((r) => r.code === selectedRoomCode)
            ? selectedRoomCode
            : activeRooms[0].code
          : '';

      if (nextSelectedRoom) {
        setSelectedRoomCode(nextSelectedRoom);
        void loadRoomMembersForAdmin(nextSelectedRoom);
      } else {
        setSelectedRoomCode('');
        setRoomMembers([]);
      }

      const [usersRes, auditRes, reportsRes] = await Promise.allSettled([
        teamAllowed ? api.getAdminUsers(userSearch || undefined) : Promise.resolve({ users: [] }),
        teamAllowed
          ? api.getPermissionHistory()
          : nextSelectedRoom
            ? api.getPermissionHistory(nextSelectedRoom)
            : Promise.resolve({ events: [] }),
        teamAllowed ? api.getPublicLibraryReports() : Promise.resolve({ reports: [] }),
      ]);

      setUsersList(usersRes.status === 'fulfilled' ? usersRes.value.users || [] : []);
      setAuditEvents(auditRes.status === 'fulfilled' ? auditRes.value.events || [] : []);
      setPublicReports(reportsRes.status === 'fulfilled' ? reportsRes.value.reports || [] : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load Workspace Console right now.');
    } finally {
      setLoading(false);
    }
  }, [loadRoomMembersForAdmin, selectedRoomCode, userProfile, userSearch]);

  useEffect(() => {
    void loadAdminData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!hasTeamAccess && (activeTab === 'users' || activeTab === 'reports')) {
      setActiveTab('overview');
    }
  }, [activeTab, hasTeamAccess]);

  const handleUploadVideo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!uploadFile || !uploadTitle.trim()) {
      setError('Please enter a video title and choose a file.');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setError('');
    setSuccessMsg('');

    const formData = new FormData();
    formData.append('file', uploadFile);
    formData.append('title', uploadTitle.trim());
    formData.append('description', uploadDescription.trim());

    try {
      await api.uploadVideoWithProgress(formData, setUploadProgress);
      const uploadedTitle = uploadTitle.trim();
      setSuccessMsg(`Added "${uploadedTitle}" to the library.`);
      showToast({ body: `Uploaded "${uploadedTitle}"`, uniqueID: 'admin-upload' });
      setUploadTitle('');
      setUploadDescription('');
      setUploadFile(null);
      setUploadProgress(0);
      const fileInput = document.getElementById('video-file-input') as HTMLInputElement | null;
      if (fileInput) fileInput.value = '';
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not upload that video.');
    } finally {
      setUploading(false);
    }
  };

  const handleImportDriveFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!driveUrl.trim()) return;

    setImportingDrive(true);
    setError('');
    setSuccessMsg('');

    try {
      const res = await api.loadDriveFolder(driveUrl.trim());
      setSuccessMsg(`Imported ${res.added} videos from Google Drive (${res.total} total).`);
      showToast({ body: `Imported ${res.added} video(s) from Google Drive`, uniqueID: 'admin-drive-import' });
      setDriveUrl('');
      await loadAdminData();
    } catch (err: unknown) {
      setError(formatDriveUserError(err, 'Could not import that folder. Check that the Google Drive link is public.'));
    } finally {
      setImportingDrive(false);
    }
  };

  const handleConfirmGrantRoomAccess = async () => {
    if (!grantMemberModal) return;
    const { roomCode, member } = grantMemberModal;
    setUpdatingMemberPerm(member.username);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.updateRoomMemberRole(roomCode, member.username, 'ROOM_ADMIN');
      setRoomMembers(res.members || []);
      setSuccessMsg(`${member.username} is now Room Admin in room ${roomCode}.`);
      showToast({ body: `Granted Room Admin to ${member.username}`, uniqueID: 'admin-grant-access' });
      setGrantMemberModal(null);
      const auditRes = await api
        .getPermissionHistory(hasTeamAccess ? undefined : roomCode)
        .catch(() => ({ events: [] }));
      setAuditEvents(auditRes.events || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not grant Room Admin.');
    } finally {
      setUpdatingMemberPerm(null);
    }
  };

  const handleRevokeRoomAccess = async (roomCode: string, targetUsername: string) => {
    setUpdatingMemberPerm(targetUsername);
    setError('');
    setSuccessMsg('');
    try {
      const res = await api.updateRoomMemberRole(roomCode, targetUsername, 'ROOM_VIEWER');
      setRoomMembers(res.members || []);
      setSuccessMsg(`Revoked Room Admin from ${targetUsername} in room ${roomCode}.`);
      showToast({ body: `Revoked Room Admin for ${targetUsername}`, uniqueID: 'admin-revoke-access' });
      const auditRes = await api
        .getPermissionHistory(hasTeamAccess ? undefined : roomCode)
        .catch(() => ({ events: [] }));
      setAuditEvents(auditRes.events || []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not revoke Room Admin.');
    } finally {
      setUpdatingMemberPerm(null);
    }
  };

  const confirmDeleteVideo = async () => {
    if (!videoToDelete) return;
    setDeletingVideo(true);
    setError('');
    try {
      await api.deleteVideo(videoToDelete.id);
      setSuccessMsg(`Removed "${videoToDelete.title}" from the library.`);
      setVideoToDelete(null);
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete video.');
    } finally {
      setDeletingVideo(false);
    }
  };

  const confirmEndRoom = async () => {
    if (!roomToEnd) return;
    setEndingRoom(true);
    setError('');
    try {
      await api.endSession(roomToEnd.code);
      setSuccessMsg(`Closed room "${roomToEnd.name}".`);
      setRoomToEnd(null);
      await loadAdminData();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not close room.');
    } finally {
      setEndingRoom(false);
    }
  };

  const fullAccessEventCount = auditEvents.length;

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      onWatchTogether={(videoId) => {
        const matched = videos.find((v) => String(v.id) === String(videoId)) || null;
        setWatchTogetherVideo(matched);
        setWatchTogetherOpen(true);
      }}
      userProfile={userProfile}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Movbee Internal Team"
          title="Movbee Team Console"
          description="Protected platform operations: inspect registered accounts, active watchrooms, media catalog, and room permission history."
          actions={
            <div className="flex items-center gap-2">
              <Button variant="primary" size="sm" onClick={() => navigate('/rooms?action=create')}>
                New Watch Room
              </Button>
              <Button variant="secondary" size="sm" onClick={() => void loadAdminData()}>
                <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Refresh
              </Button>
            </div>
          }
        />

        {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}
        {successMsg && (
          <AlertBanner tone="success" message={successMsg} onDismiss={() => setSuccessMsg('')} />
        )}

        {/* Real Summary Metrics */}
        <section
          className={`grid grid-cols-1 sm:grid-cols-2 ${
            hasTeamAccess ? 'lg:grid-cols-4' : 'lg:grid-cols-3'
          } gap-4`}
          aria-label="Workspace metrics"
        >
          {hasTeamAccess && (
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex items-center justify-between">
              <div>
                <p className="text-xs font-medium text-[var(--mb-text-muted)]">Registered Users</p>
                <p className="mt-1 text-2xl font-semibold text-[var(--mb-text-primary)] tabular-nums">
                  {usersList.length}
                </p>
              </div>
              <div className="h-10 w-10 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-[var(--mb-accent-control)]">
                <Users className="h-5 w-5" aria-hidden="true" />
              </div>
            </div>
          )}

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--mb-text-muted)]">Active Rooms</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--mb-text-primary)] tabular-nums">
                {rooms.length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-violet-500">
              <Tv className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--mb-text-muted)]">Permission Updates</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--mb-text-primary)] tabular-nums">
                {fullAccessEventCount}
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-[var(--mb-accent-primary)]">
              <ShieldCheck className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex items-center justify-between">
            <div>
              <p className="text-xs font-medium text-[var(--mb-text-muted)]">Library Media</p>
              <p className="mt-1 text-2xl font-semibold text-[var(--mb-text-primary)] tabular-nums">
                {videos.length}
              </p>
            </div>
            <div className="h-10 w-10 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center text-emerald-500">
              <Film className="h-5 w-5" aria-hidden="true" />
            </div>
          </div>
        </section>

        {/* Sub-Navigation Tabs powered by Astryx TabList */}
        <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-3 pt-1">
          <TabList
            aria-label="Workspace console sections"
            role="tablist"
            hasDivider
            value={activeTab}
            onChange={(next) => setActiveTab(next as AdminSectionTab)}
          >
            <Tab value="overview" label="Media & Rooms" />
            <Tab value="rooms" label={`Room Access (${rooms.length})`} />
            {hasTeamAccess && <Tab value="users" label={`Users (${usersList.length})`} />}
            {hasTeamAccess && (
              <Tab
                value="reports"
                label={`Public Reports (${publicReports.filter((r) => r.status === 'OPEN').length})`}
              />
            )}
            <Tab value="history" label="Permission History" />
          </TabList>
        </div>

        {/* Section 1: Users Management (Movbee Team Admins only) */}
        {activeTab === 'users' && hasTeamAccess && (
          <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <Users className="h-5 w-5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                  User Management
                </h2>
                <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                  Search registered accounts, verify email status, and inspect Movbee Team membership.
                </p>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  void loadUsers(userSearch);
                }}
                className="flex items-center gap-2"
              >
                <div className="relative">
                  <Search
                    className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--mb-text-placeholder)]"
                    aria-hidden="true"
                  />
                  <input
                    type="search"
                    value={userSearch}
                    onChange={(e) => {
                      setUserSearch(e.target.value);
                      void loadUsers(e.target.value);
                    }}
                    placeholder="Search name, username, email..."
                    aria-label="Search registered users"
                    className="h-9 w-56 sm:w-64 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-9 pr-3 text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:border-[var(--mb-accent-control)] focus:outline-none"
                  />
                </div>
              </form>
            </div>

            {usersList.length === 0 ? (
              <p className="text-sm text-[var(--mb-text-muted)]">No matching user accounts found.</p>
            ) : (
              <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                {usersList.map((u) => {
                  const isTeam = isTeamMemberUser(u);

                  return (
                    <div
                      key={u.id}
                      className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-4"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar username={u.username} isHost={isTeam} size="md" />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
                              {u.fullName || u.username}
                            </span>
                            <span className="text-xs text-[var(--mb-text-muted)]">@{u.username}</span>
                            {isTeam && <StatusBadge tone="info">Movbee Team</StatusBadge>}
                            {u.emailVerified === false ? (
                              <StatusBadge tone="warning">Unverified Email</StatusBadge>
                            ) : (
                              <StatusBadge tone="success">Active</StatusBadge>
                            )}
                          </div>
                          {u.email && (
                            <p className="text-xs text-[var(--mb-text-muted)] truncate mt-0.5">{u.email}</p>
                          )}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Section 2: Room Management, Participants & Full Access */}
        {activeTab === 'rooms' && (
          <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-5">
            <SectionHeader
              title={`Room Participants & Room Roles (${rooms.length} Active)`}
              subtitle="Choose an active room to inspect participants and grant or revoke Full Access."
              actionLabel="Rooms Hub"
              actionTo="/rooms"
            />

            {rooms.length === 0 ? (
              <p className="text-sm text-[var(--mb-text-muted)]">No active watch rooms right now.</p>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {/* Room selector list */}
                <div className="lg:col-span-5 space-y-2.5">
                  {rooms.map((rm) => {
                    const selected = rm.code === selectedRoomCode;
                    return (
                      <div
                        key={rm.code}
                        className={`rounded-xl border p-4 transition-colors ${
                          selected
                            ? 'border-[var(--mb-accent-control)] bg-[var(--mb-accent-soft)]'
                            : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)]'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedRoomCode(rm.code);
                              void loadRoomMembersForAdmin(rm.code);
                              if (!hasTeamAccess) {
                                void api
                                  .getPermissionHistory(rm.code)
                                  .then((auditRes) => setAuditEvents(auditRes.events || []))
                                  .catch(() => {});
                              }
                            }}
                            className="text-left min-w-0 flex-1"
                          >
                            <p className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">{rm.name}</p>
                            <p className="text-xs font-mono text-[var(--mb-accent-control)]">
                              {rm.code} • Owner: {rm.creator?.username || 'Room Owner'}
                            </p>
                          </button>
                          <div className="flex items-center gap-1.5 shrink-0">
                            <Button
                              variant="secondary"
                              size="sm"
                              onClick={() => navigate(`/room/${rm.code}`)}
                            >
                              Open
                            </Button>
                            <IconButton
                              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
                              label={`Close room ${rm.name}`}
                              tooltip="Close room"
                              variant="destructive"
                              size="sm"
                              onClick={() => setRoomToEnd(rm)}
                            />
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Selected Room Participants & Room Roles Panel */}
                <div className="lg:col-span-7 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-[var(--mb-text-primary)]">
                        Members in Room {selectedRoomCode}
                      </h3>
                      <p className="text-xs text-[var(--mb-text-muted)]">
                        Room Admin and Room Viewer roles apply strictly to this selected room.
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => void loadRoomMembersForAdmin(selectedRoomCode)}
                    >
                      <RefreshCw
                        className={`h-3.5 w-3.5 ${loadingMembers ? 'animate-spin' : ''}`}
                        aria-hidden="true"
                      />
                      Refresh
                    </Button>
                  </div>

                  {loadingMembers ? (
                    <SkeletonBlock className="h-24 w-full rounded-xl" />
                  ) : roomMembers.length === 0 ? (
                    <p className="text-xs text-[var(--mb-text-muted)]">No participants have joined this room yet.</p>
                  ) : (
                    <div className="space-y-2.5 max-h-80 overflow-y-auto pr-1">
                      {roomMembers.map((member) => {
                        const busy = updatingMemberPerm === member.username;
                        const roomBadge = formatRoomRoleBadge(member);
                        const isRoomAdminMember = Boolean(
                          member.isCreator ||
                            member.isRoomAdmin ||
                            member.roomRole === 'ROOM_ADMIN' ||
                            member.hasFullAccess
                        );
                        return (
                          <div
                            key={member.username}
                            className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3.5"
                          >
                            <div className="flex items-center gap-3 min-w-0">
                              <UserAvatar
                                username={member.username}
                                isHost={isRoomAdminMember}
                                size="sm"
                              />
                              <div className="min-w-0">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
                                    {member.fullName || member.username}
                                  </span>
                                  <span className="text-xs text-[var(--mb-text-muted)]">@{member.username}</span>
                                </div>
                                <div className="flex items-center gap-2 mt-1 flex-wrap">
                                  <StatusBadge
                                    tone={
                                      roomBadge === 'Owner'
                                        ? 'brand'
                                        : roomBadge === 'Room Admin'
                                        ? 'info'
                                        : 'neutral'
                                    }
                                  >
                                    {roomBadge}
                                  </StatusBadge>
                                  <span className="text-[11px] text-[var(--mb-text-muted)]">
                                    {member.online ? 'In room now' : 'Joined'}
                                  </span>
                                </div>
                              </div>
                            </div>

                            {!member.isCreator && (
                              <div className="flex items-center gap-2 shrink-0">
                                {!isRoomAdminMember ? (
                                  <Button
                                    variant="primary"
                                    size="sm"
                                    loading={busy}
                                    disabled={busy}
                                    onClick={() => {
                                      setGrantMemberModal({
                                        roomCode: selectedRoomCode,
                                        member,
                                      });
                                    }}
                                  >
                                    Make Room Admin
                                  </Button>
                                ) : (
                                  <Button
                                    variant="secondary"
                                    size="sm"
                                    loading={busy}
                                    disabled={busy}
                                    onClick={() =>
                                      handleRevokeRoomAccess(selectedRoomCode, member.username)
                                    }
                                  >
                                    Revoke Room Admin
                                  </Button>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </section>
        )}

        {/* Section 4: Permission History */}
        {activeTab === 'history' && (
          <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
            <h2 className="text-base font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
              <History className="h-5 w-5 text-[var(--mb-accent-control)]" aria-hidden="true" />
              Permission History
            </h2>

            {auditEvents.length === 0 ? (
              <p className="text-sm text-[var(--mb-text-muted)]">No permission changes recorded yet.</p>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {auditEvents.map((evt) => (
                  <div
                    key={evt.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] px-4 py-3"
                  >
                    <div className="min-w-0">
                      <p className="text-xs font-medium text-[var(--mb-text-primary)]">{evt.summary}</p>
                      <p className="text-[11px] text-[var(--mb-text-muted)] mt-0.5 flex items-center gap-1.5">
                        <Clock className="h-3 w-3" aria-hidden="true" />
                        {evt.createdAt ? formatMediaDate(evt.createdAt) : 'Recent'}
                        {evt.roomCode ? ` • Room ${evt.roomCode}` : ''}
                      </p>
                    </div>
                    {evt.permissionLevel && (
                      <StatusBadge tone="neutral">{evt.permissionLevel}</StatusBadge>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Section 4B: Public Drive Library Moderation Reports (Movbee Team) */}
        {activeTab === 'reports' && hasTeamAccess && (
          <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
            <div>
              <h2 className="text-base font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                <Flag className="h-5 w-5 text-rose-400" aria-hidden="true" />
                Public Drive Library Moderation
              </h2>
              <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                Review user-submitted reports for public collections and remove flagged collections from Movbee if needed.
              </p>
            </div>
            {publicReports.length === 0 ? (
              <EmptyState
                icon={<Flag className="h-6 w-6" aria-hidden="true" />}
                title="No Moderation Reports"
                description="All Public Drive Library collections are clear of pending reports."
              />
            ) : (
              <div className="space-y-2.5">
                {publicReports.map((rep) => (
                  <div
                    key={rep.id}
                    className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-4 flex flex-wrap items-center justify-between gap-3"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="text-sm font-semibold text-[var(--mb-text-primary)]">
                          {rep.collectionName || 'Public Collection'}
                        </span>
                        <StatusBadge tone={rep.status === 'OPEN' ? 'warning' : 'success'}>
                          {rep.status}
                        </StatusBadge>
                      </div>
                      <p className="text-xs text-[var(--mb-text-secondary)]">
                        Reason: {rep.reason}
                        {rep.details ? ` — ${rep.details}` : ''}
                      </p>
                      <p className="text-[11px] text-[var(--mb-text-muted)]">
                        Reported by @{rep.reporterUsername}
                      </p>
                    </div>
                    {rep.status === 'OPEN' && (
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          disabled={resolvingReportId === rep.id}
                          onClick={async () => {
                            setResolvingReportId(rep.id);
                            try {
                              await api.resolvePublicLibraryReport(rep.id, { status: 'DISMISSED', removeCollection: false });
                              await loadAdminData();
                            } catch (err: unknown) {
                              setError(err instanceof Error ? err.message : 'Unable to dismiss report.');
                            } finally {
                              setResolvingReportId(null);
                            }
                          }}
                        >
                          Dismiss
                        </Button>
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          disabled={resolvingReportId === rep.id}
                          onClick={async () => {
                            setResolvingReportId(rep.id);
                            try {
                              await api.resolvePublicLibraryReport(rep.id, { status: 'RESOLVED', removeCollection: true });
                              showToast({ body: 'Collection removed and report resolved.', uniqueID: `rep-res-${rep.id}` });
                              await loadAdminData();
                            } catch (err: unknown) {
                              setError(err instanceof Error ? err.message : 'Unable to remove collection.');
                            } finally {
                              setResolvingReportId(null);
                            }
                          }}
                        >
                          Remove Collection
                        </Button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* Section 5: Video Upload, Google Drive Import, and Video Catalog */}
        {activeTab === 'overview' && (
          <>
            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Upload Video Form */}
              <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6">
                <h2 className="text-base font-semibold text-[var(--mb-text-primary)] flex items-center gap-2 mb-4">
                  <UploadCloud className="h-5 w-5 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                  Upload Video File
                </h2>

                <form onSubmit={handleUploadVideo} className="space-y-4">
                  <InputField
                    label="Video title"
                    value={uploadTitle}
                    onChange={(e) => setUploadTitle(e.target.value)}
                    placeholder="Enter display title"
                    required
                    disabled={uploading}
                  />

                  <TextArea
                    label="Description (optional)"
                    value={uploadDescription}
                    onChange={(nextVal) => setUploadDescription(nextVal)}
                    placeholder="Episode or short note"
                    rows={2}
                    isDisabled={uploading}
                    width="100%"
                  />

                  <div>
                    <label
                      htmlFor="video-file-input"
                      className="block text-sm font-medium text-[var(--mb-text-secondary)] mb-1.5"
                    >
                      Choose video file
                    </label>
                    <div className="relative rounded-xl border border-dashed border-[var(--mb-border-strong)] bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-accent-primary)] p-5 text-center transition-colors">
                      <input
                        id="video-file-input"
                        type="file"
                        accept=".mp4,.webm,.ogg,.mov,.m4v,.mkv,video/mp4,video/webm,video/ogg,video/quicktime,video/x-matroska"
                        onChange={(e) => setUploadFile(e.target.files ? e.target.files[0] : null)}
                        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                        disabled={uploading}
                        required
                      />
                      <div className="pointer-events-none flex flex-col items-center gap-1.5">
                        <UploadCloud className="h-7 w-7 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                        <p className="text-sm font-medium text-[var(--mb-text-primary)] truncate max-w-full px-2">
                          {uploadFile ? uploadFile.name : 'Choose a video file or drop it here'}
                        </p>
                        <p className="text-xs text-[var(--mb-text-muted)]">
                          {uploadFile
                            ? `${formatMediaSize(uploadFile.size)} selected`
                            : 'Supports MP4, WebM, MOV, M4V, MKV up to 500 MB'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {uploading && (
                    <div className="space-y-1">
                      <div className="flex justify-between text-xs text-[var(--mb-text-muted)] tabular-nums">
                        <span>Uploading to media library...</span>
                        <span>{uploadProgress}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[var(--mb-bg-elevated)] overflow-hidden">
                        <div
                          className="h-full bg-[var(--mb-accent-primary)] transition-[width] duration-200"
                          style={{ width: `${uploadProgress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  <Button
                    type="submit"
                    variant="primary"
                    fullWidth
                    loading={uploading}
                    disabled={uploading || !uploadFile}
                  >
                    {uploading ? `Uploading (${uploadProgress}%)` : 'Upload Video'}
                  </Button>
                </form>
              </div>

              {/* Google Drive Import Form */}
              <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 flex flex-col justify-between">
                <div>
                  <h2 className="text-base font-semibold text-[var(--mb-text-primary)] flex items-center gap-2 mb-2">
                    <HardDrive className="h-5 w-5 text-violet-500" aria-hidden="true" />
                    Import Google Drive Folder
                  </h2>
                  <p className="text-sm text-[var(--mb-text-muted)] mb-4">
                    Paste a Google Drive video or folder link to add its MP4, WebM, MOV, or M4V videos. For private files,{' '}
                    <Link to="/profile" className="text-[var(--mb-accent-control)] hover:underline underline-offset-2">
                      connect Google Drive in Profile
                    </Link>
                    {' '}or browse inside any Watch Room.
                  </p>

                  <form onSubmit={handleImportDriveFolder} className="space-y-4">
                    <InputField
                      label="Google Drive video or folder link"
                      type="url"
                      value={driveUrl}
                      onChange={(e) => setDriveUrl(e.target.value)}
                      placeholder="https://drive.google.com/file/d/... or .../drive/folders/..."
                      required
                      disabled={importingDrive}
                    />

                    <Button
                      type="submit"
                      variant="secondary"
                      fullWidth
                      loading={importingDrive}
                      disabled={importingDrive || !driveUrl.trim()}
                    >
                      {importingDrive ? 'Importing...' : 'Import Drive Videos'}
                    </Button>
                  </form>
                </div>
              </div>
            </section>

            {/* Video Library Catalog */}
            <section aria-label="Manage Videos">
              <SectionHeader
                title={`Library Catalog (${videos.length})`}
                subtitle="Play, start Watch Together, or remove videos"
                actionLabel="Full Explore View"
                actionTo="/explore"
              />

              {videos.length === 0 ? (
                <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-8">
                  <EmptyState
                    icon={<Film className="w-6 h-6" aria-hidden="true" />}
                    title="No videos in the library yet"
                    description="Upload an MP4/WebM file above or import a public Google Drive folder."
                  />
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {videos.map((vid) => (
                    <VideoCard
                      key={String(vid.id)}
                      video={vid}
                      onPlay={(video) => {
                        if ((video.source || '').toLowerCase() !== 'local') {
                          playVideo(video);
                        }
                      }}
                      onWatchTogether={(video) => {
                        setWatchTogetherVideo(video);
                        setWatchTogetherOpen(true);
                      }}
                      onDelete={setVideoToDelete}
                    />
                  ))}
                </div>
              )}
            </section>
          </>
        )}
      </div>

      {/* Grant Full Access Confirmation Dialog */}
      <Dialog
        open={Boolean(grantMemberModal)}
        onClose={() => {
          if (!updatingMemberPerm) setGrantMemberModal(null);
        }}
        title={`Make ${grantMemberModal?.member.username || ''} Room Admin`}
        subtitle={`Room ${grantMemberModal?.roomCode || ''} — applies only to this room.`}
        maxWidthClass="max-w-md"
        footer={
          <>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setGrantMemberModal(null)}
              disabled={Boolean(updatingMemberPerm)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={Boolean(updatingMemberPerm)}
              onClick={handleConfirmGrantRoomAccess}
            >
              Confirm Room Admin
            </Button>
          </>
        }
      >
        <div className="space-y-4">
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4 space-y-2">
            <p className="text-xs font-semibold text-[var(--mb-text-primary)]">This lets them:</p>
            <ul className="space-y-1.5 text-xs text-[var(--mb-text-muted)] list-disc list-inside">
              {ROOM_FULL_ACCESS_CAPABILITIES_COPY.map((cap) => (
                <li key={cap}>{cap}</li>
              ))}
            </ul>
          </div>
        </div>
      </Dialog>

      <ConfirmDialog
        open={Boolean(videoToDelete)}
        onCancel={() => setVideoToDelete(null)}
        onConfirm={confirmDeleteVideo}
        title="Delete Video?"
        description={`Remove "${videoToDelete?.title || ''}" from the Movbee library?`}
        confirmLabel="Delete Video"
        busy={deletingVideo}
      />

      <ConfirmDialog
        open={Boolean(roomToEnd)}
        onCancel={() => setRoomToEnd(null)}
        onConfirm={confirmEndRoom}
        title="Close Watch Room?"
        description={`Close "${roomToEnd?.name || ''}" for all participants?`}
        confirmLabel="Close Room"
        busy={endingRoom}
      />

      <WatchTogetherModal
        open={watchTogetherOpen}
        onClose={() => setWatchTogetherOpen(false)}
        video={watchTogetherVideo}
        isAdmin
        rooms={rooms}
      />
    </AppShell>
  );
};
