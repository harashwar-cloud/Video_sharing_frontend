import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Cloud,
  Film,
  HardDrive,
  Play,
  Search,
  Trash2,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import {
  formatMediaDate,
  formatMediaDuration,
  formatMediaSize,
  getVideoSourceMeta,
  WatchTogetherModal,
} from '../components/media';
import {
  AlertBanner,
  Button,
  ConfirmDialog,
  EmptyState,
  InputField,
  PageHeader,
} from '../components/ui';
import { api, getToken, setAuthData, type RoomSummary } from '../services/api';
import { formatDriveUserError } from '../utils/googleDriveHelpers';
import { useMediaPlayback, type MediaVideoItem } from '../context/MediaPlaybackContext';
import type { UserProfileResponse } from '../utils/authValidation.ts';
import { isPlayableMediaItem } from '../utils/mediaStreamHelpers.ts';

const ALLOWED_EXTENSIONS = new Set(['mp4', 'webm', 'ogg', 'mov', 'm4v', 'mkv']);
const MAX_UPLOAD_BYTES = 500 * 1024 * 1024;

function validateSelectedVideoFile(file: File): string | null {
  const name = (file.name || '').trim();
  const ext = name.includes('.') ? name.split('.').pop()?.toLowerCase() || '' : '';
  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return `Unsupported file extension (.${ext || 'unknown'}). Allowed: MP4, WebM, OGG, MOV, M4V, MKV.`;
  }
  if (file.size <= 0) {
    return 'Selected file is empty.';
  }
  if (file.size > MAX_UPLOAD_BYTES) {
    return 'File exceeds the 500 MB upload limit.';
  }
  return null;
}

