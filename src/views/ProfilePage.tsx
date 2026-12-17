import React, { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  CheckCircle2,
  FileText,
  HardDrive,
  Info,
  LogOut,
  Mail,
  Monitor,
  Moon,
  PanelLeftClose,
  ShieldCheck,
  Sun,
  Unlink,
  User as UserIcon,
} from 'lucide-react';
import { Card } from '@astryxdesign/core/Card';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Switch } from '@astryxdesign/core/Switch';
import { useToast } from '@astryxdesign/core/Toast';
import { AppShell } from '../components/layout/AppShell';
import { AlertBanner, Button, SkeletonBlock, StatusBadge, UserAvatar } from '../components/ui';
import { useMediaPlayback } from '../context/MediaPlaybackContext';
import { useMovbeeTheme, type MovbeeColorMode, type MovbeeThemeFamily } from '../context/ThemeContext';
import { api, clearAuthData, getToken, setAuthData } from '../services/api';
import { isTeamMemberUser, type UserProfileResponse } from '../utils/authValidation.ts';
import { formatDriveUserError, type DriveOAuthStatus } from '../utils/googleDriveHelpers';
import { connectGoogleDriveWithAccountChooser } from '../utils/googleDriveConnect';

const SIDEBAR_COLLAPSE_KEY = 'movbee_sidebar_collapsed_v1';

