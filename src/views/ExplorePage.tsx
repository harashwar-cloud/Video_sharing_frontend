import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { Cloud, Film, HardDrive, LayoutGrid, List, Play, Search, SlidersHorizontal, Users } from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { AppShell } from '../components/layout/AppShell';
import {
  formatMediaDate,
  formatMediaDuration,
  formatMediaSize,
  getVideoSourceMeta,
  SectionHeader,
  VideoCard,
  WatchTogetherModal,
} from '../components/media';
import { AlertBanner, Button, EmptyState, PageHeader, SkeletonBlock } from '../components/ui';
import { useMediaPlayback, type MediaVideoItem } from '../context/MediaPlaybackContext';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import type { UserProfileResponse } from '../utils/authValidation.ts';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';

type SourceFilter = 'ALL' | 'upload' | 'drive' | 'local';
type SortOption = 'recent' | 'title' | 'duration' | 'size';
type ViewLayout = 'grid' | 'table';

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
  const [viewMode, setViewMode] = useState<ViewLayout>('grid');

  const initialQuery = searchParams.get('search') || '';
  const initialSource = (searchParams.get('source') || 'ALL').toLowerCase();
  const normalizedInitialSource: SourceFilter =
    initialSource === 'upload' || initialSource === 'drive' || initialSource === 'local'
      ? initialSource
      : 'ALL';

  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [sourceFilter, setSourceFilter] = useState<SourceFilter>(normalizedInitialSource);
  const [sortBy, setSortBy] = useState<SortOption>(() => normalizeSortParam(searchParams.get('sort')));

  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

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
      const matched = playableVideos.find((v) => String(v.id) === String(videoId)) || null;
      setWatchTogetherVideo(matched);
      setWatchTogetherOpen(true);
    },
    [playableVideos]
  );

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={handleOpenWatchTogetherById}
      userProfile={userProfile}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Media Catalog"
          title="Explore Media"
          description="Search, filter, sort, preview, or launch any available video inside a synchronized Watch Together room."
          actions={
            <>
              <Link
                to="/recent"
                className="min-h-[34px] inline-flex items-center px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] text-xs font-medium text-[var(--mb-text-primary)] transition-colors"
              >
                Timeline View
              </Link>
              {isAdmin && (
                <Button variant="brand" size="sm" onClick={() => navigate('/import-source')}>
                  Import Media
                </Button>
              )}
            </>
          }
        />

        {/* Dense Toolbar */}
        <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center gap-3">
            <div className="relative flex-1">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--mb-text-placeholder)]"
                strokeWidth={1.75}
                aria-hidden="true"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter media by title"
                aria-label="Filter media by title"
                className="w-full h-9 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-9 pr-3 text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:border-[var(--mb-accent-control)] focus:outline-none"
              />
            </div>

            <SegmentedControl
              label="Filter by source"
              size="sm"
              value={sourceFilter}
              onChange={(next) => handleSelectSource(next as SourceFilter)}
            >
              <SegmentedControlItem value="ALL" label={`All (${sourceCounts.all})`} />
              <SegmentedControlItem value="upload" label={`Uploaded (${sourceCounts.upload})`} />
              <SegmentedControlItem value="drive" label={`Google Drive (${sourceCounts.drive})`} />
              <SegmentedControlItem value="local" label={`Local (${sourceCounts.local})`} />
            </SegmentedControl>

            <div className="flex items-center gap-2 shrink-0">
              <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
              <select
                aria-label="Sort media"
                value={sortBy}
                onChange={(e) => handleSelectSort(e.target.value as SortOption)}
                className="h-9 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-2.5 text-xs font-medium text-[var(--mb-text-primary)] focus:border-[var(--mb-accent-control)] focus:outline-none"
              >
                <option value="recent">Recently Added</option>
                <option value="title">Title (A–Z)</option>
                <option value="duration">Longest Duration</option>
                <option value="size">Largest Size</option>
              </select>

              <div className="inline-flex rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-0.5">
                <button
                  type="button"
                  aria-label="Grid layout"
                  aria-pressed={viewMode === 'grid'}
                  onClick={() => setViewMode('grid')}
                  className={`h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors ${
                    viewMode === 'grid'
                      ? 'bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)]'
                      : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <LayoutGrid className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  aria-label="Table layout"
                  aria-pressed={viewMode === 'table'}
                  onClick={() => setViewMode('table')}
                  className={`h-7 w-7 rounded-md inline-flex items-center justify-center transition-colors ${
                    viewMode === 'table'
                      ? 'bg-[var(--mb-bg-surface)] text-[var(--mb-text-primary)]'
                      : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <List className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          </div>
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

        <section aria-label="Media Results">
          <SectionHeader
            title={
              sourceFilter === 'ALL'
                ? 'All Library Media'
                : sourceFilter === 'upload'
                ? 'Uploaded Files'
                : sourceFilter === 'drive'
                ? 'Google Drive Media'
                : 'Local Media'
            }
            subtitle={`${filteredAndSortedVideos.length} playable item(s)`}
          />

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              <SkeletonBlock className="h-56 rounded-xl" />
              <SkeletonBlock className="h-56 rounded-xl" />
              <SkeletonBlock className="h-56 rounded-xl" />
              <SkeletonBlock className="h-56 rounded-xl" />
            </div>
          ) : filteredAndSortedVideos.length === 0 ? (
            <EmptyState
              icon={<Film className="w-5 h-5" aria-hidden="true" />}
              title="No media matches these filters"
              description="Clear your search text or switch back to All Media to browse all available titles."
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
          ) : viewMode === 'grid' ? (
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
          ) : (
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--mb-border-subtle)] text-xs font-medium text-[var(--mb-text-muted)]">
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Added</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mb-border-subtle)]">
                  {filteredAndSortedVideos.map((vid) => {
                    const srcMeta = getVideoSourceMeta(vid.source);
                    const isLocal = (vid.source || '').toLowerCase() === 'local';
                    const Icon =
                      (vid.source || '').toLowerCase() === 'drive'
                        ? Cloud
                        : isLocal
                        ? HardDrive
                        : Film;
                    return (
                      <tr key={String(vid.id)} className="hover:bg-[var(--mb-bg-elevated)]/40">
                        <td className="py-3 px-4 font-medium text-[var(--mb-text-primary)] max-w-[260px] truncate">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Icon className="w-3.5 h-3.5 text-[var(--mb-text-muted)] shrink-0" aria-hidden="true" />
                            <span className="truncate">{vid.title}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--mb-text-muted)]">{srcMeta.label}</td>
                        <td className="py-3 px-4 text-xs font-mono text-[var(--mb-text-muted)] tabular-nums">
                          {formatMediaDuration(vid.duration) || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs font-mono text-[var(--mb-text-muted)] tabular-nums">
                          {formatMediaSize(vid.size) || '—'}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--mb-text-muted)] tabular-nums">
                          {formatMediaDate(vid.uploadDate) || '—'}
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="inline-flex items-center gap-1.5">
                            {!isLocal && (
                              <Button variant="secondary" size="sm" onClick={() => handlePlay(vid)}>
                                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                                Play
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              onClick={() => {
                                setWatchTogetherVideo(vid);
                                setWatchTogetherOpen(true);
                              }}
                            >
                              <Users className="w-3.5 h-3.5" aria-hidden="true" />
                              Watch
                            </Button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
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
