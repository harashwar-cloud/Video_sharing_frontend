import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  HardDrive,
  Lock,
  LogOut,
  Mail,
  PanelLeftClose,
  ShieldCheck,
  Unlink,
  User as UserIcon,
} from 'lucide-react';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import {
  AlertBanner,
  Button,
  PageHeader,
  SkeletonBlock,
  StatusBadge,
  ThemeModeSelector,
  UserAvatar,
} from '../components/ui';
import { useMediaPlayback } from '../context/MediaPlaybackContext';
import { useMovbeeTheme, type MovbeeThemeFamily } from '../context/ThemeContext';
import { api, clearAuthData, getToken, setAuthData } from '../services/api';
import { isTeamMemberUser, type UserProfileResponse } from '../utils/authValidation.ts';
import { formatDriveUserError, type DriveOAuthStatus } from '../utils/googleDriveHelpers';
import { connectGoogleDriveWithAccountChooser } from '../utils/googleDriveConnect';

const SIDEBAR_COLLAPSE_KEY = 'movbee_sidebar_collapsed_v1';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { stopPlayback, continueWatching } = useMediaPlayback();
  const { themeFamily, setThemeFamily } = useMovbeeTheme();
  const showToast = useToast();

  const [profile, setProfile] = useState<UserProfileResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [driveStatus, setDriveStatus] = useState<DriveOAuthStatus | null>(null);
  const [driveLoading, setDriveLoading] = useState(true);
  const [driveBusy, setDriveBusy] = useState(false);
  const [driveBanner, setDriveBanner] = useState<{ tone: 'success' | 'error'; message: string } | null>(null);
  const [sidebarCompact, setSidebarCompact] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return window.localStorage.getItem(SIDEBAR_COLLAPSE_KEY) === '1';
  });

  useEffect(() => {
    const token = getToken();
    if (!token) return;
    let cancelled = false;
    setLoading(true);
    Promise.all([api.getCurrentUser(), api.getGoogleDriveStatus().catch(() => null)])
      .then(([me, gStatus]) => {
        if (cancelled) return;
        setProfile(me);
        setAuthData(token, me.username, me.role, Boolean(me.isTeamMember));
        if (gStatus) setDriveStatus(gStatus);
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Unable to load account details.');
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
          setDriveLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const driveParam = params.get('drive');
    if (driveParam === 'connected') {
      setDriveBanner({ tone: 'success', message: 'Google Drive read-only access connected.' });
    } else if (driveParam === 'error') {
      const reason = params.get('reason');
      setDriveBanner({
        tone: 'error',
        message: reason
          ? `Google Drive connection failed (${reason}).`
          : 'Google Drive authorization could not be completed.',
      });
    }
  }, [location.search]);

  const handleConnectDrive = async () => {
    setDriveBusy(true);
    setDriveBanner(null);
    try {
      const result = await connectGoogleDriveWithAccountChooser({
        driveStatus,
        redirectPath: '/profile',
        onSuccess: async () => {
          const updated = await api.getGoogleDriveStatus();
          setDriveStatus(updated);
          setDriveBanner({ tone: 'success', message: 'Google Drive read-only access connected.' });
        },
      });
      if (!result.startedRedirect) {
        setDriveBusy(false);
      }
    } catch (err: any) {
      setDriveBanner({ tone: 'error', message: formatDriveUserError(err?.message) });
      setDriveBusy(false);
    }
  };

  const handleDisconnectDrive = async () => {
    setDriveBusy(true);
    setDriveBanner(null);
    try {
      await api.disconnectGoogleDrive();
      const updated = await api.getGoogleDriveStatus();
      setDriveStatus(updated);
      setDriveBanner({ tone: 'success', message: 'Google Drive disconnected and tokens cleared.' });
    } catch (err: any) {
      setDriveBanner({ tone: 'error', message: formatDriveUserError(err?.message) });
    } finally {
      setDriveBusy(false);
    }
  };

  const handleToggleSidebarDefault = (next: boolean) => {
    setSidebarCompact(next);
    try {
      window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
      window.dispatchEvent(new CustomEvent('movbee:sidebar-collapse', { detail: next }));
    } catch {}
    showToast({
      body: next ? 'Compact sidebar enabled' : 'Expanded sidebar enabled',
      uniqueID: 'sidebar-pref',
    });
  };

  const handleLogout = () => {
    stopPlayback();
    clearAuthData();
    navigate('/');
  };

  const isAdmin = profile?.role === 'ROLE_ADMIN';
  const hasTeamAccess = isTeamMemberUser(profile);

  return (
    <AppShell userProfile={profile}>
      <div className="max-w-4xl space-y-6">
        <PageHeader
          eyebrow="Account"
          title="Profile & Settings"
          description="Manage your Movbee identity, appearance theme, sidebar behavior, Google Drive integration, and privacy settings."
          actions={
            <Button variant="danger" size="sm" onClick={handleLogout}>
              <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
              Sign Out
            </Button>
          }
        />

        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        {loading && !profile ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-32 rounded-xl" />
            <SkeletonBlock className="h-48 rounded-xl" />
          </div>
        ) : profile ? (
          <div className="space-y-6">
            {/* Profile Identity Strip */}
            <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div className="flex items-center gap-4 min-w-0">
                <UserAvatar username={profile.username} isHost={isAdmin} size="lg" />
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-lg font-semibold text-[var(--mb-text-primary)] truncate">
                      {profile.fullName || profile.username}
                    </h2>
                    <StatusBadge tone={isAdmin ? 'brand' : 'neutral'} dot>
                      {isAdmin ? 'Admin' : 'Viewer'}
                    </StatusBadge>
                    {hasTeamAccess && <StatusBadge tone="info">Movbee Team</StatusBadge>}
                    {profile.emailVerified && (
                      <StatusBadge tone="success">
                        <CheckCircle2 className="w-3 h-3" aria-hidden="true" />
                        Verified
                      </StatusBadge>
                    )}
                  </div>
                  <p className="text-xs font-mono text-[var(--mb-text-muted)] truncate">
                    @{profile.username}
                  </p>
                  <p className="text-xs text-[var(--mb-text-secondary)] flex items-center gap-1.5 truncate">
                    <Mail className="w-3.5 h-3.5 shrink-0 text-[var(--mb-text-muted)]" aria-hidden="true" />
                    {profile.email || 'No email on file'}
                  </p>
                </div>
              </div>

              {isAdmin && (
                <div className="flex flex-wrap gap-2 shrink-0">
                  <Button variant="secondary" size="sm" onClick={() => navigate('/import-source')}>
                    Import Source
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => navigate('/admin')}>
                    <ShieldCheck className="w-3.5 h-3.5 text-[var(--mb-accent-control)]" aria-hidden="true" />
                    Console
                  </Button>
                </div>
              )}
            </section>

            {/* Auth Details + Appearance Preferences */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              {/* Authentication Info */}
              <section
                id="account"
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <UserIcon className="w-4 h-4 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                  Authentication &amp; Role
                </h3>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between py-1.5 border-b border-[var(--mb-border-subtle)]">
                    <dt className="text-[var(--mb-text-muted)]">Account Role</dt>
                    <dd className="font-medium text-[var(--mb-text-primary)]">
                      {isAdmin ? 'Admin (Host)' : 'Viewer'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-1.5 border-b border-[var(--mb-border-subtle)]">
                    <dt className="text-[var(--mb-text-muted)]">Sign-In Provider</dt>
                    <dd className="font-medium text-[var(--mb-text-primary)] capitalize">
                      {profile.authProvider === 'google' ? 'Google' : 'Email & Password'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between py-1.5">
                    <dt className="text-[var(--mb-text-muted)]">Google Sign-In Link</dt>
                    <dd className="font-medium text-[var(--mb-text-primary)]">
                      {profile.googleLinked ? 'Linked' : 'Not linked'}
                    </dd>
                  </div>
                </dl>
                <p className="text-[11px] text-[var(--mb-text-muted)] leading-relaxed">
                  Signing in with Google authenticates your profile separately from connecting Google Drive media access below.
                </p>
              </section>

              {/* Appearance & Sidebar Settings */}
              <section
                id="preferences"
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4"
              >
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <PanelLeftClose className="w-4 h-4 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                  Appearance &amp; Workspace
                </h3>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--mb-text-secondary)]">Theme</p>
                  <ThemeModeSelector />
                </div>

                <div className="space-y-2">
                  <p className="text-xs font-medium text-[var(--mb-text-secondary)]">Surface Palette</p>
                  <SegmentedControl
                    label="Design palette"
                    layout="fill"
                    size="sm"
                    value={themeFamily}
                    onChange={(next) => setThemeFamily(next as MovbeeThemeFamily)}
                  >
                    <SegmentedControlItem value="movbee" label="Movbee Studio" />
                    <SegmentedControlItem value="neutral" label="Neutral" />
                  </SegmentedControl>
                </div>

                <div className="pt-1 border-t border-[var(--mb-border-subtle)]">
                  <Switch
                    label="Compact Left Sidebar"
                    description="Collapse desktop navigation rail to icons"
                    value={sidebarCompact}
                    onChange={handleToggleSidebarDefault}
                    labelPosition="start"
                    labelSpacing="spread"
                    width="100%"
                  />
                </div>
              </section>
            </div>

            {/* Google Drive Connection */}
            <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
                    Google Drive Media Access
                  </h3>
                  <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                    Grant read-only Drive scope to browse and stream your private folders inside rooms.
                  </p>
                </div>
                <StatusBadge tone={driveStatus?.connected ? 'success' : 'neutral'} dot>
                  {driveStatus?.connected ? 'Connected' : 'Not Connected'}
                </StatusBadge>
              </div>

              {driveBanner && (
                <AlertBanner
                  tone={driveBanner.tone}
                  message={driveBanner.message}
                  onDismiss={() => setDriveBanner(null)}
                />
              )}

              <div className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <p className="font-medium text-[var(--mb-text-primary)]">
                    {driveLoading
                      ? 'Checking Drive status...'
                      : driveStatus?.connected && driveStatus.connection?.googleAccountEmail
                        ? `Connected Drive account: ${driveStatus.connection.googleAccountEmail}`
                        : 'No Google Drive account connected'}
                  </p>
                  <p className="text-[var(--mb-text-muted)]">
                    OAuth tokens are encrypted at rest and never exposed to other room participants.
                  </p>
                </div>

                {driveStatus?.connected ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    loading={driveBusy}
                    disabled={driveBusy}
                    onClick={handleDisconnectDrive}
                  >
                    <Unlink className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Disconnect
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={driveBusy}
                    disabled={driveBusy || driveLoading}
                    onClick={handleConnectDrive}
                  >
                    <HardDrive className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                    Connect Google Drive
                  </Button>
                )}
              </div>
            </section>

            {/* Privacy & Security */}
            <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <Lock className="w-4 h-4 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                  Privacy &amp; Security
                </h3>
                <span className="text-xs font-mono text-[var(--mb-text-muted)] tabular-nums">
                  {continueWatching.length} resume item(s) saved locally
                </span>
              </div>
              <p className="text-xs text-[var(--mb-text-muted)] leading-relaxed">
                Location sharing is opt-in per room session. Uploaded media remains private unless attached to a watch room. Review our{' '}
                <Link to="/privacy-policy" className="text-[var(--mb-accent-control)] hover:underline">
                  Privacy Policy
                </Link>{' '}
                or{' '}
                <Link to="/terms" className="text-[var(--mb-accent-control)] hover:underline">
                  Terms and Conditions
                </Link>.
              </p>
            </section>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
};
