import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cloud,
  Film,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  Tv,
  UploadCloud,
  Users,
} from 'lucide-react';
import { AppShell } from '../components/layout/AppShell';
import {
  CategoryCard,
  ContinueWatchingCard,
  FeaturedVideoCard,
  HorizontalMediaScroller,
  RoomCard,
  SectionHeader,
  VideoCard,
  WatchTogetherModal,
} from '../components/media';
import { AlertBanner, Button, EmptyState, PageHeader, SkeletonBlock } from '../components/ui';
import {
  useMediaPlayback,
  type MediaVideoItem,
} from '../context/MediaPlaybackContext';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import { classifyRoomJoinError, markRoomJustJoined } from '../utils/roomAccess.ts';
import type { UserProfileResponse } from '../utils/authValidation.ts';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { continueWatching, playVideo } = useMediaPlayback();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [healthHint, setHealthHint] = useState('');

  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    setError('');
    setHealthHint('');
    try {
      const [videosRes, roomsRes] = await Promise.allSettled([
        api.getVideos(searchQuery || undefined),
        api.getRooms(),
      ]);
      if (videosRes.status === 'fulfilled') {
        setVideos(Array.isArray(videosRes.value) ? videosRes.value : []);
      }
      if (roomsRes.status === 'fulfilled') {
        setRooms(Array.isArray(roomsRes.value) ? roomsRes.value.filter((r) => r.active) : []);
      }
      if (videosRes.status === 'rejected' && roomsRes.status === 'rejected') {
        const primaryErr =
          videosRes.reason instanceof Error
            ? videosRes.reason.message
            : 'Unable to load workspace data from Movbee.';
        setError(primaryErr);
        const health = await api.checkServerHealth(4000);
        if (!health.ok && health.message) {
          setHealthHint(health.message);
        }
      } else if (videosRes.status === 'rejected' || roomsRes.status === 'rejected') {
        const partialReason =
          videosRes.status === 'rejected' ? videosRes.reason : roomsRes.status === 'rejected' ? roomsRes.reason : null;
        setError(
          partialReason instanceof Error
            ? `Some home sections could not be loaded: ${partialReason.message}`
            : 'Some home sections could not be loaded.'
        );
      }
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

  useEffect(() => {
    let cancelled = false;
    const token = getToken();
    if (!token) return;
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
    void loadHomeData();
  }, [loadHomeData]);

  const playableVideos = useMemo(
    () => videos.filter((v) => isPlayableMediaItem(v)),
    [videos]
  );

  const featuredVideo = useMemo(() => {
    if (playableVideos.length === 0) return null;
    const streamable = playableVideos.find((v) => (v.source || '').toLowerCase() !== 'local');
    return streamable || playableVideos[0];
  }, [playableVideos]);

  const recentlyAddedVideos = useMemo(() => playableVideos.slice(0, 10), [playableVideos]);

  const videoLookup = useMemo(() => {
    const map = new Map<string, MediaVideoItem>();
    for (const v of playableVideos) map.set(String(v.id), v);
    return map;
  }, [playableVideos]);

  const sourceCounts = useMemo(() => {
    let uploaded = 0;
    let drive = 0;
    let local = 0;
    for (const v of playableVideos) {
      const src = (v.source || 'upload').toLowerCase();
      if (src === 'drive') drive++;
      else if (src === 'local') local++;
      else uploaded++;
    }
    return { uploaded, drive, local };
  }, [playableVideos]);

  const handleOpenWatchTogetherById = useCallback(
    (videoId: string | number) => {
      const matched = playableVideos.find((v) => String(v.id) === String(videoId)) || null;
      setWatchTogetherVideo(matched);
      setWatchTogetherOpen(true);
    },
    [playableVideos]
  );

  const handleJoinRoomQuick = async (room: RoomSummary) => {
    setError('');
    try {
      const joined = await api.joinRoom(room.code);
      markRoomJustJoined(joined.code);
      navigate(`/room/${joined.code}`);
    } catch (err: unknown) {
      const classified = classifyRoomJoinError(err);
      if (classified.kind === 'password_required') {
        navigate(`/room/${room.code}`);
        return;
      }
      setError(classified.message || 'Unable to enter room.');
    }
  };

  const handlePlayVideo = (video: MediaVideoItem) => {
    if ((video.source || '').toLowerCase() === 'local') {
      setWatchTogetherVideo(video);
      setWatchTogetherOpen(true);
      return;
    }
    playVideo(video);
  };

  const handleResumeContinueWatching = (videoId: string, startTime: number) => {
    const target = videoLookup.get(String(videoId));
    if (target) {
      playVideo(target, startTime);
    } else {
      navigate(`/explore?search=${encodeURIComponent(videoId)}`);
    }
  };

  const greetingName = userProfile?.fullName || userProfile?.username || 'Workspace';

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={handleOpenWatchTogetherById}
      userProfile={userProfile}
    >
      <div className="space-y-8">
        {/* Personalized Header + Quick Actions */}
        <PageHeader
          eyebrow={isAdmin ? 'Host Workspace' : 'Viewer Workspace'}
          title={greetingName}
          description={`${rooms.length} active watch ${rooms.length === 1 ? 'room' : 'rooms'} · ${playableVideos.length} playable ${playableVideos.length === 1 ? 'video' : 'videos'}`}
          actions={
            <>
              {isAdmin ? (
                <Button variant="brand" size="sm" onClick={() => navigate('/rooms?tab=create')}>
                  <Plus className="h-3.5 w-3.5" strokeWidth={2} aria-hidden="true" />
                  Create Watch Room
                </Button>
              ) : (
                <Button variant="brand" size="sm" onClick={() => navigate('/rooms?tab=join')}>
                  <Users className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Join Watch Room
                </Button>
              )}
              <Button variant="secondary" size="sm" onClick={() => navigate('/rooms?tab=browser')}>
                <Globe className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                Shared Browser
              </Button>
              {isAdmin && (
                <Button variant="secondary" size="sm" onClick={() => navigate('/import-source')}>
                  <UploadCloud className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                  Import Source
                </Button>
              )}
            </>
          }
        />

        {error && (
          <AlertBanner tone="error" title="Could not load workspace feed">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
              <div className="space-y-0.5">
                <p>{error}</p>
                {healthHint && healthHint !== error && (
                  <p className="text-xs opacity-85">{healthHint}</p>
                )}
              </div>
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void loadHomeData()}
                disabled={loading}
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
                Retry
              </Button>
            </div>
          </AlertBanner>
        )}

        {/* Spotlight + Library Overview Bento */}
        {loading ? (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
            <SkeletonBlock className="lg:col-span-8 h-64 rounded-2xl" />
            <SkeletonBlock className="lg:col-span-4 h-64 rounded-2xl" />
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-8">
              <FeaturedVideoCard
                video={featuredVideo}
                isAdmin={isAdmin}
                onPlay={handlePlayVideo}
                onWatchTogether={(video) => {
                  setWatchTogetherVideo(video);
                  setWatchTogetherOpen(true);
                }}
                onPrimaryFallbackAction={() =>
                  navigate(isAdmin ? '/rooms?tab=create' : '/rooms?tab=join')
                }
                onSecondaryFallbackAction={() =>
                  navigate(isAdmin ? '/import-source' : '/rooms')
                }
              />
            </div>

            {/* Library Overview Summary */}
            <aside className="lg:col-span-4 rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex flex-col justify-between gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[var(--mb-text-primary)]">Library Overview</h2>
                <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                  Available sources in your workspace
                </p>
              </div>

              <dl className="space-y-2.5 text-sm">
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--mb-border-subtle)]">
                  <dt className="text-xs text-[var(--mb-text-muted)]">Active Watch Rooms</dt>
                  <dd className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">
                    {rooms.length}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--mb-border-subtle)]">
                  <dt className="text-xs text-[var(--mb-text-muted)]">Uploaded Videos</dt>
                  <dd className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">
                    {sourceCounts.uploaded}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5 border-b border-[var(--mb-border-subtle)]">
                  <dt className="text-xs text-[var(--mb-text-muted)]">Google Drive Items</dt>
                  <dd className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">
                    {sourceCounts.drive}
                  </dd>
                </div>
                <div className="flex items-center justify-between py-1.5">
                  <dt className="text-xs text-[var(--mb-text-muted)]">Local Reference Files</dt>
                  <dd className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">
                    {sourceCounts.local}
                  </dd>
                </div>
              </dl>

              <Button
                variant="secondary"
                size="sm"
                fullWidth
                onClick={() => navigate('/explore')}
              >
                Browse All Media
              </Button>
            </aside>
          </div>
        )}

        {/* Recently Accessed / Continue Watching */}
        {continueWatching.length > 0 && (
          <section aria-label="Continue Watching">
            <HorizontalMediaScroller
              title="Recently Accessed"
              subtitle="Pick up preview playback right where you paused"
            >
              {continueWatching.map((entry) => (
                <ContinueWatchingCard
                  key={entry.videoId}
                  entry={entry}
                  video={videoLookup.get(String(entry.videoId))}
                  onResume={handleResumeContinueWatching}
                />
              ))}
            </HorizontalMediaScroller>
          </section>
        )}

        {/* Active Watch Rooms */}
        <section aria-label="Active Watch Rooms">
          <SectionHeader
            title="Active Watch Rooms"
            subtitle="Jump into an open screening or start a synchronized session"
            actionLabel="All Rooms"
            actionTo="/rooms"
          />

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              <SkeletonBlock className="h-44 rounded-xl" />
              <SkeletonBlock className="h-44 rounded-xl" />
              <SkeletonBlock className="h-44 rounded-xl hidden lg:block" />
            </div>
          ) : rooms.length === 0 ? (
            <EmptyState
              icon={<Tv className="w-5 h-5" aria-hidden="true" />}
              title="No active watch rooms"
              description={
                isAdmin
                  ? 'Create a synchronized watch room for videos, YouTube, or Shared Browser.'
                  : 'Enter a room code in Watch Together whenever a host shares one with you.'
              }
              action={
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() => navigate(isAdmin ? '/rooms?tab=create' : '/rooms?tab=join')}
                >
                  {isAdmin ? 'Create Watch Room' : 'Join by Room Code'}
                </Button>
              }
            />
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {rooms.slice(0, 6).map((room) => (
                <RoomCard key={room.code} room={room} onJoin={handleJoinRoomQuick} />
              ))}
            </div>
          )}
        </section>

        {/* Recently Added Videos */}
        <section aria-label="Recently Added Videos">
          {loading ? (
            <div>
              <SectionHeader title="Recently Added" actionLabel="Timeline" actionTo="/recent" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SkeletonBlock className="h-52 rounded-xl" />
                <SkeletonBlock className="h-52 rounded-xl" />
                <SkeletonBlock className="h-52 rounded-xl hidden lg:block" />
                <SkeletonBlock className="h-52 rounded-xl hidden lg:block" />
              </div>
            </div>
          ) : recentlyAddedVideos.length > 0 ? (
            <HorizontalMediaScroller
              title="Recently Added"
              subtitle="Play immediately or open inside a synchronized Watch Together room"
              actionLabel="View Timeline"
              actionTo="/recent"
            >
              {recentlyAddedVideos.map((vid) => (
                <VideoCard
                  key={String(vid.id)}
                  video={vid}
                  onPlay={handlePlayVideo}
                  onWatchTogether={(video) => {
                    setWatchTogetherVideo(video);
                    setWatchTogetherOpen(true);
                  }}
                  className="w-64 sm:w-72 shrink-0 snap-start"
                />
              ))}
            </HorizontalMediaScroller>
          ) : (
            <div>
              <SectionHeader title="Recently Added" actionLabel="Explore" actionTo="/explore" />
              <EmptyState
                icon={<Film className="w-5 h-5" aria-hidden="true" />}
                title={searchQuery.trim() ? 'No matching videos found' : 'No videos imported yet'}
                description={
                  searchQuery.trim()
                    ? 'Try another keyword or clear your search filter.'
                    : isAdmin
                    ? 'Head to Import Source to upload videos or link a Google Drive folder.'
                    : 'Videos imported by your hosts or added to your rooms appear here.'
                }
                action={
                  isAdmin && !searchQuery.trim() ? (
                    <Button variant="brand" size="sm" onClick={() => navigate('/import-source')}>
                      Open Import Source
                    </Button>
                  ) : undefined
                }
              />
            </div>
          )}
        </section>

        {/* Source Shortcuts */}
        <section aria-label="Browse Sources">
          <SectionHeader
            title="Sources &amp; Spaces"
            subtitle="Jump directly to filtered library views or collaborative rooms"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <CategoryCard
              title="All Media"
              description="Browse every uploaded, Drive, and local item."
              countLabel={`${playableVideos.length}`}
              icon={Film}
              onClick={() => navigate('/explore')}
            />
            <CategoryCard
              title="Uploaded Files"
              description="Videos stored directly on your Movbee server."
              countLabel={`${sourceCounts.uploaded}`}
              icon={HardDrive}
              onClick={() => navigate('/explore?source=upload')}
            />
            <CategoryCard
              title="Google Drive"
              description="Stream directly from Drive imports and folders."
              countLabel={`${sourceCounts.drive}`}
              icon={Cloud}
              onClick={() => navigate('/explore?source=drive')}
            />
            <CategoryCard
              title="Shared Browser"
              description="Launch collaborative browsing or YouTube rooms."
              countLabel={`${rooms.length} live`}
              icon={Globe}
              onClick={() => navigate('/rooms?tab=browser')}
            />
          </div>
        </section>
      </div>

      <WatchTogetherModal
        open={watchTogetherOpen}
        onClose={() => setWatchTogetherOpen(false)}
        video={watchTogetherVideo}
        isAdmin={isAdmin}
        rooms={rooms}
      />
    </AppShell>
  );
};
