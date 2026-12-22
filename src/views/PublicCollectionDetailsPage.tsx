import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  File,
  FileSpreadsheet,
  FileText,
  Film,
  Flag,
  Folder,
  Image as ImageIcon,
  Pencil,
  Play,
  Presentation,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from 'lucide-react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { VideoPlayer } from '../components/VideoPlayer';
import { AuthorizedThumbnail } from '../components/media/AuthorizedThumbnail';
import { VideoThumbnail } from '../components/media/VideoThumbnail';
import { WatchTogetherModal } from '../components/media/WatchTogetherModal';
import { formatMediaDuration, formatMediaSize } from '../components/media/mediaFormatters';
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
} from '../components/ui';
import type { MediaVideoItem } from '../context/MediaPlaybackContext';
import {
  api,
  type PublicLibraryCategory,
  type PublicLibraryCollection,
  type PublicLibraryItem,
  type RoomSummary,
} from '../services/api';
import { normalizeMediaApiOrigin } from '../utils/mediaStreamHelpers';

function buildAbsoluteMovbeeUrl(relativeOrFull: string): string {
  if (/^https?:\/\//i.test(relativeOrFull)) return relativeOrFull;
  const origin = normalizeMediaApiOrigin(import.meta.env?.VITE_API_URL);
  return `${origin}${relativeOrFull.startsWith('/') ? relativeOrFull : `/${relativeOrFull}`}`;
}

function getDocumentIcon(formatLabel: string) {
  const f = (formatLabel || '').toUpperCase();
  if (f.includes('XLS') || f === 'CSV' || f === 'ODS' || f === 'SHEET') {
    return FileSpreadsheet;
  }
  if (f.includes('PPT') || f === 'ODP' || f === 'SLIDE') {
    return Presentation;
  }
  return FileText;
}

function toMediaVideoItem(item: PublicLibraryItem): MediaVideoItem {
  return {
    id: item.id,
    title: item.name,
    fileName: item.name,
    source: 'public_library',
    duration: item.durationSeconds ?? undefined,
    size: item.size,
    contentType: item.mimeType,
    resolution: item.resolution,
    thumbnailUrl: item.thumbnailUrl,
    downloadUrl: item.streamUrl || item.downloadUrl,
    mediaCategory: item.category,
    isPlayableVideo: item.isPlayableVideo,
  };
}

export const PublicCollectionDetailsPage: React.FC = () => {
  const { collectionId } = useParams<{ collectionId: string }>();
  const navigate = useNavigate();
  const showToast = useToast();

  const [collection, setCollection] = useState<PublicLibraryCollection | null>(null);
  const [items, setItems] = useState<PublicLibraryItem[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState<'all' | PublicLibraryCategory>('all');

  // Custom Video Player Modal
  const [playerItem, setPlayerItem] = useState<PublicLibraryItem | null>(null);
  const [playerLoading, setPlayerLoading] = useState(false);
  const [playerUrl, setPlayerUrl] = useState<string | null>(null);
  const [playerError, setPlayerError] = useState('');
  const [playerNote, setPlayerNote] = useState<string | null>(null);

  // Image Lightbox Modal
  const [previewImageItem, setPreviewImageItem] = useState<PublicLibraryItem | null>(null);

  // Watch Together Modal
  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);

  // Owner Management & Reporting
  const [syncing, setSyncing] = useState(false);
  const [renameOpen, setRenameOpen] = useState(false);
  const [renameValue, setRenameValue] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('Broken or Unavailable Media');
  const [reportDetails, setReportDetails] = useState('');
  const [reporting, setReporting] = useState(false);

  const loadDetails = useCallback(async () => {
    if (!collectionId) return;
    setLoading(true);
    setError('');
    try {
      const [detailsRes, roomsRes] = await Promise.all([
        api.getPublicLibraryCollectionDetails(collectionId, {
          category: activeCategory,
          search: searchQuery.trim() || undefined,
          pageSize: 250,
        }),
        api.getRooms().catch(() => [] as RoomSummary[]),
      ]);
      setCollection(detailsRes.collection);
      setItems(Array.isArray(detailsRes.items) ? detailsRes.items : []);
      setRooms(Array.isArray(roomsRes) ? roomsRes : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to open this public collection.');
    } finally {
      setLoading(false);
    }
  }, [activeCategory, collectionId, searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadDetails();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [loadDetails]);

  const openVideoInMovbeePlayer = async (item: PublicLibraryItem) => {
    setPlayerItem(item);
    setPlayerUrl(null);
    setPlayerError('');
    setPlayerNote(null);
    setPlayerLoading(true);

    try {
      const session = await api.createPublicLibraryPlaybackSession(item.id);
      if (!session.streamUrl) {
        setPlayerError('Stream URL unavailable for this video.');
        return;
      }
      setPlayerUrl(buildAbsoluteMovbeeUrl(session.streamUrl));
      setPlayerNote(session.playbackNote || null);
      if (session.item) {
        setItems((prev) => prev.map((it) => (it.id === item.id ? session.item : it)));
      }
    } catch (err: unknown) {
      setPlayerError(
        err instanceof Error
          ? err.message
          : 'Unable to open this video right now. It may have been removed or made private.'
      );
      setItems((prev) => prev.map((it) => (it.id === item.id ? { ...it, available: false } : it)));
    } finally {
      setPlayerLoading(false);
    }
  };

  const handleSync = async () => {
    if (!collection) return;
    setSyncing(true);
    setError('');
    try {
      const res = await api.syncPublicLibraryCollection(collection.id);
      setCollection(res.collection);
      showToast({
        body: res.synced ? 'Collection refreshed cleanly.' : res.message,
        uniqueID: `pub-detail-sync-${collection.id}`,
      });
      await loadDetails();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to refresh collection.');
    } finally {
      setSyncing(false);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collection || renameValue.trim().length < 2) return;
    setRenaming(true);
    try {
      const res = await api.renamePublicLibraryCollection(collection.id, renameValue.trim());
      setCollection(res.collection);
      setRenameOpen(false);
      showToast({ body: `Renamed collection to "${res.collection.name}"`, uniqueID: `pub-ren-${collection.id}` });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to rename collection.');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!collection) return;
    setDeleting(true);
    try {
      await api.deletePublicLibraryCollection(collection.id);
      showToast({
        body: `Removed "${collection.name}" from Movbee. Google Drive source unchanged.`,
        uniqueID: `pub-del-${collection.id}`,
      });
      navigate('/public-library');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to remove collection.');
      setDeleting(false);
    }
  };

  const handleSubmitReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!collection || !reportReason.trim()) return;
    setReporting(true);
    try {
      await api.reportPublicLibraryCollection(collection.id, {
        reason: reportReason.trim(),
        details: reportDetails.trim() || undefined,
      });
      setReportOpen(false);
      setReportDetails('');
      showToast({
        body: 'Report submitted for Movbee Team review.',
        uniqueID: `pub-rep-${collection.id}`,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to submit report right now.');
    } finally {
      setReporting(false);
    }
  };

  const videos = items.filter((i) => i.category === 'video');
  const images = items.filter((i) => i.category === 'image');
  const documents = items.filter((i) => i.category === 'document');
  const otherFiles = items.filter((i) => i.category === 'other');

  const showVideos = activeCategory === 'all' || activeCategory === 'video';
  const showImages = activeCategory === 'all' || activeCategory === 'image';
  const showDocuments = activeCategory === 'all' || activeCategory === 'document';
  const showOther = activeCategory === 'all' || activeCategory === 'other';

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={(videoId) => {
        const match = items.find((i) => i.id === String(videoId));
        if (match && match.category === 'video') {
          setWatchTogetherVideo(toMediaVideoItem(match));
        }
      }}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <div>
          <Link
            to="/public-library"
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Back to Public Drive Library
          </Link>
        </div>

        {loading && !collection ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-16 w-full rounded-xl" />
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <SkeletonBlock key={idx} className="h-48 w-full rounded-xl" />
              ))}
            </div>
          </div>
        ) : !collection ? (
          <EmptyState
            icon={<AlertTriangle className="w-6 h-6" aria-hidden="true" />}
            title="Collection Unavailable"
            description={error || 'This public collection could not be found or has been removed.'}
            action={
              <Button type="button" variant="primary" size="sm" onClick={() => navigate('/public-library')}>
                Return to Library
              </Button>
            }
          />
        ) : (
          <>
            <PageHeader
              eyebrow={`Shared by ${collection.ownerDisplayName}`}
              title={collection.name}
              description={
                collection.statusMessage ||
                'Browse categorized media and files inside this collection. All media streams safely through Movbee servers.'
              }
              meta={
                <>
                  <StatusBadge tone={collection.status === 'PUBLIC' ? 'success' : 'warning'}>
                    {collection.status === 'PUBLIC' ? 'Public Collection' : 'Source Unavailable'}
                  </StatusBadge>
                  <StatusBadge tone="neutral">{collection.totalItems} Items</StatusBadge>
                </>
              }
              actions={
                <>
                  {collection.isOwner && (
                    <>
                      <Button type="button" variant="secondary" size="sm" onClick={() => void handleSync()} loading={syncing}>
                        <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                        Refresh
                      </Button>
                      <Button
                        type="button"
                        variant="secondary"
                        size="sm"
                        onClick={() => {
                          setRenameValue(collection.name);
                          setRenameOpen(true);
                        }}
                      >
                        <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        Rename
                      </Button>
                      <Button type="button" variant="danger" size="sm" onClick={() => setDeleteOpen(true)}>
                        <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    </>
                  )}
                  <Button type="button" variant="ghost" size="sm" onClick={() => setReportOpen(true)}>
                    <Flag className="w-3.5 h-3.5" aria-hidden="true" />
                    Report
                  </Button>
                </>
              }
            />

            {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}

            {/* Search & Category Navigation */}
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3.5">
              <div className="overflow-x-auto">
                <TabList
                  aria-label="Collection file categories"
                  role="tablist"
                  hasDivider
                  value={activeCategory}
                  onChange={(next) => setActiveCategory(next as 'all' | PublicLibraryCategory)}
                >
                  <Tab value="all" label={`All (${collection.totalItems})`} />
                  <Tab value="video" label={`Videos (${collection.videoCount})`} />
                  <Tab value="image" label={`Images (${collection.imageCount})`} />
                  <Tab value="document" label={`Documents (${collection.documentCount})`} />
                  <Tab value="other" label={`Other (${collection.otherCount})`} />
                </TabList>
              </div>

              <div className="relative w-full lg:w-80">
                <Search
                  className="w-4 h-4 text-[var(--mb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  aria-label="Filter files inside collection"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search files by name or subfolder..."
                  className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--mb-bg-input)] border border-[var(--mb-border-subtle)] text-sm text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-placeholder)] focus:outline-none focus:border-[var(--mb-accent-control)]"
                />
              </div>
            </div>

            {items.length === 0 ? (
              <EmptyState
                icon={<Folder className="w-6 h-6" aria-hidden="true" />}
                title="No Matching Files"
                description={
                  searchQuery
                    ? 'No files matched your search inside this collection.'
                    : 'This category does not contain any indexed files yet.'
                }
                action={
                  searchQuery || activeCategory !== 'all' ? (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      onClick={() => {
                        setSearchQuery('');
                        setActiveCategory('all');
                      }}
                    >
                      Reset Filters
                    </Button>
                  ) : undefined
                }
              />
            ) : (
              <div className="space-y-8">
                {/* 1. Videos */}
                {showVideos && videos.length > 0 && (
                  <section aria-labelledby="pub-videos-heading" className="space-y-4">
                    <div className="flex items-center justify-between gap-2">
                      <h2 id="pub-videos-heading" className="text-lg font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                        <Film className="w-4 h-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                        Videos ({videos.length})
                      </h2>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
                      {videos.map((vid) => {
                        const durationStr = formatMediaDuration(vid.durationSeconds);
                        const sizeStr = formatMediaSize(vid.size);
                        const mediaVideo = toMediaVideoItem(vid);
                        return (
                          <article
                            key={vid.id}
                            className="group flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] transition-colors overflow-hidden"
                          >
                            <div className="mb-media-stage relative aspect-video w-full overflow-hidden bg-[#0c0e13]">
                              <VideoThumbnail
                                video={mediaVideo}
                                alt={vid.name}
                                className="h-full w-full object-cover"
                                loading="lazy"
                                fallback={
                                  <div className="h-full w-full flex flex-col items-center justify-center p-4 bg-[#10131a]">
                                    <Film className="w-6 h-6 text-[#8a93a5]" aria-hidden="true" />
                                    <span className="mt-1.5 text-[11px] font-medium text-[#8a93a5]">
                                      {vid.format}
                                    </span>
                                  </div>
                                }
                              />
                              <span className="absolute top-2 left-2 rounded-md border border-white/15 bg-black/70 px-2 py-0.5 text-[11px] font-semibold text-white">
                                {vid.format}
                              </span>
                              {!vid.available && (
                                <span className="absolute top-2 right-2 rounded-md border border-rose-500/40 bg-rose-950/90 px-2 py-0.5 text-[11px] font-semibold text-rose-200">
                                  Unavailable
                                </span>
                              )}
                              {durationStr && (
                                <span className="absolute bottom-2 right-2 rounded-md bg-black/75 px-1.5 py-0.5 text-[11px] font-mono tabular-nums text-white">
                                  {durationStr}
                                </span>
                              )}
                            </div>

                            <div className="p-4 flex flex-col flex-1 gap-3">
                              <div className="min-w-0 space-y-1">
                                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate" title={vid.name}>
                                  {vid.name}
                                </h3>
                                <p className="text-xs text-[var(--mb-text-muted)] truncate tabular-nums">
                                  {[vid.format, sizeStr, vid.resolution, vid.folderPath].filter(Boolean).join(' • ')}
                                </p>
                              </div>

                              <footer className="mt-auto pt-2 flex flex-wrap items-center gap-2">
                                <Button
                                  type="button"
                                  variant="brand"
                                  size="sm"
                                  disabled={!vid.available}
                                  onClick={() => void openVideoInMovbeePlayer(vid)}
                                >
                                  <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                                  Watch
                                </Button>
                                <Button
                                  type="button"
                                  variant="secondary"
                                  size="sm"
                                  disabled={!vid.available}
                                  onClick={() => setWatchTogetherVideo(mediaVideo)}
                                >
                                  <Users className="w-3.5 h-3.5" aria-hidden="true" />
                                  Watch Together
                                </Button>
                              </footer>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 2. Images */}
                {showImages && images.length > 0 && (
                  <section aria-labelledby="pub-images-heading" className="space-y-4">
                    <h2 id="pub-images-heading" className="text-lg font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                      <ImageIcon className="w-4 h-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
                      Images ({images.length})
                    </h2>
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
                      {images.map((imgItem) => (
                        <article
                          key={imgItem.id}
                          className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden flex flex-col"
                        >
                          <button
                            type="button"
                            onClick={() => setPreviewImageItem(imgItem)}
                            className="aspect-video w-full bg-[#10131a] overflow-hidden block text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--mb-accent-control)]"
                            aria-label={`Preview image ${imgItem.name}`}
                          >
                            <AuthorizedThumbnail
                              thumbnailUrl={imgItem.thumbnailUrl}
                              alt={imgItem.name}
                              className="h-full w-full object-cover"
                              fallback={
                                <div className="h-full w-full flex items-center justify-center text-[#8a93a5]">
                                  <ImageIcon className="w-6 h-6" aria-hidden="true" />
                                </div>
                              }
                            />
                          </button>
                          <div className="p-3 space-y-1 min-w-0">
                            <p className="text-xs font-semibold text-[var(--mb-text-primary)] truncate" title={imgItem.name}>
                              {imgItem.name}
                            </p>
                            <p className="text-[11px] text-[var(--mb-text-muted)] tabular-nums truncate">
                              {[imgItem.format, formatMediaSize(imgItem.size), imgItem.folderPath].filter(Boolean).join(' • ')}
                            </p>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}

                {/* 3. Documents */}
                {showDocuments && documents.length > 0 && (
                  <section aria-labelledby="pub-docs-heading" className="space-y-4">
                    <h2 id="pub-docs-heading" className="text-lg font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                      <FileText className="w-4 h-4 text-emerald-400" aria-hidden="true" />
                      Documents ({documents.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {documents.map((docItem) => {
                        const DocIcon = getDocumentIcon(docItem.format);
                        return (
                          <article
                            key={docItem.id}
                            className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 flex items-center gap-3.5"
                          >
                            <div className="w-10 h-10 rounded-lg bg-emerald-500/10 border border-emerald-500/25 text-emerald-400 flex items-center justify-center shrink-0">
                              <DocIcon className="w-5 h-5" aria-hidden="true" />
                            </div>
                            <div className="min-w-0 flex-1 space-y-1">
                              <h3 className="text-sm font-medium text-[var(--mb-text-primary)] truncate" title={docItem.name}>
                                {docItem.name}
                              </h3>
                              <div className="flex items-center gap-2 text-xs text-[var(--mb-text-muted)] tabular-nums">
                                <StatusBadge tone="neutral">{docItem.format}</StatusBadge>
                                {docItem.size > 0 && <span>{formatMediaSize(docItem.size)}</span>}
                                {docItem.folderPath && <span className="truncate">{docItem.folderPath}</span>}
                              </div>
                            </div>
                          </article>
                        );
                      })}
                    </div>
                  </section>
                )}

                {/* 4. Other Files */}
                {showOther && otherFiles.length > 0 && (
                  <section aria-labelledby="pub-other-heading" className="space-y-4">
                    <h2 id="pub-other-heading" className="text-lg font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                      <File className="w-4 h-4 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      Other Files ({otherFiles.length})
                    </h2>
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                      {otherFiles.map((otherItem) => (
                        <article
                          key={otherItem.id}
                          className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 flex items-center gap-3.5"
                        >
                          <div className="w-10 h-10 rounded-lg bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)] flex items-center justify-center shrink-0">
                            <File className="w-5 h-5" aria-hidden="true" />
                          </div>
                          <div className="min-w-0 flex-1 space-y-1">
                            <h3 className="text-sm font-medium text-[var(--mb-text-primary)] truncate" title={otherItem.name}>
                              {otherItem.name}
                            </h3>
                            <div className="flex items-center gap-2 text-xs text-[var(--mb-text-muted)] tabular-nums">
                              <StatusBadge tone="neutral">{otherItem.format}</StatusBadge>
                              {otherItem.size > 0 && <span>{formatMediaSize(otherItem.size)}</span>}
                              {otherItem.folderPath && <span className="truncate">{otherItem.folderPath}</span>}
                            </div>
                          </div>
                        </article>
                      ))}
                    </div>
                  </section>
                )}
              </div>
            )}
          </>
        )}
      </div>

      {/* Movbee Custom Video Player Dialog */}
      <Dialog
        open={Boolean(playerItem)}
        onClose={() => {
          setPlayerItem(null);
          setPlayerUrl(null);
          setPlayerError('');
        }}
        title={playerItem?.name || 'Movbee Player'}
        subtitle={
          playerItem
            ? `${playerItem.format}${playerItem.size > 0 ? ` • ${formatMediaSize(playerItem.size)}` : ''}`
            : undefined
        }
        maxWidthClass="max-w-5xl"
      >
        <div className="space-y-4">
          {playerLoading ? (
            <div className="aspect-video w-full rounded-2xl bg-[#0B0D14] border border-[var(--mb-border-subtle)] flex flex-col items-center justify-center gap-3 text-slate-300">
              <RefreshCw className="w-8 h-8 animate-spin text-[var(--mb-accent-control)]" aria-hidden="true" />
              <span className="text-sm font-medium">Preparing Movbee playback stream...</span>
            </div>
          ) : playerError ? (
            <div className="aspect-video w-full rounded-2xl bg-[#0B0D14] border border-rose-500/30 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <AlertTriangle className="w-9 h-9 text-rose-400" aria-hidden="true" />
              <div className="space-y-1 max-w-md">
                <h3 className="text-base font-semibold text-white">Playback Unavailable</h3>
                <p className="text-xs text-slate-300">{playerError}</p>
              </div>
              {playerItem && (
                <Button type="button" variant="brand" size="sm" onClick={() => void openVideoInMovbeePlayer(playerItem)}>
                  <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
                  Retry Stream
                </Button>
              )}
            </div>
          ) : playerUrl ? (
            <VideoPlayer
              videoUrl={playerUrl}
              isAdmin={true}
              videoSource="remote"
              compatibilityWarning={playerNote}
              onRetry={() => {
                if (playerItem) void openVideoInMovbeePlayer(playerItem);
              }}
            />
          ) : null}

          {playerItem && (
            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <StatusBadge tone="info">Backend-Proxied Range Stream</StatusBadge>
              <Button
                type="button"
                variant="secondary"
                size="sm"
                disabled={!playerItem.available}
                onClick={() => {
                  const target = toMediaVideoItem(playerItem);
                  setPlayerItem(null);
                  setPlayerUrl(null);
                  setWatchTogetherVideo(target);
                }}
              >
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                Watch Together in a Room
              </Button>
            </div>
          )}
        </div>
      </Dialog>

      {/* Image Preview Modal */}
      <Dialog
        open={Boolean(previewImageItem)}
        onClose={() => setPreviewImageItem(null)}
        title={previewImageItem?.name || 'Image Preview'}
        subtitle={
          previewImageItem
            ? [previewImageItem.format, formatMediaSize(previewImageItem.size)].filter(Boolean).join(' • ')
            : undefined
        }
        maxWidthClass="max-w-3xl"
      >
        {previewImageItem && (
          <div className="aspect-video w-full rounded-xl bg-[#0B0D14] overflow-hidden flex items-center justify-center">
            <AuthorizedThumbnail
              thumbnailUrl={previewImageItem.thumbnailUrl}
              alt={previewImageItem.name}
              className="max-h-[70vh] w-auto object-contain"
              fallback={
                <div className="p-8 text-center text-sm text-slate-400">
                  Image preview unavailable.
                </div>
              }
            />
          </div>
        )}
      </Dialog>

      {/* Rename Modal */}
      <Dialog
        open={renameOpen}
        onClose={() => {
          if (!renaming) setRenameOpen(false);
        }}
        title="Rename Collection"
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <InputField
            label="Collection Name"
            value={renameValue}
            onChange={(e) => setRenameValue(e.target.value)}
            disabled={renaming}
            required
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setRenameOpen(false)} disabled={renaming}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={renaming} disabled={renaming || renameValue.trim().length < 2}>
              Save
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={deleteOpen}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={() => void handleConfirmDelete()}
        title="Remove Collection from Movbee?"
        description={`"${collection?.name || 'This collection'}" will be removed from Movbee. Your original Google Drive folder and files will not be deleted.`}
        confirmLabel="Remove Collection"
        destructive
        busy={deleting}
      />

      {/* Moderation Report Dialog */}
      <Dialog
        open={reportOpen}
        onClose={() => {
          if (!reporting) setReportOpen(false);
        }}
        title="Report Public Collection"
        subtitle="Help keep Movbee safe by flagging broken, harmful, or inappropriate shared collections."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleSubmitReport} className="space-y-4">
          <InputField
            label="Reason"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="e.g. Inappropriate content or broken files"
            disabled={reporting}
            required
          />
          <InputField
            label="Additional Details (Optional)"
            value={reportDetails}
            onChange={(e) => setReportDetails(e.target.value)}
            placeholder="Describe what needs review"
            disabled={reporting}
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setReportOpen(false)} disabled={reporting}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" size="sm" loading={reporting} disabled={reporting || reportReason.trim().length < 2}>
              Submit Report
            </Button>
          </div>
        </form>
      </Dialog>

      <WatchTogetherModal
        open={Boolean(watchTogetherVideo)}
        onClose={() => setWatchTogetherVideo(null)}
        video={watchTogetherVideo}
        rooms={rooms}
      />
    </AppShell>
  );
};
