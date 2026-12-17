import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { Cloud, Film, HardDrive, Search, SlidersHorizontal, Users } from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { AppShell } from '../components/layout/AppShell';
import {
  CategoryCard,
  SectionHeader,
  VideoCard,
  WatchTogetherModal,
} from '../components/media';
import { AlertBanner, Button, EmptyState, SkeletonBlock } from '../components/ui';
import { useMediaPlayback, type MediaVideoItem } from '../context/MediaPlaybackContext';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import type { UserProfileResponse } from '../utils/authValidation.ts';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';

type SourceFilter = 'ALL' | 'upload' | 'drive' | 'local';
type SortOption = 'recent' | 'title' | 'duration' | 'size';

function normalizeSortParam(raw: string | null): SortOption {
  const clean = (raw || '').trim().toLowerCase();
  if (clean === 'title' || clean === 'duration' || clean === 'size') return clean;
  return 'recent';
}

export const ExplorePage: React.FC = () => {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { playVideo } = useMediaPlayback();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const initialQuery = searchParams.get('search') || '';
  const initialSource = (searchParams.get('source') || 'ALL').toLowerCase();
  const normalizedInitialSource: SourceFilter =
    initialSource === 'upload' || initialSource === 'drive' || initialSource === 'local'
      ? initialSource
      : 'ALL';

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(normalizedInitialSource);
  const [sortBy, setSortBy] = useState<SortOption>(normalizeSortParam(searchParams.get('sort')));

  useEffect(() => {
    const qParam = searchParams.get('search') || '';
    const srcParam = (searchParams.get('source') || 'ALL').toLowerCase();
    const normSrc: SourceFilter =
      srcParam === 'upload' || srcParam === 'drive' || srcParam === 'local' ? srcParam : 'ALL';
    const normSort = normalizeSortParam(searchParams.get('sort'));
    setSearchQuery(qParam);
    setSourceFilter(normSrc);
    setSortBy(normSort);
  }, [searchParams]);

  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const loadExploreData = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [videoList, roomList] = await Promise.all([
        api.getVideos(searchQuery.trim() || undefined),
        api.getRooms(),
      ]);
      setVideos(Array.isArray(videoList) ? videoList : []);
      setRooms(Array.isArray(roomList) ? roomList.filter((r) => r.active) : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load media catalog.');
    } finally {
      setLoading(false);
    }
  }, [searchQuery]);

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
    void loadExploreData();
  }, [loadExploreData]);

  // Keep URL query synchronized cleanly
  const handleSelectSource = (src: SourceFilter) => {
    setSourceFilter(src);
    const next = new URLSearchParams(searchParams);
    if (src === 'ALL') next.delete('source');
    else next.set('source', src);
    setSearchParams(next, { replace: true });
  };

  const handleSelectSort = (nextSort: SortOption) => {
    setSortBy(nextSort);
    const next = new URLSearchParams(searchParams);
    if (nextSort === 'recent') next.delete('sort');
    else next.set('sort', nextSort);
    setSearchParams(next, { replace: true });
  };

  const playableVideos = useMemo(
    () => videos.filter((v) => isPlayableMediaItem(v)),
    [videos]
  );

  const sourceCounts = useMemo(() => {
    let upload = 0;
    let drive = 0;
    let local = 0;
    for (const v of playableVideos) {
      const src = (v.source || 'upload').toLowerCase();
      if (src === 'drive') drive++;
      else if (src === 'local') local++;
      else upload++;
    }
    return { all: playableVideos.length, upload, drive, local };
  }, [playableVideos]);

  const filteredAndSortedVideos = useMemo(() => {
    const list = playableVideos.filter((v) => {
      const src = (v.source || 'upload').toLowerCase();
      if (sourceFilter === 'ALL') return true;
      return src === sourceFilter;
    });

    const sorted = [...list];
    if (sortBy === 'title') {
      sorted.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'duration') {
      sorted.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    } else if (sortBy === 'size') {
      sorted.sort((a, b) => (b.size || 0) - (a.size || 0));
    } else {
      sorted.sort((a, b) => {
        const da = a.uploadDate ? new Date(a.uploadDate).getTime() : 0;
        const db = b.uploadDate ? new Date(b.uploadDate).getTime() : 0;
        return db - da;
      });
    }
    return sorted;
  }, [playableVideos, sourceFilter, sortBy]);

  const handlePlay = (video: MediaVideoItem) => {
    if ((video.source || '').toLowerCase() === 'local') {
      setWatchTogetherVideo(video);
      setWatchTogetherOpen(true);
      return;
    }
    playVideo(video);
  };

  const handleOpenWatchTogetherById = useCallback(
    (videoId: string | number) => {
      const matched = videos.find((v) => String(v.id) === String(videoId)) || null;
      setWatchTogetherVideo(matched);
      setWatchTogetherOpen(true);
    },
    [videos]
  );

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={handleOpenWatchTogetherById}
      userProfile={userProfile}
    >
      <div className="space-y-8">
        {/* Page Header + Filter Controls */}
        <section className="rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 sm:p-7 space-y-5">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--mb-text-primary)]">
                Explore Media Library
              </h1>
              <p className="mt-1 text-sm text-[var(--mb-text-muted)]">
                Search, filter, preview, or launch any title into a synchronized watch room.
              </p>
            </div>

            {isAdmin && (
              <Button variant="primary" size="sm" onClick={() => navigate('/import-source')}>
                Import Source
              </Button>
            )}
          </div>

          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            {/* Search Input */}
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--mb-text-placeholder)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search videos by title..."
                aria-label="Search videos by title"
                className="w-full h-11 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-10 pr-4 text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:border-[var(--mb-accent-primary)] focus:outline-none"
              />
            </div>

            {/* Source Filter SegmentedControl powered by Astryx */}
            <SegmentedControl
              label="Filter by source"
              size="md"
              value={sourceFilter}
              onChange={(next) => handleSelectSource(next as SourceFilter)}
            >
              <SegmentedControlItem value="ALL" label={`All (${sourceCounts.all})`} />
              <SegmentedControlItem value="upload" label={`Uploaded (${sourceCounts.upload})`} />
              <SegmentedControlItem value="drive" label={`Google Drive (${sourceCounts.drive})`} />
              <SegmentedControlItem value="local" label={`Local (${sourceCounts.local})`} />
            </SegmentedControl>

            {/* Sort Selector */}
            <div className="flex items-center gap-2 shrink-0">
              <SlidersHorizontal className="h-4 w-4 text-[var(--mb-text-muted)]" aria-hidden="true" />
              <select
                aria-label="Sort videos"
                value={sortBy}
                onChange={(e) => handleSelectSort(e.target.value as SortOption)}
                className="h-11 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 text-xs font-semibold text-[var(--mb-text-primary)] focus:border-[var(--mb-accent-primary)] focus:outline-none"
              >
                <option value="recent">Sort: Recently Added</option>
                <option value="title">Sort: Title (A–Z)</option>
                <option value="duration">Sort: Longest Duration</option>
                <option value="size">Sort: Largest Size</option>
              </select>
            </div>
          </div>
        </section>

        {/* Source Quick Cards */}
        <section aria-label="Media Categories" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <CategoryCard
            title="All Media"
            description="Every video indexed across your workspace."
            countLabel={`${sourceCounts.all}`}
            icon={Film}
            accent="crimson"
            selected={sourceFilter === 'ALL'}
            onClick={() => handleSelectSource('ALL')}
          />
          <CategoryCard
            title="Uploaded Files"
            description="MP4 & WebM titles uploaded directly."
            countLabel={`${sourceCounts.upload}`}
            icon={HardDrive}
            accent="blue"
            selected={sourceFilter === 'upload'}
            onClick={() => handleSelectSource('upload')}
          />
          <CategoryCard
            title="Google Drive"
            description="Public Drive folder imports with streaming cache."
            countLabel={`${sourceCounts.drive}`}
            icon={Cloud}
            accent="purple"
            selected={sourceFilter === 'drive'}
            onClick={() => handleSelectSource('drive')}
          />
          <CategoryCard
            title="Watch Rooms"
            description="Jump to live synchronized rooms & shared browser."
            countLabel={`${rooms.length} live`}
            icon={Users}
            accent="emerald"
            onClick={() => navigate('/rooms')}
          />
        </section>

        {error && (
          <AlertBanner tone="error">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadExploreData()}>
                Retry
              </Button>
            </div>
          </AlertBanner>
        )}

        {/* Results Grid */}
        <section aria-label="Video Catalog">
          <SectionHeader
            title={sourceFilter === 'ALL' ? 'All Videos' : `${sourceFilter.toUpperCase()} Videos`}
            subtitle={`Showing ${filteredAndSortedVideos.length} matching titles`}
          />

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              <SkeletonBlock className="h-60 w-full rounded-2xl" />
              <SkeletonBlock className="h-60 w-full rounded-2xl" />
              <SkeletonBlock className="h-60 w-full rounded-2xl" />
              <SkeletonBlock className="h-60 w-full rounded-2xl" />
            </div>
          ) : filteredAndSortedVideos.length === 0 ? (
            <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-8">
              <EmptyState
                icon={<Film className="w-6 h-6" aria-hidden="true" />}
                title="No videos match these filters"
                description="Clear the search input or switch to All Media to view the full library."
                action={
                  <Button
                    variant="secondary"
                    size="sm"
                    onClick={() => {
                      setSearchQuery('');
                      handleSelectSource('ALL');
                    }}
                  >
                    Reset Filters
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {filteredAndSortedVideos.map((vid) => (
                <VideoCard
                  key={String(vid.id)}
                  video={vid}
                  onPlay={handlePlay}
                  onWatchTogether={(video) => {
                    setWatchTogetherVideo(video);
                    setWatchTogetherOpen(true);
                  }}
                />
              ))}
            </div>
          )}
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
