import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Cloud,
  Film,
  Globe,
  HardDrive,
  Plus,
  RefreshCw,
  ShieldCheck,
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
  const [searchQuery, setSearchQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Watch Together modal state
  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const loadHomeData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [videoList, roomList] = await Promise.all([
        api.getVideos(searchQuery || undefined),
        api.getRooms(),
      ]);
      setVideos(Array.isArray(videoList) ? videoList : []);
      setRooms(Array.isArray(roomList) ? roomList.filter((r) => r.active) : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load home feed from Movbee.');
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
        setAuthData(token, me.username, me.role);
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

  const featuredVideo = useMemo(() => {
    if (videos.length === 0) return null;
    const playable = videos.find((v) => (v.source || '').toLowerCase() !== 'local');
    return playable || videos[0];
  }, [videos]);

  const recentlyAddedVideos = useMemo(() => videos.slice(0, 10), [videos]);

  const videoLookup = useMemo(() => {
    const map = new Map<string, MediaVideoItem>();
    for (const v of videos) map.set(String(v.id), v);
    return map;
  }, [videos]);

  const sourceCounts = useMemo(() => {
    let uploaded = 0;
    let drive = 0;
    let local = 0;
    for (const v of videos) {
      const src = (v.source || 'upload').toLowerCase();
      if (src === 'drive') drive++;
      else if (src === 'local') local++;
      else uploaded++;
    }
    return { uploaded, drive, local };
  }, [videos]);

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
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8">
        {error && (
          <AlertBanner tone="error" title="Could not load home">
            {error}
          </AlertBanner>
        )}

        {/* Quick Utility Action Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge tone={isAdmin ? 'brand' : 'neutral'} dot>
              {isAdmin ? 'Host / Admin Workspace' : 'Viewer Workspace'}
            </StatusBadge>
            <span className="text-xs text-[var(--mb-text-muted)]">
              {rooms.length} active {rooms.length === 1 ? 'room' : 'rooms'} • {videos.length}{' '}
              {videos.length === 1 ? 'video' : 'videos'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdmin ? (
              <Button variant="primary" size="sm" onClick={() => navigate('/rooms?action=create')}>
                <Plus className="h-4 w-4" aria-hidden="true" />
                Create Watch Room
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={() => navigate('/rooms?action=join')}>
                <Users className="h-4 w-4" aria-hidden="true" />
                Join by Code
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={() => navigate('/rooms?tab=browser')}>
              <Globe className="h-4 w-4 text-[#8B5CF6]" aria-hidden="true" />
              Shared Browser
            </Button>
            {isAdmin && (
              <Button variant="ghost" size="sm" onClick={() => navigate('/admin')}>
                <ShieldCheck className="h-4 w-4 text-[#E11D48]" aria-hidden="true" />
                Admin Console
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
            isAdmin={isAdmin}
            onPlay={handlePlayVideo}
            onWatchTogether={(video) => {
              setWatchTogetherVideo(video);
              setWatchTogetherOpen(true);
            }}
            onPrimaryFallbackAction={() =>
              navigate(isAdmin ? '/rooms?action=create' : '/rooms?action=join')
            }
            onSecondaryFallbackAction={() => navigate(isAdmin ? '/admin' : '/rooms')}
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
              title={searchQuery.trim() ? `Search Results for "${searchQuery}"` : 'Recently Added'}
              subtitle="Play immediately or start a synchronized Watch Together room"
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
                      ? 'Head to the Admin Console to upload MP4/WebM files or import a Google Drive folder.'
                      : 'Videos added by your room hosts will appear here automatically.'
                  }
                  action={
                    isAdmin && !searchQuery.trim() ? (
                      <Button variant="primary" size="sm" onClick={() => navigate('/admin')}>
                        Open Admin Console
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
              countLabel={`${videos.length} items`}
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