export const ImportSourcePage: React.FC = () => {
  const showToast = useToast();
  const { playVideo } = useMediaPlayback();
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [loading, setLoading] = useState(true);

  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);

  const [driveUrl, setDriveUrl] = useState('');
  const [importingDrive, setImportingDrive] = useState(false);
  const [historySearch, setHistorySearch] = useState('');

  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [videoToDelete, setVideoToDelete] = useState<MediaVideoItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [watchTogetherVideo, setWatchTogetherVideo] = useState<MediaVideoItem | null>(null);
  const [watchTogetherOpen, setWatchTogetherOpen] = useState(false);

  const reload = useCallback(async () => {
    const [videoList, roomList] = await Promise.all([api.getVideos(), api.getRooms()]);
    setVideos(Array.isArray(videoList) ? videoList : []);
    setRooms(Array.isArray(roomList) ? roomList.filter((room) => room.active) : []);
  }, []);

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([api.getCurrentUser(), api.getVideos(), api.getRooms()])
      .then(([me, videoList, roomList]) => {
        if (cancelled) return;
        setUserProfile(me);
        setAuthData(token, me.username, me.role, me.isTeamMember);
        setVideos(Array.isArray(videoList) ? videoList : []);
        setRooms(Array.isArray(roomList) ? roomList.filter((room) => room.active) : []);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Unable to load import sources.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleChooseFile = (file: File | null) => {
    setError('');
    if (!file) {
      setUploadFile(null);
      return;
    }
    const validationErr = validateSelectedVideoFile(file);
    if (validationErr) {
      setError(validationErr);
      setUploadFile(null);
      return;
    }
    setUploadFile(file);
    if (!uploadTitle.trim()) {
      const strippedTitle = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
      setUploadTitle(strippedTitle);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (uploading) return;
    const dropped = e.dataTransfer?.files?.[0] || null;
    handleChooseFile(dropped);
  };

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uploadFile || !uploadTitle.trim()) {
      setError('Enter a video title and choose a supported video file.');
      return;
    }
    const fileErr = validateSelectedVideoFile(uploadFile);
    if (fileErr) {
      setError(fileErr);
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setError('');
    setSuccess('');

    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('title', uploadTitle.trim());
      form.append('description', uploadDescription.trim());
      await api.uploadVideoWithProgress(form, (pct) => setUploadProgress(pct));
      const addedTitle = uploadTitle.trim();
      setUploadTitle('');
      setUploadDescription('');
      setUploadFile(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
      setSuccess(`Uploaded "${addedTitle}" to your private library.`);
      showToast({ body: `Uploaded "${addedTitle}"`, uniqueID: 'import-upload' });
      await reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not upload that video.');
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  const handleDriveImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!driveUrl.trim()) return;
    setImportingDrive(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.loadDriveFolder(driveUrl.trim());
      const skipped = Number(result?.skippedUnsupported || 0);
      setDriveUrl('');
      setSuccess(
        `Imported ${result.added} video(s) from Google Drive (${result.total} total${
          skipped > 0 ? `, ${skipped} non-video file(s) skipped` : ''
        }).`
      );
      showToast({ body: `Imported ${result.added} video(s)`, uniqueID: 'import-drive' });
      await reload();
    } catch (err: unknown) {
      setError(formatDriveUserError(err, 'Could not import that Google Drive link. Check sharing permissions.'));
    } finally {
      setImportingDrive(false);
    }
  };

  const confirmDelete = async () => {
    if (!videoToDelete) return;
    setDeleting(true);
    setError('');
    try {
      await api.deleteVideo(videoToDelete.id);
      setSuccess(`Removed "${videoToDelete.title}".`);
      setVideoToDelete(null);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete that video.');
    } finally {
      setDeleting(false);
    }
  };

  const filteredHistory = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    const list = [...videos].sort((a, b) => {
      const da = a.uploadDate ? new Date(a.uploadDate).getTime() : 0;
      const db = b.uploadDate ? new Date(b.uploadDate).getTime() : 0;
      return db - da;
    });
    if (!q) return list;
    return list.filter((v) => v.title.toLowerCase().includes(q));
  }, [videos, historySearch]);

  return (
    <AppShell activeRoomsCount={rooms.length} userProfile={userProfile}>
      <div className="space-y-8">
        <PageHeader
          eyebrow="Library Ingestion"
          title="Import Source"
          description="Upload video files from your device or import videos from Google Drive. Imported items stay private to your account until launched inside a room."
        />

        {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}
        {success && <AlertBanner tone="success" message={success} onDismiss={() => setSuccess('')} />}

        {/* Two Ingestion Forms */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Upload Video Dropzone Card */}
          <form
            onSubmit={handleUpload}
            className="lg:col-span-7 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                <UploadCloud className="h-4 w-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
                Upload Video File
              </h2>
              <span className="text-xs font-mono text-[var(--mb-text-muted)]">Max 500 MB</span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <InputField
                label="Video title"
                value={uploadTitle}
                onChange={(e) => setUploadTitle(e.target.value)}
                placeholder="Episode or film title"
                required
                disabled={uploading}
              />

              <InputField
                label="Description (optional)"
                value={uploadDescription}
                onChange={(e) => setUploadDescription(e.target.value)}
                placeholder="Short note for participants"
                disabled={uploading}
              />
            </div>

            <div>
              <span className="block text-xs font-medium text-[var(--mb-text-secondary)] mb-1.5">
                Video file (MP4, WebM, OGG, MOV, M4V, MKV)
              </span>
              <div
                onDragEnter={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploading) setDragActive(true);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (!uploading) setDragActive(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setDragActive(false);
                }}
                onDrop={handleDrop}
                className={`relative rounded-xl border border-dashed p-6 text-center transition-colors ${
                  dragActive
                    ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-brand-soft)]'
                    : 'border-[var(--mb-border-default)] bg-[var(--mb-bg-muted)] hover:border-[var(--mb-border-strong)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  id="import-video-file"
                  type="file"
                  accept=".mp4,.webm,.ogg,.mov,.m4v,.mkv,video/mp4,video/webm,video/ogg,video/quicktime,video/x-matroska"
                  onChange={(e) => handleChooseFile(e.target.files?.[0] || null)}
                  className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
                  disabled={uploading}
                />
                <div className="pointer-events-none space-y-1.5">
                  <UploadCloud
                    className={`h-6 w-6 mx-auto ${
                      dragActive ? 'text-[var(--mb-accent-primary)]' : 'text-[var(--mb-text-muted)]'
                    }`}
                    strokeWidth={1.75}
                    aria-hidden="true"
                  />
                  <p className="text-sm font-medium text-[var(--mb-text-primary)] truncate px-2">
                    {uploadFile ? uploadFile.name : 'Drag & drop a video file here, or click to browse'}
                  </p>
                  <p className="text-xs text-[var(--mb-text-muted)] tabular-nums">
                    {uploadFile
                      ? `${formatMediaSize(uploadFile.size)} selected`
                      : 'MP4, WebM, MOV, M4V, MKV or OGG up to 500 MB'}
                  </p>
                </div>

                {uploadFile && !uploading && (
                  <button
                    type="button"
                    aria-label="Clear selected file"
                    onClick={(e) => {
                      e.stopPropagation();
                      handleChooseFile(null);
                      if (fileInputRef.current) fileInputRef.current.value = '';
                    }}
                    className="relative z-10 mt-3 inline-flex items-center gap-1 rounded-md border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]"
                  >
                    <X className="w-3 h-3" aria-hidden="true" />
                    Remove file
                  </button>
                )}
              </div>
            </div>

            {uploading && (
              <div className="space-y-1.5" role="status" aria-live="polite">
                <div className="flex items-center justify-between text-xs text-[var(--mb-text-secondary)]">
                  <span>Uploading file...</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="h-2 w-full rounded-full bg-[var(--mb-bg-muted)] overflow-hidden">
                  <div
                    className="h-full bg-[var(--mb-accent-primary)] transition-[width] duration-150"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}

            <Button
              type="submit"
              variant="brand"
              fullWidth
              loading={uploading}
              disabled={uploading || !uploadFile || !uploadTitle.trim()}
            >
              {uploading ? `Uploading (${uploadProgress}%)...` : 'Upload Video'}
            </Button>
          </form>

          {/* Google Drive Folder / File Import Card */}
          <form
            onSubmit={handleDriveImport}
            className="lg:col-span-5 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4"
          >
            <h2 className="text-base font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
              <HardDrive className="h-4 w-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
              Import Google Drive Source
            </h2>

            <p className="text-xs sm:text-sm text-[var(--mb-text-muted)] leading-relaxed">
              Paste a shared Google Drive folder or video link to index compatible videos into your workspace.
              Non-video documents are filtered automatically. For private Drive folders,{' '}
              <Link to="/profile" className="text-[var(--mb-accent-control)] hover:underline">
                connect Google Drive in Settings
              </Link>.
            </p>

            <InputField
              label="Google Drive URL"
              type="url"
              value={driveUrl}
              onChange={(e) => setDriveUrl(e.target.value)}
              placeholder="https://drive.google.com/drive/folders/..."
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
              {importingDrive ? 'Importing from Drive...' : 'Import Drive Videos'}
            </Button>
          </form>
        </section>

        {/* Import History Table */}
        <section aria-labelledby="import-history-heading" className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h2 id="import-history-heading" className="text-base font-semibold text-[var(--mb-text-primary)]">
                Import History ({videos.length})
              </h2>
              <p className="text-xs text-[var(--mb-text-muted)]">
                Manage videos owned by your account or accessible via your rooms
              </p>
            </div>
            <div className="relative w-full sm:w-64">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-[var(--mb-text-placeholder)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={historySearch}
                onChange={(e) => setHistorySearch(e.target.value)}
                placeholder="Search import history"
                aria-label="Search import history"
                className="w-full h-9 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-8 pr-3 text-xs text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] focus:border-[var(--mb-accent-control)] focus:outline-none"
              />
            </div>
          </div>

          {loading ? (
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 text-xs text-[var(--mb-text-muted)]">
              Loading import history...
            </div>
          ) : filteredHistory.length === 0 ? (
            <EmptyState
              icon={<Film className="w-5 h-5" aria-hidden="true" />}
              title={historySearch.trim() ? 'No matching imports found' : 'No imported media yet'}
              description="Upload a video file or import a Google Drive folder above to populate your history."
            />
          ) : (
            <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-x-auto">
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-[var(--mb-border-subtle)] text-xs font-medium text-[var(--mb-text-muted)]">
                    <th className="py-3 px-4">Title</th>
                    <th className="py-3 px-4">Source</th>
                    <th className="py-3 px-4">Status</th>
                    <th className="py-3 px-4">Duration</th>
                    <th className="py-3 px-4">Size</th>
                    <th className="py-3 px-4">Added</th>
                    <th className="py-3 px-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--mb-border-subtle)]">
                  {filteredHistory.map((vid) => {
                    const playable = isPlayableMediaItem(vid);
                    const meta = getVideoSourceMeta(vid.source);
                    const isLocal = (vid.source || '').toLowerCase() === 'local';
                    const Icon =
                      (vid.source || '').toLowerCase() === 'drive'
                        ? Cloud
                        : isLocal
                        ? HardDrive
                        : Film;
                    return (
                      <tr key={String(vid.id)} className="hover:bg-[var(--mb-bg-elevated)]/40">
                        <td className="py-3 px-4 font-medium text-[var(--mb-text-primary)] max-w-[240px] truncate">
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <Icon className="w-3.5 h-3.5 text-[var(--mb-text-muted)] shrink-0" aria-hidden="true" />
                            <span className="truncate">{vid.title}</span>
                          </span>
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--mb-text-muted)]">{meta.label}</td>
                        <td className="py-3 px-4 text-xs">
                          {playable ? (
                            <span className="inline-flex items-center gap-1 text-[var(--mb-status-success)] font-medium">
                              <CheckCircle2 className="w-3.5 h-3.5" aria-hidden="true" />
                              Ready
                            </span>
                          ) : (
                            <span className="text-[var(--mb-status-warning)] font-medium">Unsupported</span>
                          )}
                        </td>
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
                            {playable && !isLocal && (
                              <Button variant="secondary" size="sm" onClick={() => playVideo(vid)}>
                                <Play className="w-3 h-3 fill-current" aria-hidden="true" />
                                Play
                              </Button>
                            )}
                            {playable && (
                              <Button
                                variant="ghost"
                                size="sm"
                                onClick={() => {
                                  setWatchTogetherVideo(vid);
                                  setWatchTogetherOpen(true);
                                }}
                              >
                                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                                Room
                              </Button>
                            )}
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete ${vid.title}`}
                              onClick={() => setVideoToDelete(vid)}
                            >
                              <Trash2 className="w-3.5 h-3.5 text-[var(--mb-status-error)]" aria-hidden="true" />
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

      <ConfirmDialog
        open={Boolean(videoToDelete)}
        onCancel={() => {
          if (!deleting) setVideoToDelete(null);
        }}
        onConfirm={confirmDelete}
        title="Delete imported video?"
        description={`Remove "${videoToDelete?.title || ''}" permanently from your Movbee library?`}
        confirmLabel="Delete Video"
        busy={deleting}
      />

      <WatchTogetherModal
        open={watchTogetherOpen}
        onClose={() => setWatchTogetherOpen(false)}
        video={watchTogetherVideo}
        isAdmin={true}
        rooms={rooms}
      />
    </AppShell>
  );
};