export const ProfilePage: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const { stopPlayback, continueWatching } = useMediaPlayback();
  const { mode, themeFamily, setMode, setThemeFamily } = useMovbeeTheme();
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
    if (typeof window !== 'undefined') {
      try {
        window.localStorage.setItem(SIDEBAR_COLLAPSE_KEY, next ? '1' : '0');
        window.dispatchEvent(new CustomEvent('movbee:sidebar-collapse', { detail: next }));
      } catch {}
    }
    showToast({
      body: next ? 'Sidebar compact mode enabled' : 'Sidebar expanded mode enabled',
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
      <div className="max-w-4xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[var(--mb-text-primary)]">
            Profile &amp; Account Settings
          </h1>
          <p className="mt-1 text-sm text-[var(--mb-text-muted)]">
            View your verified Movbee identity, role status, appearance theme, and workspace
            preferences.
          </p>
        </div>

        {error && <AlertBanner tone="error">{error}</AlertBanner>}

        {loading && !profile ? (
          <SkeletonBlock className="h-52 w-full rounded-3xl" />
        ) : profile ? (
          <div className="space-y-6">
            {/* Identity Card */}
            <Card padding={6} className="rounded-3xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)]">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
                <div className="flex items-center gap-4 min-w-0">
                  <UserAvatar username={profile.username} isHost={isAdmin} size="lg" />
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h2 className="text-xl font-bold text-[var(--mb-text-primary)] truncate">
                        {profile.fullName || profile.username}
                      </h2>
                      <StatusBadge tone={isAdmin ? 'brand' : 'neutral'} dot>
                        {isAdmin ? 'Admin' : 'Viewer'}
                      </StatusBadge>
                      {hasTeamAccess && (
                        <StatusBadge tone="info">Movbee Team</StatusBadge>
                      )}
                      {profile.emailVerified && (
                        <StatusBadge tone="success">
                          <CheckCircle2 className="h-3 w-3 inline mr-1" aria-hidden="true" />
                          Verified
                        </StatusBadge>
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--mb-text-muted)]">@{profile.username}</p>
                    <p className="mt-1.5 text-sm text-[var(--mb-text-muted)] flex items-center gap-1.5 truncate">
                      <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
                      {profile.email || 'No email on file'}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  {isAdmin && (
                    <Button variant="secondary" size="sm" onClick={() => navigate('/import-source')}>
                      <ShieldCheck className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                      Import Source
                    </Button>
                  )}
                  <Button variant="danger" size="sm" onClick={handleLogout}>
                    <LogOut className="h-4 w-4" aria-hidden="true" />
                    Sign Out
                  </Button>
                </div>
              </div>
            </Card>

            {/* Account Metadata Details & Preferences */}
            <section id="account" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-3">
                <h3 className="text-sm font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <UserIcon className="h-4 w-4 text-[var(--mb-accent-secondary)]" aria-hidden="true" />
                  Authentication &amp; Role Status
                </h3>
                <dl className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between border-b border-[var(--mb-border-subtle)] pb-2">
                    <dt className="text-[var(--mb-text-muted)]">Account Type</dt>
                    <dd className="font-semibold text-[var(--mb-text-primary)]">
                      {isAdmin ? 'Admin' : 'Viewer'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between border-b border-[var(--mb-border-subtle)] pb-2">
                    <dt className="text-[var(--mb-text-muted)]">Sign-In Method</dt>
                    <dd className="font-semibold text-[var(--mb-text-primary)] capitalize">
                      {profile.authProvider === 'google' ? 'Google' : 'Email & Password'}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between">
                    <dt className="text-[var(--mb-text-muted)]">Google Sign-In</dt>
                    <dd className="font-semibold text-[var(--mb-text-primary)]">
                      {profile.googleLinked ? 'Linked to account' : 'Not linked'}
                    </dd>
                  </div>
                  <p className="text-[11px] text-[var(--mb-text-muted)] pt-1">
                    Signing in with Google is separate from connecting read-only Google Drive media access below.
                  </p>
                  {profile.authorizedBy && (
                    <div className="flex items-center justify-between border-t border-[var(--mb-border-subtle)] pt-2">
                      <dt className="text-[var(--mb-text-muted)]">Authorized By</dt>
                      <dd className="font-semibold text-[var(--mb-text-primary)]">{profile.authorizedBy}</dd>
                    </div>
                  )}
                </dl>
              </div>

              {/* Workspace & Appearance Preferences powered by Astryx Switch + SegmentedControl */}
              <div
                id="preferences"
                className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4"
              >
                <h3 className="text-sm font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                  <PanelLeftClose className="h-4 w-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
                  Appearance &amp; Interface Preferences
                </h3>

                <div className="space-y-2 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-3.5">
                  <p className="text-xs font-semibold text-[var(--mb-text-primary)]">Color Theme</p>
                  <SegmentedControl
                    label="Color Theme"
                    layout="fill"
                    size="sm"
                    value={mode}
                    onChange={(next) => {
                      const chosen = next as MovbeeColorMode;
                      setMode(chosen);
                      showToast({
                        body: `Theme set to ${chosen === 'system' ? 'System' : chosen === 'light' ? 'Light' : 'Dark'} mode`,
                        uniqueID: 'theme-mode-change',
                      });
                    }}
                  >
                    <SegmentedControlItem
                      value="dark"
                      label="Dark"
                      icon={<Moon className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <SegmentedControlItem
                      value="light"
                      label="Light"
                      icon={<Sun className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                    <SegmentedControlItem
                      value="system"
                      label="System"
                      icon={<Monitor className="w-3.5 h-3.5" aria-hidden="true" />}
                    />
                  </SegmentedControl>

                  <div className="pt-2">
                    <p className="text-[11px] font-medium text-[var(--mb-text-muted)] mb-1.5">
                      Astryx Design Palette
                    </p>
                    <SegmentedControl
                      label="Astryx Design Palette"
                      layout="fill"
                      size="sm"
                      value={themeFamily}
                      onChange={(next) => setThemeFamily(next as MovbeeThemeFamily)}
                    >
                      <SegmentedControlItem value="movbee" label="Movbee Accent" />
                      <SegmentedControlItem value="neutral" label="Astryx Neutral" />
                    </SegmentedControl>
                  </div>
                </div>

                <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-3.5">
                  <Switch
                    label="Compact Left Sidebar"
                    description="Keep the desktop navigation rail collapsed by default."
                    value={sidebarCompact}
                    onChange={handleToggleSidebarDefault}
                    labelPosition="start"
                    labelSpacing="spread"
                    width="100%"
                  />
                </div>

                <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-3.5 flex items-center justify-between text-xs">
                  <span className="text-[var(--mb-text-muted)]">Continue Watching items saved locally</span>
                  <span className="font-semibold text-[var(--mb-text-primary)]">{continueWatching.length}</span>
                </div>
              </div>
            </section>

            {/* Google Drive Connection */}
            <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold text-[var(--mb-text-primary)] flex items-center gap-2">
                    <HardDrive className="h-4 w-4 text-blue-500" aria-hidden="true" />
                    Google Drive Video Connection
                  </h3>
                  <p className="text-xs text-[var(--mb-text-muted)] mt-0.5">
                    Authorize read-only access (drive.readonly) to stream videos from your Google Drive folders inside Watch Rooms.
                  </p>
                </div>
                {driveStatus?.connected ? (
                  <StatusBadge tone="success" dot>
                    Connected
                  </StatusBadge>
                ) : (
                  <StatusBadge tone="neutral">Disconnected</StatusBadge>
                )}
              </div>

              {driveBanner && (
                <AlertBanner
                  tone={driveBanner.tone}
                  message={driveBanner.message}
                  onDismiss={() => setDriveBanner(null)}
                />
              )}

              <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 p-4 flex flex-wrap items-center justify-between gap-3">
                <div className="text-xs space-y-0.5">
                  <p className="text-[var(--mb-text-primary)] font-semibold">
                    {driveLoading
                      ? 'Checking Google Drive connection...'
                      : driveStatus?.connected && driveStatus.connection?.googleAccountEmail
                        ? `Connected Drive account: ${driveStatus.connection.googleAccountEmail}`
                        : 'Google Drive not connected'}
                  </p>
                  <p className="text-[var(--mb-text-muted)]">
                    Requires explicit read-only Google Drive authorization (separate from Google Sign-In). Tokens are encrypted at rest and never shared with other room members.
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
                    <Unlink className="w-3.5 h-3.5" aria-hidden="true" />
                    Disconnect Drive
                  </Button>
                ) : (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    loading={driveBusy}
                    disabled={driveBusy}
                    onClick={handleConnectDrive}
                  >
                    <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
                    Connect Google Drive
                  </Button>
                )}
              </div>
            </section>

            {/* Support & Legal Links */}
            <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5">
              <h3 className="text-sm font-bold text-[var(--mb-text-primary)] mb-3 flex items-center gap-2">
                <Info className="h-4 w-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
                About &amp; Policies
              </h3>
              <div className="flex flex-wrap gap-2">
                {[
                  { label: 'About Movbee', to: '/about' },
                  { label: 'Contact Support', to: '/contact' },
                  { label: 'Privacy Policy', to: '/privacy-policy' },
                  { label: 'Terms of Service', to: '/terms' },
                ].map((link) => (
                  <Link
                    key={link.to}
                    to={link.to}
                    className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 hover:bg-[var(--mb-bg-elevated)] px-3 py-2 text-xs font-medium text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] transition-colors"
                  >
                    <FileText className="h-3.5 w-3.5" aria-hidden="true" />
                    {link.label}
                  </Link>
                ))}
              </div>
            </section>
          </div>
        ) : null}
      </div>
    </AppShell>
  );
};
