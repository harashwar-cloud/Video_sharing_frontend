import React, { useCallback, useEffect, useState } from 'react';
import {
  FileText,
  Film,
  FolderOpen,
  Globe,
  HardDrive,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  Trash2,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { AuthorizedThumbnail } from '../components/media/AuthorizedThumbnail';
import { WatchTogetherModal } from '../components/media/WatchTogetherModal';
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
import { useMediaPlayback } from '../context/MediaPlaybackContext';
import {
  api,
  type PublicLibraryCollection,
  type RoomSummary,
} from '../services/api';

function formatSyncTimestamp(iso?: string | null): string {
  if (!iso) return 'Just indexed';
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return 'Recently updated';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'Synced just now';
  if (diffSec < 3600) return `Synced ${Math.floor(diffSec / 60)}m ago`;
  if (diffSec < 86400) return `Synced ${Math.floor(diffSec / 3600)}h ago`;
  return `Synced ${new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
}

function validateFolderUrlClient(urlInput: string): string | null {
  const raw = urlInput.trim();
  if (!raw) return 'Paste a public Google Drive folder URL.';
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') ||
      (host !== 'drive.google.com' && host !== 'docs.google.com')
    ) {
      return 'Only Google Drive folder URLs (drive.google.com) are supported.';
    }
    if (parsed.pathname.toLowerCase().includes('/file/')) {
      return 'Single-file links are not supported here. Submit a Google Drive folder link.';
    }
    if (!parsed.pathname.toLowerCase().includes('/folders/') && !parsed.searchParams.get('id')) {
      return 'Could not detect a valid folder in this Google Drive URL.';
    }
    return null;
  } catch {
    return 'Enter a complete https://drive.google.com/... folder URL.';
  }
}

export const PublicDriveLibraryPage: React.FC = () => {
  const showToast = useToast();
  const { activeVideo } = useMediaPlayback();

  const [collections, setCollections] = useState<PublicLibraryCollection[]>([]);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [mineOnly, setMineOnly] = useState(false);

  // Add Public Drive Modal
  const [addOpen, setAddOpen] = useState(false);
  const [folderUrlInput, setFolderUrlInput] = useState('');
  const [collectionNameInput, setCollectionNameInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState('');

  // Management Modals
  const [syncingId, setSyncingId] = useState<string | null>(null);
  const [renameTarget, setRenameTarget] = useState<PublicLibraryCollection | null>(null);
  const [renameInput, setRenameInput] = useState('');
  const [renaming, setRenaming] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<PublicLibraryCollection | null>(null);
  const [deleting, setDeleting] = useState(false);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const loadCollections = useCallback(async (search = searchQuery, onlyMine = mineOnly) => {
    setLoading(true);
    setError('');
    try {
      const [colRes, roomsRes] = await Promise.all([
        api.getPublicLibraryCollections({
          search: search.trim() || undefined,
          mineOnly: onlyMine,
          pageSize: 60,
        }),
        api.getRooms().catch(() => [] as RoomSummary[]),
      ]);
      setCollections(Array.isArray(colRes.collections) ? colRes.collections : []);
      setRooms(Array.isArray(roomsRes) ? roomsRes : []);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load Public Drive Library right now.');
    } finally {
      setLoading(false);
    }
  }, [mineOnly, searchQuery]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      void loadCollections(searchQuery, mineOnly);
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadCollections, mineOnly, searchQuery]);

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    const clientErr = validateFolderUrlClient(folderUrlInput);
    if (clientErr) {
      setSubmitError(clientErr);
      return;
    }

    setSubmitting(true);
    setSubmitError('');
    try {
      const res = await api.createPublicLibraryCollection({
        folderUrl: folderUrlInput.trim(),
        name: collectionNameInput.trim() || undefined,
      });
      // Immediately clear submitted link from component state so URL never lingers in memory
      setFolderUrlInput('');
      setCollectionNameInput('');
      setAddOpen(false);
      setCollections((prev) => [res.collection, ...prev.filter((c) => c.id !== res.collection.id)]);
      showToast({
        body: `Added "${res.collection.name}" (${res.collection.videoCount} video(s)) to Public Drive Library`,
        uniqueID: `pub-add-${res.collection.id}`,
      });
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error
          ? err.message
          : 'Could not index that Google Drive folder. Check sharing permissions and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  const handleSyncCollection = async (col: PublicLibraryCollection) => {
    setSyncingId(col.id);
    setError('');
    try {
      const res = await api.syncPublicLibraryCollection(col.id);
      setCollections((prev) => prev.map((c) => (c.id === col.id ? res.collection : c)));
      showToast({
        body: res.synced ? `Refreshed "${res.collection.name}"` : res.message || 'Collection status updated.',
        uniqueID: `pub-sync-${col.id}`,
      });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to refresh collection right now.');
    } finally {
      setSyncingId(null);
    }
  };

  const handleRenameSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!renameTarget || renameInput.trim().length < 2) return;
    setRenaming(true);
    try {
      const res = await api.renamePublicLibraryCollection(renameTarget.id, renameInput.trim());
      setCollections((prev) => prev.map((c) => (c.id === renameTarget.id ? res.collection : c)));
      showToast({ body: `Renamed collection to "${res.collection.name}"`, uniqueID: `pub-ren-${renameTarget.id}` });
      setRenameTarget(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to rename collection.');
    } finally {
      setRenaming(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await api.deletePublicLibraryCollection(deleteTarget.id);
      setCollections((prev) => prev.filter((c) => c.id !== deleteTarget.id));
      showToast({
        body: `Removed "${deleteTarget.name}" from Movbee. Your Google Drive folder is unchanged.`,
        uniqueID: `pub-del-${deleteTarget.id}`,
      });
      setDeleteTarget(null);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to remove collection.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell
      activeRoomsCount={rooms.length}
      searchValue={searchQuery}
      onSearchChange={setSearchQuery}
      onWatchTogether={() => setWatchTogetherOpen(true)}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-6">
        <PageHeader
          eyebrow="Community Shared Collections"
          title="Public Drive Library"
          description="Browse community-shared public Google Drive collections indexed cleanly in Movbee, or contribute a public Drive folder without uploading files or exposing source links."
          meta={
            <StatusBadge tone="info">
              {collections.length} {collections.length === 1 ? 'Collection' : 'Collections'}
            </StatusBadge>
          }
          actions={
            <Button
              type="button"
              variant="brand"
              size="md"
              onClick={() => {
                setSubmitError('');
                setAddOpen(true);
              }}
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Add Public Drive
            </Button>
          }
        />

        {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}

        {/* Filter & Search Bar */}
        <section
          aria-label="Filter public collections"
          className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3.5"
        >
          <div className="relative flex-1 max-w-md">
            <Search
              className="w-4 h-4 text-[var(--mb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search public collections"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search collections by title or owner..."
              className="w-full h-10 pl-9 pr-3 rounded-lg bg-[var(--mb-bg-input)] border border-[var(--mb-border-subtle)] text-sm text-[var(--mb-text-primary)] placeholder:text-[var(--mb-text-placeholder)] focus:outline-none focus:border-[var(--mb-accent-control)]"
            />
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <div
              role="group"
              aria-label="Collection scope"
              className="inline-flex rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-0.5"
            >
              <button
                type="button"
                aria-pressed={!mineOnly}
                onClick={() => setMineOnly(false)}
                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors ${
                  !mineOnly
                    ? 'bg-[var(--mb-accent-control)] text-white'
                    : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                }`}
              >
                All Collections
              </button>
              <button
                type="button"
                aria-pressed={mineOnly}
                onClick={() => setMineOnly(true)}
                className={`min-h-[34px] px-3 rounded-md text-xs font-semibold transition-colors ${
                  mineOnly
                    ? 'bg-[var(--mb-accent-control)] text-white'
                    : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                }`}
              >
                My Submissions
              </button>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => void loadCollections(searchQuery, mineOnly)}
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Refresh
            </Button>
          </div>
        </section>

        {/* Collections Grid */}
        {loading ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {Array.from({ length: 6 }).map((_, idx) => (
              <div
                key={idx}
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden p-4 space-y-3"
              >
                <SkeletonBlock className="aspect-video w-full rounded-lg" />
                <SkeletonBlock className="h-5 w-3/4 rounded" />
                <SkeletonBlock className="h-4 w-1/2 rounded" />
              </div>
            ))}
          </div>
        ) : collections.length === 0 ? (
          <EmptyState
            icon={<Globe className="w-6 h-6" aria-hidden="true" />}
            title={searchQuery ? 'No Matching Public Collections' : 'No Public Collections Yet'}
            description={
              searchQuery
                ? 'Try a different search keyword or clear your filter to browse all public collections.'
                : 'Share a public Google Drive folder to build a curated collection of videos, images, and documents for everyone.'
            }
            action={
              <Button
                type="button"
                variant="brand"
                size="sm"
                onClick={() => {
                  if (searchQuery) {
                    setSearchQuery('');
                    setMineOnly(false);
                  } else {
                    setSubmitError('');
                    setAddOpen(true);
                  }
                }}
              >
                {searchQuery ? 'Clear Search' : 'Add Public Drive'}
              </Button>
            }
          />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
            {collections.map((col) => {
              const isPublicOk = col.status === 'PUBLIC';
              return (
                <article
                  key={col.id}
                  className="group relative flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] transition-colors overflow-hidden"
                >
                  {/* Cover Preview */}
                  <div className="mb-media-stage relative aspect-video w-full overflow-hidden bg-[#0c0e13]">
                    <AuthorizedThumbnail
                      thumbnailUrl={col.coverThumbnailUrl}
                      alt={col.name}
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                      fallback={
                        <div className="h-full w-full flex flex-col items-center justify-center p-4 bg-[#10131a] text-center">
                          <div className="h-11 w-11 rounded-xl border border-white/10 bg-[#181c26] flex items-center justify-center text-[var(--mb-accent-control)]">
                            <FolderOpen className="w-5 h-5" aria-hidden="true" />
                          </div>
                          <span className="mt-2 text-xs font-medium text-[#94a3b8]">
                            {col.videoCount > 0 ? `${col.videoCount} Videos Indexed` : 'Public Collection'}
                          </span>
                        </div>
                      }
                    />
                    <div className="absolute top-2.5 left-2.5">
                      <StatusBadge tone={isPublicOk ? 'success' : 'warning'}>
                        {isPublicOk ? 'Public' : 'Unavailable'}
                      </StatusBadge>
                    </div>
                  </div>

                  {/* Card Header + Link */}
                  <div className="p-4 flex flex-col flex-1 gap-3">
                    <div className="min-w-0 space-y-1">
                      <h2 className="text-base font-semibold text-[var(--mb-text-primary)] truncate">
                        <Link
                          to={`/public-library/${col.id}`}
                          className="after:absolute after:inset-0 focus:outline-none focus-visible:underline"
                        >
                          {col.name}
                        </Link>
                      </h2>
                      <p className="text-xs text-[var(--mb-text-muted)] truncate">
                        Shared by <span className="font-medium text-[var(--mb-text-secondary)]">{col.ownerDisplayName}</span>
                      </p>
                    </div>

                    {/* Metrics */}
                    <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mb-text-muted)] tabular-nums">
                      <span className="inline-flex items-center gap-1.5">
                        <Film className="w-3.5 h-3.5 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                        {col.videoCount} {col.videoCount === 1 ? 'Video' : 'Videos'}
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                        {col.otherFilesCount} Other {col.otherFilesCount === 1 ? 'File' : 'Files'}
                      </span>
                    </div>

                    <footer className="mt-auto pt-3 border-t border-[var(--mb-border-subtle)] flex items-center justify-between gap-2">
                      <span className="text-[11px] text-[var(--mb-text-muted)] truncate">
                        {formatSyncTimestamp(col.lastSyncedAt)}
                      </span>

                      {col.isOwner ? (
                        <div className="relative z-10 flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => void handleSyncCollection(col)}
                            disabled={syncingId === col.id}
                            aria-label={`Refresh ${col.name}`}
                            className="min-w-[32px] min-h-[32px] rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:bg-[var(--mb-bg-muted)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] inline-flex items-center justify-center transition-colors disabled:opacity-50"
                          >
                            <RefreshCw
                              className={`w-3.5 h-3.5 ${syncingId === col.id ? 'animate-spin' : ''}`}
                              aria-hidden="true"
                            />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenameTarget(col);
                              setRenameInput(col.name);
                            }}
                            aria-label={`Rename ${col.name}`}
                            className="min-w-[32px] min-h-[32px] rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:bg-[var(--mb-bg-muted)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] inline-flex items-center justify-center transition-colors"
                          >
                            <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setDeleteTarget(col)}
                            aria-label={`Remove ${col.name}`}
                            className="min-w-[32px] min-h-[32px] rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:bg-rose-500/15 text-[var(--mb-text-secondary)] hover:text-rose-400 inline-flex items-center justify-center transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <span className="text-[11px] font-medium text-[var(--mb-accent-control)]">
                          Open Collection &rarr;
                        </span>
                      )}
                    </footer>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* Add Public Google Drive Dialog */}
      <Dialog
        open={addOpen}
        onClose={() => {
          if (!submitting) {
            setAddOpen(false);
            setFolderUrlInput('');
          }
        }}
        title="Add Public Google Drive Folder"
        subtitle="Index a publicly shared folder so registered Movbee users can browse and stream its videos safely without revealing your source link."
        maxWidthClass="max-w-lg"
      >
        <form onSubmit={handleCreateCollection} className="space-y-4">
          {submitError && <AlertBanner tone="error" message={submitError} />}
          <InputField
            label="Public Google Drive Folder URL"
            placeholder="https://drive.google.com/drive/folders/..."
            value={folderUrlInput}
            onChange={(e) => setFolderUrlInput(e.target.value)}
            helperText="Folder sharing must be set to 'Anyone with the link can view'. Original URLs are kept private on Movbee servers."
            leadingIcon={<HardDrive className="w-4 h-4" aria-hidden="true" />}
            disabled={submitting}
            required
          />
          <InputField
            label="Display Name (Optional)"
            placeholder="e.g. Weekend Sci-Fi Marathon"
            value={collectionNameInput}
            onChange={(e) => setCollectionNameInput(e.target.value)}
            helperText="Leave blank to use the folder's Google Drive title."
            disabled={submitting}
          />
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button
              type="button"
              variant="secondary"
              size="md"
              onClick={() => {
                setAddOpen(false);
                setFolderUrlInput('');
              }}
              disabled={submitting}
            >
              Cancel
            </Button>
            <Button type="submit" variant="brand" size="md" loading={submitting} disabled={submitting}>
              {submitting ? 'Indexing Folder...' : 'Add Public Drive'}
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Rename Collection Dialog */}
      <Dialog
        open={Boolean(renameTarget)}
        onClose={() => {
          if (!renaming) setRenameTarget(null);
        }}
        title="Rename Collection"
        subtitle="Update the public Movbee display name for this collection."
        maxWidthClass="max-w-md"
      >
        <form onSubmit={handleRenameSubmit} className="space-y-4">
          <InputField
            label="Collection Name"
            value={renameInput}
            onChange={(e) => setRenameInput(e.target.value)}
            disabled={renaming}
            required
          />
          <div className="flex items-center justify-end gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => setRenameTarget(null)} disabled={renaming}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" size="sm" loading={renaming} disabled={renaming || renameInput.trim().length < 2}>
              Save Name
            </Button>
          </div>
        </form>
      </Dialog>

      {/* Remove Collection Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
        title="Remove Collection from Movbee?"
        description={`"${deleteTarget?.name || 'This collection'}" will be removed from Movbee's Public Drive Library. Your original Google Drive folder and files will NOT be modified or deleted.`}
        confirmLabel="Remove Collection"
        destructive
        busy={deleting}
      />

      <WatchTogetherModal
        open={watchTogetherOpen}
        onClose={() => setWatchTogetherOpen(false)}
        video={activeVideo}
        rooms={rooms}
      />
    </AppShell>
  );
};
