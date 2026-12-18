import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Clock, Film, Search, SlidersHorizontal } from 'lucide-react';
import { Link, useNavigate } from 'react-router-dom';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { AppShell } from '../components/layout/AppShell';
import { VideoCard, WatchTogetherModal } from '../components/media';
import { AlertBanner, Button, EmptyState, PageHeader, SkeletonBlock } from '../components/ui';
import { useMediaPlayback, type MediaVideoItem } from '../context/MediaPlaybackContext';
import { api, getRole, getToken, setAuthData, type RoomSummary } from '../services/api';
import type { UserProfileResponse } from '../utils/authValidation.ts';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';

type RecentSourceFilter = 'ALL' | 'upload' | 'drive' | 'local';
type RecentSortOrder = 'newest' | 'title' | 'duration';

function getTimelineBucket(isoDate?: string): string {
  if (!isoDate) return 'Earlier Archive';
  const parsed = new Date(isoDate);
  if (Number.isNaN(parsed.getTime())) return 'Earlier Archive';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const ts = parsed.getTime();
  const diffDays = (startOfToday - ts) / (24 * 60 * 60 * 1000);
  if (ts >= startOfToday) return 'Today';
  if (diffDays <= 7) return 'This Week';
  if (diffDays <= 30) return 'Last 30 Days';
  return 'Earlier Archive';
}

