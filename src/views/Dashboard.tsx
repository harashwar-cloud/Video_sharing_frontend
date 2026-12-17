import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cloud,
  Film,
  HardDrive,
  Plus,
  RefreshCw,
  Tv,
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
import { AlertBanner, Button, EmptyState, SkeletonBlock, StatusBadge } from '../components/ui';
import {
  useMediaPlayback,
  type MediaVideoItem,
} from '../context/MediaPlaybackContext';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';
import { classifyRoomJoinError, markRoomJustJoined } from '../utils/roomAccess.ts';
import type { UserProfileResponse } from '../utils/authValidation.ts';

export const Dashboard: React.FC = () => {
  const navigate = useNavigate();
  const { continueWatching, playVideo } = useMediaPlayback();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [featuredVideoId, setFeaturedVideoId] = useState<string | number | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [healthHint, setHealthHint] = useState('');

  // Watch Together modal state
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
        setVideos(shuffleVideos(Array.isArray(videosRes.value) ? videosRes.value : []));
      }
      if (roomsRes.status === 'fulfilled') {
        setRooms(Array.isArray(roomsRes.value) ? roomsRes.value.filter((r) => r.active) : []);
      }
      if (videosRes.status === 'rejected' && roomsRes.status === 'rejected') {
        const primaryErr =
          videosRes.reason instanceof Error
            ? videosRes.reason.message
            : 'Unable to load home feed from Movbee.';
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
            ? `Some home data could not be loaded: ${partialReason.message}`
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

  const handleOpenWatchTogetherById = useCallback(
    (videoId: string | number) => {
      const matched = videos.find((v) => String(v.id) === String(videoId)) || null;
      setWatchTogetherVideo(matched);
      setWatchTogetherOpen(true);
    },
    [videos]
  );

  const handleJoinRoomQuick = async (room: RoomSummary) => {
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

  const playableVideos = useMemo(
    () => videos.filter((v) => isPlayableMediaItem(v)),
    [videos]
  );

  const featuredVideo = useMemo(() => {
    if (playableVideos.length === 0) return null;
    const streamable = playableVideos.find((v) => (v.source || '').toLowerCase() !== 'local');
    const defaultVideo = streamable || playableVideos[0];
    return playableVideos.find((v) => String(v.id) === String(featuredVideoId)) || defaultVideo;
  }, [featuredVideoId, playableVideos]);

  const recentlyAddedVideos = useMemo(() => playableVideos.slice(0, 10), [playableVideos]);

  useEffect(() => {
    if (featuredVideoId !== null && !playableVideos.some((v) => String(v.id) === String(featuredVideoId))) {
      setFeaturedVideoId(null);
    }
  }, [featuredVideoId, playableVideos]);

  const handlePreviewComplete = useCallback(() => {
    if (recentlyAddedVideos.length < 2) return;
    const currentIndex = recentlyAddedVideos.findIndex(
      (item) => String(item.id) === String(featuredVideo?.id)
    );
    const next = recentlyAddedVideos[(currentIndex + 1) % recentlyAddedVideos.length];
    if (next) setFeaturedVideoId(next.id);
  }, [featuredVideo?.id, recentlyAddedVideos]);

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

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={handleOpenWatchTogetherById}
      userProfile={userProfile}
    >
      <div className="space-y-8">
        {error && (
          <AlertBanner tone="error" title="Could not load home">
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

        {/* Quick Utility Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={isAdmin ? 'brand' : 'neutral'} dot>
              {isAdmin ? 'Host / Admin Workspace' : 'Viewer Workspace'}
            </StatusBadge>
            <span className="text-xs text-[var(--mb-text-muted)]">
              {rooms.length} active {rooms.length === 1 ? 'room' : 'rooms'} • {playableVideos.length}{' '}
              {playableVideos.length === 1 ? 'video' : 'videos'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <Button variant="primary" size="sm" onClick={() => navigate('/rooms?tab=create')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Watch Room
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => navigate('/rooms?tab=join')}>
                <Users className="h-4 w-4" aria-hidden="true" />
                Join by Code
              </Button>
            )}
            {isAdmin && (
              <Button variant="secondary" size="sm" onClick={() => navigate('/rooms?tab=join')}>
                <Users className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
                Join Room
              </Button>
            )}
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void loadHomeData()}
              aria-label="Refresh home feed"
              className="px-2.5"
            >
              <RefreshCw className={`h-4 w-4 ${loading ? 'animate-spin' : ''}`} aria-hidden="true" />
            </Button>
          </div>
        </div>

        {/* Hero Featured Section */}
        {loading && videos.length === 0 ? (
          <SkeletonBlock className="h-72 w-full rounded-3xl" />
        ) : (
          <FeaturedVideoCard
            video={featuredVideo}
            playlist={recentlyAddedVideos}
            isAdmin={isAdmin}
            onSelectVideo={(video) => setFeaturedVideoId(video.id)}
            onPreviewComplete={handlePreviewComplete}
            onPlay={handlePlayVideo}
            onWatchTogether={(video) => {
              setWatchTogetherVideo(video);
              setWatchTogetherOpen(true);
            }}
            onPrimaryFallbackAction={() =>
              navigate(isAdmin ? '/rooms?action=create' : '/rooms?action=join')
            }
            onSecondaryFallbackAction={() => navigate(isAdmin ? '/import-source' : '/rooms')}
          />
        )}

        {/* Continue Watching (only shown when real browser history exists) */}
        {continueWatching.length > 0 && (
          <HorizontalMediaScroller
            title="Continue Watching"
            subtitle="Pick up where you left off in your media preview"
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
        )}

        {/* Active Watch Together Rooms */}
        <section aria-label="Watch Together Rooms">
          {rooms.length > 0 ? (
            <HorizontalMediaScroller
              title="Watch Together"
              subtitle="Live synchronized rooms currently open in Movbee"
              actionLabel="All Rooms"
              actionTo="/rooms"
            >
              {rooms.map((room) => (
                <RoomCard
                  key={room.code}
                  room={room}
                  onJoin={handleJoinRoomQuick}
                  className="w-72 sm:w-80 shrink-0 snap-start"
                />
              ))}
            </HorizontalMediaScroller>
          ) : (
            <div>
              <SectionHeader
                title="Watch Together"
                subtitle="Host or join synchronized movie nights, YouTube sessions, and shared browsers"
                actionLabel="Open Rooms"
                actionTo="/rooms"
              />
              <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6">
                <EmptyState
                  icon={<Tv className="w-6 h-6" aria-hidden="true" />}
                  title="No active watch rooms right now"
                  description={
                    isAdmin
                      ? 'Create a watch room with an optional password to invite friends and start watching together.'
                      : 'Ask your host for a room code or open the Rooms hub to join when a session starts.'
                  }
                  action={
                    <Button
                      variant="primary"
                      size="sm"
                      onClick={() => navigate(isAdmin ? '/rooms?action=create' : '/rooms?action=join')}
                    >
                      {isAdmin ? 'Create Watch Room' : 'Join with Code'}
                    </Button>
                  }
                />
              </div>
            </div>
          )}
        </section>

        {/* Recently Added Videos Scroller */}
        <section aria-label="Recently Added Videos">
          {loading && videos.length === 0 ? (
            <div className="space-y-4">
              <SectionHeader title="Recently Added" actionLabel="Explore All" actionTo="/explore" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <SkeletonBlock className="h-56 w-full rounded-2xl" />
                <SkeletonBlock className="h-56 w-full rounded-2xl" />
                <SkeletonBlock className="h-56 w-full rounded-2xl hidden lg:block" />
                <SkeletonBlock className="h-56 w-full rounded-2xl hidden lg:block" />
              </div>
            </div>
          ) : recentlyAddedVideos.length > 0 ? (
            <HorizontalMediaScroller
              title={searchQuery.trim() ? `Search Results for "${searchQuery}"` : 'Your Videos'}
              subtitle="Browse your videos, switch posters, or start a synchronized Watch Together room"
              actionLabel="Browse Library"
              actionTo="/explore"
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
              <SectionHeader title="Media Library" actionLabel="Explore" actionTo="/explore" />
              <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6">
                <EmptyState
                  icon={<Film className="w-6 h-6" aria-hidden="true" />}
                  title={searchQuery.trim() ? 'No matching videos found' : 'No videos uploaded yet'}
                  description={
                    searchQuery.trim()
                      ? 'Try another keyword or clear your search filter.'
                      : isAdmin
                      ? 'Open Import Source to upload a video or import a Google Drive folder.'
                      : 'Videos added by your room hosts will appear here automatically.'
                  }
                  action={
                    isAdmin && !searchQuery.trim() ? (
                      <Button variant="primary" size="sm" onClick={() => navigate('/import-source')}>
                        Open Import Source
                      </Button>
                    ) : undefined
                  }
                />
              </div>
            </div>
          )}
        </section>

        {/* Source Categories Strip (strictly mapped to real backend video sources & rooms) */}
        <section aria-label="Browse by Source">
          <SectionHeader
            title="Browse Sources & Spaces"
            subtitle="Jump directly into filtered media collections or interactive rooms"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <CategoryCard
              title="All Library Media"
              description="Browse every uploaded and Drive-linked video ready for streaming."
              countLabel={`${playableVideos.length} items`}
              icon={Film}
              accent="crimson"
              onClick={() => navigate('/explore')}
            />
            <CategoryCard
              title="Uploaded Media"
              description="Direct server-hosted MP4 and WebM files."
              countLabel={`${sourceCounts.uploaded} files`}
              icon={HardDrive}
              accent="blue"
              onClick={() => navigate('/explore?source=upload')}
            />
            <CategoryCard
              title="Google Drive Cloud"
              description="Stream directly from imported public Google Drive folders."
              countLabel={`${sourceCounts.drive} items`}
              icon={Cloud}
              accent="purple"
              onClick={() => navigate('/explore?source=drive')}
            />
            <CategoryCard
              title="Watch & Shared Browser"
              description="Co-watch rooms, YouTube theater, and synchronized web browsing."
              countLabel={`${rooms.length} active`}
              icon={Users}
              accent="emerald"
              onClick={() => navigate('/rooms')}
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

function shuffleVideos(items: MediaVideoItem[]): MediaVideoItem[] {
  const shuffled = [...items];
  for (let index = shuffled.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  return shuffled;
}
