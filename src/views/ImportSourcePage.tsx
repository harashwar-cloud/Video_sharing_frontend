import React, { useEffect, useState } from 'react';
import { HardDrive, UploadCloud } from 'lucide-react';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { VideoCard, SectionHeader, formatMediaSize } from '../components/media';
import { AlertBanner, Button, ConfirmDialog, EmptyState, InputField } from '../components/ui';
import { api, getToken, setAuthData, type RoomSummary } from '../services/api';
import { formatDriveUserError } from '../utils/googleDriveHelpers';
import type { MediaVideoItem } from '../context/MediaPlaybackContext';
import type { UserProfileResponse } from '../utils/authValidation.ts';

export const ImportSourcePage: React.FC = () => {
  const showToast = useToast();
  const [userProfile, setUserProfile] = useState<UserProfileResponse | null>(null);
  const [rooms, setRooms] = useState<RoomSummary[]>([]);
  const [videos, setVideos] = useState<MediaVideoItem[]>([]);
  const [uploadTitle, setUploadTitle] = useState('');
  const [uploadDescription, setUploadDescription] = useState('');
  const [uploadFile, setUploadFile] = useState<File | null>(null);
  const [driveUrl, setDriveUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [videoToDelete, setVideoToDelete] = useState<MediaVideoItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const reload = async () => {
    const [videoList, roomList] = await Promise.all([api.getVideos(), api.getRooms()]);
    setVideos(Array.isArray(videoList) ? videoList : []);
    setRooms(Array.isArray(roomList) ? roomList.filter((room) => room.active) : []);
  };

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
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
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const handleUpload = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!uploadFile || !uploadTitle.trim()) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const form = new FormData();
      form.append('file', uploadFile);
      form.append('title', uploadTitle.trim());
      form.append('description', uploadDescription.trim());
      await api.uploadVideo(form);
      setUploadTitle('');
      setUploadDescription('');
      setUploadFile(null);
      setSuccess(`Uploaded “${uploadTitle.trim()}”.`);
      showToast({ body: 'Video uploaded', uniqueID: 'import-upload' });
      await reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not upload that video.');
    } finally {
      setBusy(false);
    }
  };

  const handleDriveImport = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!driveUrl.trim()) return;
    setBusy(true);
    setError('');
    setSuccess('');
    try {
      const result = await api.loadDriveFolder(driveUrl.trim());
      setDriveUrl('');
      setSuccess(`Imported ${result.added} video(s) from Google Drive.`);
      showToast({ body: `Imported ${result.added} video(s)`, uniqueID: 'import-drive' });
      await reload();
    } catch (err: unknown) {
      setError(formatDriveUserError(err, 'Could not import that Drive source.'));
    } finally {
      setBusy(false);
    }
  };

  const confirmDelete = async () => {
    if (!videoToDelete) return;
    setDeleting(true);
    setError('');
    try {
      await api.deleteVideo(videoToDelete.id);
      setSuccess(`Removed “${videoToDelete.title}”.`);
      setVideoToDelete(null);
      await reload();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete that video.');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <AppShell activeRoomsCount={rooms.length} userProfile={userProfile}>
      <div className="space-y-8">
        <section>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--mb-accent-secondary)]">Import Source</p>
          <h1 className="mt-2 text-3xl font-bold text-[var(--mb-text-primary)]">Add media to your library</h1>
          <p className="mt-1 text-sm text-[var(--mb-text-muted)]">Uploads and Google Drive imports are private to your account.</p>
        </section>
        {error && <AlertBanner tone="error" message={error} onDismiss={() => setError('')} />}
        {success && <AlertBanner tone="success" message={success} onDismiss={() => setSuccess('')} />}
        <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <form onSubmit={handleUpload} className="rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
            <h2 className="text-lg font-bold text-[var(--mb-text-primary)] flex items-center gap-2"><UploadCloud className="h-5 w-5 text-[var(--mb-accent-primary)]" />Upload Video File</h2>
            <InputField label="Video title" value={uploadTitle} onChange={(e) => setUploadTitle(e.target.value)} placeholder="Enter display title" required disabled={busy} />
            <label className="block text-sm font-medium text-[var(--mb-text-secondary)]">Description (optional)<textarea value={uploadDescription} onChange={(e) => setUploadDescription(e.target.value)} rows={3} className="mt-1.5 w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] p-3 text-sm text-[var(--mb-text-primary)]" /></label>
            <label className="block text-sm font-medium text-[var(--mb-text-secondary)]">Choose a video file<input type="file" accept="video/*" onChange={(e) => setUploadFile(e.target.files?.[0] || null)} className="mt-1.5 block w-full text-sm" disabled={busy} required /></label>
            {uploadFile && <p className="text-xs text-[var(--mb-text-muted)]">{uploadFile.name} · {formatMediaSize(uploadFile.size)}</p>}
            <Button type="submit" variant="primary" fullWidth loading={busy} disabled={busy || !uploadFile}>Upload Video</Button>
          </form>
          <form onSubmit={handleDriveImport} className="rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-4">
            <h2 className="text-lg font-bold text-[var(--mb-text-primary)] flex items-center gap-2"><HardDrive className="h-5 w-5 text-[var(--mb-accent-secondary)]" />Import Google Drive Folder</h2>
            <p className="text-sm text-[var(--mb-text-muted)]">Import supported videos from a Drive folder or file link. Imported items remain visible only to you unless selected for a room.</p>
            <InputField label="Google Drive folder or file link" type="url" value={driveUrl} onChange={(e) => setDriveUrl(e.target.value)} placeholder="https://drive.google.com/drive/folders/..." required disabled={busy} />
            <Button type="submit" variant="secondary" fullWidth loading={busy} disabled={busy || !driveUrl.trim()}>Import Drive Videos</Button>
          </form>
        </section>
        <section>
          <SectionHeader title={`Your Imported Media (${videos.length})`} subtitle="Only media owned by your account is shown here." />
          {videos.length === 0 ? <EmptyState icon={<HardDrive className="h-6 w-6" />} title="No imported media yet" description="Upload a video or import a Google Drive source to get started." /> : <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">{videos.map((video) => <VideoCard key={String(video.id)} video={video} onDelete={setVideoToDelete} />)}</div>}
        </section>
      </div>
      <ConfirmDialog
        open={Boolean(videoToDelete)}
        onCancel={() => setVideoToDelete(null)}
        onConfirm={confirmDelete}
        title="Delete imported video?"
        description={`Remove “${videoToDelete?.title || ''}” from your library?`}
        confirmLabel="Delete Video"
        busy={deleting}
      />
    </AppShell>
  );
};