export const RecentlyAddedPage: React.FC = () => {
  const navigate = useNavigate();
  const { playVideo } = useMediaPlayback();

  const [role, setRole] = useState<string>(() => getRole() || '');
  const isAdmin = role === 'ROLE_ADMIN';
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);

  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [sourceFilter, setSourceFilter] = useState<RecentSourceFilter>('ALL');
  const [sortBy, setSortBy] = useState<RecentSortOrder>('newest');

  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const loadRecent = useCallback(async () => {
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
      setError(err instanceof Error ? err.message : 'Unable to load recently added videos.');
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
    void loadRecent();
  }, [loadRecent]);

  const playableVideos = useMemo(
    () => videos.filter((v) => isPlayableMediaItem(v)),
    [videos]
  );

  const filteredSorted = useMemo(() => {
    const filtered = playableVideos.filter((v) => {
      if (sourceFilter === 'ALL') return true;
      return (v.source || 'upload').toLowerCase() === sourceFilter;
    });
    const list = [...filtered];
    if (sortBy === 'title') {
      list.sort((a, b) => a.title.localeCompare(b.title));
    } else if (sortBy === 'duration') {
      list.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    } else {
      list.sort((a, b) => {
        const da = a.uploadDate ? new Date(a.uploadDate).getTime() : 0;
        const db = b.uploadDate ? new Date(b.uploadDate).getTime() : 0;
        return db - da;
      });
    }
    return list;
  }, [playableVideos, sourceFilter, sortBy]);

  const groupedTimeline = useMemo(() => {
    const order = ['Today', 'This Week', 'Last 30 Days', 'Earlier Archive'];
    const map = new Map<string, MediaVideoItem[]>();
    for (const key of order) map.set(key, []);
    for (const item of filteredSorted) {
      const bucket = getTimelineBucket(item.uploadDate);
      const arr = map.get(bucket) || [];
      arr.push(item);
      map.set(bucket, arr);
    }
    return order
      .map((label) => ({ label, items: map.get(label) || [] }))
      .filter((group) => group.items.length > 0);
  }, [filteredSorted]);

  const handlePlay = (video: MediaVideoItem) => {
    if ((video.source || '').toLowerCase() === 'local') {
      setWatchTogetherVideo(video);
      setWatchTogetherOpen(true);
      return;
    }
    playVideo(video);
  };

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={(videoId) => {
        const matched = playableVideos.find((v) => String(v.id) === String(videoId)) || null;
        setWatchTogetherVideo(matched);
        setWatchTogetherOpen(true);
      }}
      userProfile={userProfile}
    >
      <div className="space-y-6">
        <PageHeader
          eyebrow="Chronological Feed"
          title="Recently Added"
          description="Uploaded files, imported Google Drive videos, and registered local titles organized by recency."
          actions={
            <>
              <Link
                to="/explore"
                className="min-h-[34px] inline-flex items-center px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] text-xs font-medium text-[var(--mb-text-primary)] transition-colors"
              >
                Explore All Media
              </Link>
              {isAdmin && (
                <Button variant="brand" size="sm" onClick={() => navigate('/import-source')}>
                  Upload or Import
                </Button>
              )}
            </>
          }
        />

        <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 flex flex-col lg:flex-row lg:items-center gap-3">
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
              placeholder="Search recent uploads and imports"
              aria-label="Search recent uploads and imports"
              className="w-full h-9 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-9 pr-3 text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:border-[var(--mb-accent-control)] focus:outline-none"
            />
          </div>

          <SegmentedControl
            label="Filter recent media by source"
            size="sm"
            value={sourceFilter}
            onChange={(next) => setSourceFilter(next as RecentSourceFilter)}
          >
            <SegmentedControlItem value="ALL" label="All" />
            <SegmentedControlItem value="upload" label="Uploaded" />
            <SegmentedControlItem value="drive" label="Google Drive" />
            <SegmentedControlItem value="local" label="Local" />
          </SegmentedControl>

          <div className="flex items-center gap-2 shrink-0">
            <SlidersHorizontal className="h-3.5 w-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
            <select
              aria-label="Sort timeline"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as RecentSortOrder)}
              className="h-9 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-2.5 text-xs font-medium text-[var(--mb-text-primary)] focus:border-[var(--mb-accent-control)] focus:outline-none"
            >
              <option value="newest">Newest First</option>
              <option value="title">Title (A–Z)</option>
              <option value="duration">Longest Duration</option>
            </select>
          </div>
        </section>

        {error && (
          <AlertBanner tone="error">
            <div className="flex items-center justify-between gap-3">
              <span>{error}</span>
              <Button variant="secondary" size="sm" onClick={() => void loadRecent()}>
                Retry
              </Button>
            </div>
          </AlertBanner>
        )}

        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            <SkeletonBlock className="h-56 rounded-xl" />
            <SkeletonBlock className="h-56 rounded-xl" />
            <SkeletonBlock className="h-56 rounded-xl" />
            <SkeletonBlock className="h-56 rounded-xl" />
          </div>
        ) : filteredSorted.length === 0 ? (
          <EmptyState
            icon={<Film className="w-5 h-5" aria-hidden="true" />}
            title="No recently added videos yet"
            description={
              searchQuery.trim()
                ? 'Try clearing your search filter to view recent media.'
                : isAdmin
                ? 'Import or upload videos in Import Source to see them appear chronologically here.'
                : 'Recent media added by workspace hosts or inside your watch rooms will appear here.'
            }
            action={
              isAdmin && !searchQuery.trim() ? (
                <Button variant="brand" size="sm" onClick={() => navigate('/import-source')}>
                  Open Import Source
                </Button>
              ) : undefined
            }
          />
        ) : sortBy === 'newest' ? (
          <div className="space-y-8">
            {groupedTimeline.map((group) => (
              <section key={group.label} aria-label={group.label} className="space-y-4">
                <div className="flex items-center gap-2 border-b border-[var(--mb-border-subtle)] pb-2">
                  <Clock className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" strokeWidth={1.75} aria-hidden="true" />
                  <h2 className="text-sm font-semibold text-[var(--mb-text-primary)]">{group.label}</h2>
                  <span className="text-xs font-mono text-[var(--mb-text-muted)] tabular-nums">
                    ({group.items.length})
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
                  {group.items.map((vid) => (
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
              </section>
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredSorted.map((vid) => (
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
