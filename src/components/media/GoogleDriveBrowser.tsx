import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  ArrowUpDown,
  Clock,
  Film,
  Folder,
  FolderOpen,
  HardDrive,
  Link2,
  Loader2,
  Monitor,
  Play,
  RefreshCw,
  Search,
  ShieldCheck,
  Unlink,
} from 'lucide-react';
import { AlertBanner, Button, EmptyState, InputField, StatusBadge } from '../ui';
import { api } from '../../services/api';
import {
  formatDriveDuration,
  formatDriveFileSize,
  formatDriveUserError,
  parseGoogleDriveLinkInput,
  type DriveFolderEntry,
  type DriveOAuthStatus,
  type DriveVideoItem,
} from '../../utils/googleDriveHelpers';
import { connectGoogleDriveWithAccountChooser } from '../../utils/googleDriveConnect';

interface BreadcrumbEntry {
  folderId: string;
  name: string;
  resourceKey?: string | null;
}

interface GoogleDriveBrowserProps {
  onSelectVideo: (video: DriveVideoItem, options: { preferPublic: boolean }) => Promise<void> | void;
  selectingFileId?: string | null;
  redirectAfterConnect?: string;
}

export const GoogleDriveBrowser: React.FC<GoogleDriveBrowserProps> = ({
  onSelectVideo,
  selectingFileId = null,
  redirectAfterConnect,
}) => {
  const [driveStatus, setDriveStatus] = useState<DriveOAuthStatus | null>(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connectingOAuth, setConnectingOAuth] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);

  const [folderUrlInput, setFolderUrlInput] = useState('');
  const [preferPublicMode, setPreferPublicMode] = useState(false);

  const [breadcrumbs, setBreadcrumbs] = useState<BreadcrumbEntry[]>([]);
  const [folders, setFolders] = useState<DriveFolderEntry[]>([]);
  const [videos, setVideos] = useState<DriveVideoItem[]>([]);
  const [skippedUnsupportedCount, setSkippedUnsupportedCount] = useState(0);
  const [nextPageToken, setNextPageToken] = useState<string | null>(null);
  const [connectionModeUsed, setConnectionModeUsed] = useState<'oauth' | 'public_api' | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [sortBy, setSortBy] = useState<'name' | 'size' | 'modifiedTime'>('name');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const [loadingFiles, setLoadingFiles] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const currentFolder = breadcrumbs[breadcrumbs.length - 1] || null;

  const refreshStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const status = await api.getGoogleDriveStatus();
      setDriveStatus(status);
    } catch {
      // Keep UI usable even if status probe fails transiently
    } finally {
      setLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const loadFolderById = useCallback(
    async (
      folderId: string,
      opts?: {
        resourceKey?: string | null;
        search?: string;
        sortByVal?: 'name' | 'size' | 'modifiedTime';
        sortDirVal?: 'asc' | 'desc';
        pageToken?: string;
        append?: boolean;
        pushCrumb?: boolean;
        replaceRootCrumb?: BreadcrumbEntry;
        preferPublic?: boolean;
      }
    ) => {
      const append = Boolean(opts?.append);
      if (append) setLoadingMore(true);
      else setLoadingFiles(true);
      setErrorMsg(null);

      try {
        const usePublic = opts?.preferPublic ?? preferPublicMode;
        const res = await api.listGoogleDriveFolderFiles(folderId, {
          search: opts?.search !== undefined ? opts.search : searchTerm,
          sortBy: opts?.sortByVal || sortBy,
          sortDir: opts?.sortDirVal || sortDir,
          pageToken: opts?.pageToken,
          resourceKey: opts?.resourceKey,
          preferPublic: usePublic,
        });
        setFolders(res.folders || []);
        setVideos((prev) => (append ? [...prev, ...(res.videos || [])] : res.videos || []));
        setSkippedUnsupportedCount(res.skippedUnsupportedCount || 0);
        setNextPageToken(res.nextPageToken || null);
        setConnectionModeUsed(res.connectionMode);

        if (opts?.replaceRootCrumb) {
          setBreadcrumbs([
            {
              folderId: res.folderId,
              name: res.folderName || opts.replaceRootCrumb.name,
              resourceKey: opts.resourceKey,
            },
          ]);
        } else if (opts?.pushCrumb) {
          setBreadcrumbs((prev) => [
            ...prev,
            {
              folderId: res.folderId,
              name: res.folderName || 'Subfolder',
              resourceKey: opts.resourceKey,
            },
          ]);
        }
      } catch (err: any) {
        setErrorMsg(formatDriveUserError(err?.message));
      } finally {
        setLoadingFiles(false);
        setLoadingMore(false);
      }
    },
    [preferPublicMode, searchTerm, sortBy, sortDir]
  );

  const handleResolveFolderUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const checked = parseGoogleDriveLinkInput(folderUrlInput);
    if (!checked.valid || !checked.id) {
      setErrorMsg(checked.error || 'Invalid Google Drive video or folder URL.');
      return;
    }

    setLoadingFiles(true);
    setErrorMsg(null);
    setSearchTerm('');
    try {
      if (checked.kind === 'file') {
        const fileItem = await api.getGoogleDriveFileMetadata(checked.id, {
          refresh: true,
          preferPublic: preferPublicMode,
        });
        setBreadcrumbs([
          {
            folderId: `file:${checked.id}`,
            name: fileItem.fileName || 'Google Drive Video',
            resourceKey: checked.resourceKey || null,
          },
        ]);
        setFolders([]);
        setVideos([fileItem]);
        setSkippedUnsupportedCount(0);
        setNextPageToken(null);
        setConnectionModeUsed(driveStatus?.connected ? 'oauth' : 'public_api');
      } else {
        const res = await api.resolveGoogleDriveFolder(folderUrlInput.trim(), preferPublicMode);
        setBreadcrumbs([
          {
            folderId: res.folderId,
            name: res.folderName || 'Shared Folder',
            resourceKey: res.resourceKey,
          },
        ]);
        setFolders(res.folders || []);
        setVideos(res.videos || []);
        setSkippedUnsupportedCount(res.skippedUnsupportedCount || 0);
        setNextPageToken(res.nextPageToken || null);
        setConnectionModeUsed(res.connectionMode);
      }
    } catch (err: any) {
      setErrorMsg(formatDriveUserError(err?.message));
    } finally {
      setLoadingFiles(false);
    }
  };

  const handleConnectDrive = async () => {
    setConnectingOAuth(true);
    setErrorMsg(null);
    try {
      const target =
        redirectAfterConnect ||
        (typeof window !== 'undefined' ? window.location.pathname : '/profile');
      const result = await connectGoogleDriveWithAccountChooser({
        driveStatus,
        redirectPath: target,
        onSuccess: async () => {
          await refreshStatus();
          setPreferPublicMode(false);
          setErrorMsg(null);
          const trimmed = folderUrlInput.trim();
          if (trimmed) {
            const checked = parseGoogleDriveLinkInput(trimmed);
            if (checked.valid && checked.id) {
              if (checked.kind === 'file') {
                const fileItem = await api.getGoogleDriveFileMetadata(checked.id, {
                  refresh: true,
                  preferPublic: false,
                });
                setBreadcrumbs([
                  {
                    folderId: `file:${checked.id}`,
                    name: fileItem.fileName || 'Google Drive Video',
                    resourceKey: checked.resourceKey || null,
                  },
                ]);
                setFolders([]);
                setVideos([fileItem]);
                setSkippedUnsupportedCount(0);
                setNextPageToken(null);
                setConnectionModeUsed('oauth');
              } else {
                const res = await api.resolveGoogleDriveFolder(trimmed, false);
                setBreadcrumbs([
                  {
                    folderId: res.folderId,
                    name: res.folderName || 'Shared Folder',
                    resourceKey: res.resourceKey,
                  },
                ]);
                setFolders(res.folders || []);
                setVideos(res.videos || []);
                setSkippedUnsupportedCount(res.skippedUnsupportedCount || 0);
                setNextPageToken(res.nextPageToken || null);
                setConnectionModeUsed(res.connectionMode);
              }
              return;
            }
          }
          await loadFolderById('root', {
            preferPublic: false,
            search: '',
            replaceRootCrumb: { folderId: 'root', name: 'My Drive' },
          });
        },
      });
      if (!result.startedRedirect) {
        setConnectingOAuth(false);
      }
    } catch (err: any) {
      setErrorMsg(formatDriveUserError(err?.message));
      setConnectingOAuth(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setDisconnecting(true);
    setErrorMsg(null);
    try {
      await api.disconnectGoogleDrive();
      await refreshStatus();
      if (connectionModeUsed === 'oauth') {
        setBreadcrumbs([]);
        setFolders([]);
        setVideos([]);
      }
    } catch (err: any) {
      setErrorMsg(formatDriveUserError(err?.message));
    } finally {
      setDisconnecting(false);
    }
  };

  const handleBrowseMyDriveRoot = () => {
    setPreferPublicMode(false);
    setSearchTerm('');
    loadFolderById('root', {
      preferPublic: false,
      search: '',
      replaceRootCrumb: { folderId: 'root', name: 'My Drive' },
    });
  };

  const handleApplySearchAndSort = (
    nextSearch = searchTerm,
    nextSortBy = sortBy,
    nextSortDir = sortDir
  ) => {
    if (!currentFolder) return;
    if (currentFolder.folderId.startsWith('file:')) {
      const fid = currentFolder.folderId.slice(5);
      setLoadingFiles(true);
      api
        .getGoogleDriveFileMetadata(fid, { refresh: true, preferPublic: preferPublicMode })
        .then((fileItem) => {
          setVideos([fileItem]);
          setErrorMsg(null);
        })
        .catch((err: any) => setErrorMsg(formatDriveUserError(err?.message)))
        .finally(() => setLoadingFiles(false));
      return;
    }
    loadFolderById(currentFolder.folderId, {
      resourceKey: currentFolder.resourceKey,
      search: nextSearch,
      sortByVal: nextSortBy,
      sortDirVal: nextSortDir,
    });
  };

  const handleBreadcrumbClick = (index: number) => {
    const target = breadcrumbs[index];
    if (!target) return;
    setBreadcrumbs((prev) => prev.slice(0, index + 1));
    loadFolderById(target.folderId, { resourceKey: target.resourceKey });
  };

  return (
    <div className="space-y-4">
      {/* Method A: OAuth Connection Status Bar */}
      <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-blue-500/15 border border-blue-500/30 flex items-center justify-center text-blue-400 shrink-0">
            <HardDrive className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h4 className="text-sm font-bold text-[var(--mb-text-primary)]">Google Drive Account</h4>
              {loadingStatus ? (
                <StatusBadge tone="neutral">Checking...</StatusBadge>
              ) : driveStatus?.connected ? (
                <StatusBadge tone="success" dot>
                  Connected
                </StatusBadge>
              ) : (
                <StatusBadge tone="neutral">Not Connected</StatusBadge>
              )}
              {!loadingStatus && driveStatus && (
                driveStatus.configured?.publicApi ? (
                  <StatusBadge tone="info" dot>
                    Public Share Links Ready
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="info" dot>
                    Public Share Links Active
                  </StatusBadge>
                )
              )}
            </div>
            {driveStatus?.connected && driveStatus.connection?.googleAccountEmail ? (
              <p className="text-xs text-[var(--mb-text-muted)] mt-0.5 truncate">
                Linked as{' '}
                <span className="text-[var(--mb-text-primary)] font-medium">
                  {driveStatus.connection.googleAccountEmail}
                </span>{' '}
                (read-only access)
              </p>
            ) : (
              <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                {driveStatus?.configured?.publicApi
                  ? 'Public shared links are enabled via Google Drive API v3 below, or connect your Google account for private folders.'
                  : 'Paste any public ("Anyone with the link") Google Drive video or folder link below, or connect your Google account for private Drive.'}
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {driveStatus?.connected ? (
            <>
              <Button
                type="button"
                variant="primary"
                size="sm"
                onClick={handleBrowseMyDriveRoot}
                disabled={loadingFiles || disconnecting}
              >
                <FolderOpen className="w-3.5 h-3.5" aria-hidden="true" />
                Browse My Drive
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={disconnecting}
                disabled={disconnecting}
                onClick={handleDisconnectDrive}
              >
                <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                Disconnect
              </Button>
            </>
          ) : (
            <Button
              type="button"
              variant="primary"
              size="sm"
              loading={connectingOAuth}
              disabled={connectingOAuth}
              onClick={handleConnectDrive}
            >
              <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
              {connectingOAuth ? 'Connecting...' : 'Connect Google Drive'}
            </Button>
          )}
        </div>
      </div>

      {/* Method B: Google Drive Video or Folder URL Form */}
      <form
        onSubmit={handleResolveFolderUrl}
        className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4 space-y-3"
      >
        <div className="flex flex-col sm:flex-row gap-2.5 sm:items-end">
          <div className="flex-1">
            <InputField
              label="Paste Google Drive Video or Folder Link"
              type="text"
              value={folderUrlInput}
              onChange={(e) => setFolderUrlInput(e.target.value)}
              placeholder="https://drive.google.com/file/d/... or .../drive/folders/..."
              leadingIcon={<Link2 className="w-4 h-4" aria-hidden="true" />}
              disabled={loadingFiles}
            />
          </div>
          <Button
            type="submit"
            variant="secondary"
            loading={loadingFiles && !currentFolder}
            disabled={loadingFiles || !folderUrlInput.trim()}
            className="sm:mb-[1px]"
          >
            Load Drive Link
          </Button>
        </div>
        {driveStatus?.connected && (
          <label className="inline-flex items-center gap-2 text-xs text-[var(--mb-text-muted)] cursor-pointer">
            <input
              type="checkbox"
              checked={preferPublicMode}
              onChange={(e) => setPreferPublicMode(e.target.checked)}
              className="rounded border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] accent-[var(--mb-accent-primary)]"
            />
            <span>Browse anonymously via public folder mode (verifies public link permissions)</span>
          </label>
        )}
      </form>

      {errorMsg && (
        <div className="space-y-2.5">
          <AlertBanner tone="error" message={errorMsg} onDismiss={() => setErrorMsg(null)} />
          {!driveStatus?.connected && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-violet-500/30 bg-violet-500/10 px-4 py-2.5">
              <p className="text-xs text-[var(--mb-text-primary)]">
                Select which Google account to use in Google&apos;s sign-in popup to load private or shared Drive links automatically.
              </p>
              <Button
                type="button"
                variant="primary"
                size="sm"
                loading={connectingOAuth}
                disabled={connectingOAuth}
                onClick={handleConnectDrive}
              >
                <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                {connectingOAuth ? 'Connecting...' : 'Connect Google Account'}
              </Button>
            </div>
          )}
        </div>
      )}

      {/* Folder Navigation, Filters, Search & Results */}
      {currentFolder && (
        <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4 space-y-4">
          {/* Header & Breadcrumbs */}
          <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[var(--mb-border-subtle)]">
            <div className="min-w-0 space-y-1">
              <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--mb-text-muted)]">
                {breadcrumbs.length > 1 && (
                  <button
                    type="button"
                    onClick={() => handleBreadcrumbClick(breadcrumbs.length - 2)}
                    className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] text-[var(--mb-text-primary)] hover:border-[var(--mb-border-strong)]"
                  >
                    <ArrowLeft className="w-3 h-3" aria-hidden="true" />
                    Up
                  </button>
                )}
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={`${crumb.folderId}-${idx}`}>
                    {idx > 0 && <span>/</span>}
                    <button
                      type="button"
                      onClick={() => handleBreadcrumbClick(idx)}
                      className={`px-2 py-0.5 rounded-md truncate max-w-[180px] ${
                        idx === breadcrumbs.length - 1
                          ? 'bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] font-semibold'
                          : 'hover:text-[var(--mb-text-primary)]'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </React.Fragment>
                ))}
              </div>
              <p className="text-[11px] text-[var(--mb-text-muted)] font-mono truncate">
                Folder ID: {currentFolder.folderId} · {videos.length} video
                {videos.length === 1 ? '' : 's'}
                {skippedUnsupportedCount > 0
                  ? ` (${skippedUnsupportedCount} non-video skipped)`
                  : ''}
              </p>
            </div>

            <Button
              type="button"
              variant="ghost"
              size="sm"
              disabled={loadingFiles}
              onClick={() => handleApplySearchAndSort()}
              aria-label="Refresh Drive folder"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${loadingFiles ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              Refresh
            </Button>
          </div>

          {/* Search & Sort Bar */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px] relative">
              <Search
                className="w-3.5 h-3.5 text-[var(--mb-text-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                type="search"
                aria-label="Search Drive videos"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleApplySearchAndSort(e.currentTarget.value);
                  }
                }}
                placeholder="Search videos in folder..."
                className="w-full min-h-[38px] pl-9 pr-3 py-1.5 rounded-lg bg-[var(--mb-bg-input)] border border-[var(--mb-border-default)] text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:outline-none focus:border-[var(--mb-focus-ring)]"
              />
            </div>

            <select
              aria-label="Sort videos by"
              value={sortBy}
              onChange={(e) => {
                const next = e.target.value as 'name' | 'size' | 'modifiedTime';
                setSortBy(next);
                handleApplySearchAndSort(searchTerm, next, sortDir);
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg bg-[var(--mb-bg-input)] border border-[var(--mb-border-default)] text-xs text-[var(--mb-text-primary)]"
            >
              <option value="name">Sort: Name</option>
              <option value="size">Sort: File Size</option>
              <option value="modifiedTime">Sort: Modified Date</option>
            </select>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => {
                const nextDir = sortDir === 'asc' ? 'desc' : 'asc';
                setSortDir(nextDir);
                handleApplySearchAndSort(searchTerm, sortBy, nextDir);
              }}
            >
              <ArrowUpDown className="w-3.5 h-3.5" aria-hidden="true" />
              {sortDir.toUpperCase()}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => handleApplySearchAndSort()}
              disabled={loadingFiles}
            >
              Search
            </Button>
          </div>

          {/* Subfolders Strip */}
          {folders.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                Subfolders ({folders.length})
              </p>
              <div className="flex flex-wrap gap-2">
                {folders.map((sub) => (
                  <button
                    key={sub.folderId}
                    type="button"
                    onClick={() =>
                      loadFolderById(sub.folderId, {
                        pushCrumb: true,
                        resourceKey: currentFolder.resourceKey,
                      })
                    }
                    className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] text-xs text-[var(--mb-text-primary)] transition-colors"
                  >
                    <Folder className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                    <span className="truncate max-w-[180px]">{sub.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Video Files Grid/List */}
          {loadingFiles ? (
            <div className="py-10 flex flex-col items-center justify-center gap-2 text-xs text-[var(--mb-text-muted)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--mb-accent-primary)]" aria-hidden="true" />
              <span>Loading videos from Google Drive API...</span>
            </div>
          ) : videos.length === 0 ? (
            <EmptyState
              icon={<Film className="w-5 h-5" aria-hidden="true" />}
              title="No supported videos found"
              description={
                folders.length > 0
                  ? 'Open one of the subfolders above, or verify this folder contains supported video files (MP4, WebM, MOV, MKV, HLS, DASH).'
                  : 'This Google Drive folder does not contain accessible video files matching your filter.'
              }
            />
          ) : (
            <div className="space-y-2.5 max-h-[38vh] overflow-y-auto pr-1">
              {videos.map((vid) => {
                const isSelecting = selectingFileId === vid.fileId;
                return (
                  <div
                    key={vid.fileId}
                    className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:border-[var(--mb-border-strong)] transition-colors"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="mb-media-stage w-20 h-12 rounded-lg bg-[#090B10] border border-[var(--mb-border-subtle)] overflow-hidden shrink-0 flex items-center justify-center">
                        {vid.thumbnail ? (
                          <img
                            src={vid.thumbnail}
                            alt={vid.fileName}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Film className="w-5 h-5 text-[#71717A]" aria-hidden="true" />
                        )}
                      </div>
                      <div className="min-w-0 space-y-1">
                        <p className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">{vid.fileName}</p>
                        <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-[var(--mb-text-muted)] tabular-nums">
                          <span>{formatDriveFileSize(vid.fileSize)}</span>
                          <span>·</span>
                          <span>{vid.mimeType}</span>
                          {vid.durationSeconds ? (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1">
                                <Clock className="w-3 h-3" aria-hidden="true" />
                                {formatDriveDuration(vid.durationSeconds)}
                              </span>
                            </>
                          ) : null}
                          {vid.resolution && (
                            <>
                              <span>·</span>
                              <span className="inline-flex items-center gap-1 text-[var(--mb-accent-control)]">
                                <Monitor className="w-3 h-3" aria-hidden="true" />
                                {vid.resolution}
                              </span>
                            </>
                          )}
                          {vid.modifiedTime && (
                            <>
                              <span>·</span>
                              <span>{new Date(vid.modifiedTime).toLocaleDateString()}</span>
                            </>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <StatusBadge
                            tone={
                              vid.isAdaptiveManifest
                                ? 'brand'
                                : vid.playableInHtml5
                                  ? 'success'
                                  : 'warning'
                            }
                          >
                            {vid.isAdaptiveManifest
                              ? `Adaptive ${(vid.adaptiveManifestType || '').toUpperCase()}`
                              : vid.playableInHtml5
                                ? 'Direct Stream Ready'
                                : 'Preview Fallback Likely'}
                          </StatusBadge>
                          {vid.canDownload === false && (
                            <StatusBadge tone="danger">Download Disabled by Owner</StatusBadge>
                          )}
                        </div>
                      </div>
                    </div>

                    <Button
                      type="button"
                      variant="primary"
                      size="sm"
                      loading={isSelecting}
                      disabled={Boolean(selectingFileId) || vid.canDownload === false}
                      onClick={() => onSelectVideo(vid, { preferPublic: preferPublicMode })}
                      className="shrink-0"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
                      {isSelecting ? 'Preparing...' : 'Select & Play'}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}

          {nextPageToken && (
            <div className="flex justify-center pt-1">
              <Button
                type="button"
                variant="secondary"
                size="sm"
                loading={loadingMore}
                disabled={loadingMore}
                onClick={() =>
                  loadFolderById(currentFolder.folderId, {
                    resourceKey: currentFolder.resourceKey,
                    pageToken: nextPageToken,
                    append: true,
                  })
                }
              >
                Load More Videos
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
