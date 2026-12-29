import React from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Film, LogIn, Search, Settings, ShieldCheck } from 'lucide-react';
import { getToken, getUsername } from '../../services/api';
import { useNetMirrorFullscreen } from '../../hooks/useNetMirrorFullscreen';
import { useAppSettings } from '../../context/SettingsContext';
import { AppShell } from '../layout/AppShell';
import { BrandLogo, ThemeToggleButton } from '../ui';

interface VidSrcShellProps {
  children: React.ReactNode;
}

export const VidSrcShell: React.FC<VidSrcShellProps> = ({ children }) => {
  const { pathname } = useLocation();
  const { t, dir } = useAppSettings();
  const hasAuthToken = Boolean(getToken());
  const username = getUsername();
  const { isDesktop, isAnyFullscreen } = useNetMirrorFullscreen();

  if (isDesktop) {
    return (
      <div
        dir={dir}
        data-testid="desktop-server2-shell"
        className={
          isAnyFullscreen
            ? 'min-h-dvh h-dvh w-screen overflow-hidden bg-black flex flex-col'
            : 'min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col'
        }
      >
        {!isAnyFullscreen && (
        <header className="sticky top-0 z-30 h-14 bg-[var(--mb-bg-nav)] border-b border-[var(--mb-border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <BrandLogo size="sm" showText showTagline={false} />
            <span className="hidden sm:inline-flex items-center px-2 py-0.5 rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] text-[11px] font-medium text-[var(--mb-text-secondary)]">
              Online Movies · Server 2
            </span>
          </div>
          <div className="flex items-center gap-2">
            {hasAuthToken && username ? (
              <span
                data-testid="desktop-user-badge"
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] text-xs font-medium text-[var(--mb-text-primary)]"
              >
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                <span>@{username}</span>
              </span>
            ) : (
              <Link
                to="/login?redirect=%2Fmovies%3Fserver%3D2"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-xs font-semibold transition-colors"
              >
                <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.nav.signIn}</span>
              </Link>
            )}
            <ThemeToggleButton />
          </div>
        </header>
        )}

        <main className={isAnyFullscreen ? 'flex-1 w-full h-full p-0 m-0' : 'flex-1 w-full px-3 sm:px-4 py-3'}>
          {children}
        </main>
      </div>
    );
  }

  const subNav = (
    <nav
      aria-label={t.nav.moviesHome}
      dir={dir}
      className="flex flex-wrap items-center justify-between gap-2 pb-4 mb-5 border-b border-[var(--mb-border-subtle)]"
    >
      <div className="flex flex-wrap items-center gap-2">
        <Link
          to="/movies"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border transition-colors ${
            pathname === '/movies' || pathname.startsWith('/movie/') || pathname.startsWith('/tv/') || pathname.startsWith('/watch/')
              ? 'bg-[var(--mb-brand-soft)] border-[var(--mb-accent-primary)]/40 text-[var(--mb-accent-primary)]'
              : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
          }`}
        >
          <Film className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.nav.moviesHome}</span>
        </Link>

        <Link
          to="/search"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border transition-colors ${
            pathname === '/search'
              ? 'bg-[var(--mb-accent-soft)] border-[var(--mb-accent-control)]/40 text-[var(--mb-accent-control)]'
              : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
          }`}
        >
          <Search className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.nav.search}</span>
        </Link>

        <Link
          to="/settings"
          className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium border transition-colors ${
            pathname === '/settings'
              ? 'bg-[var(--mb-accent-soft)] border-[var(--mb-accent-control)]/40 text-[var(--mb-accent-control)]'
              : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-subtle)] text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
          }`}
        >
          <Settings className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{t.nav.settings}</span>
        </Link>
      </div>
    </nav>
  );

  if (hasAuthToken) {
    return (
      <AppShell>
        <div dir={dir} className="max-w-7xl mx-auto px-4 sm:px-6 py-5">
          {subNav}
          {children}
        </div>
      </AppShell>
    );
  }

  return (
    <div dir={dir} className="min-h-dvh bg-[var(--mb-bg-canvas)] text-[var(--mb-text-primary)] flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-[var(--mb-bg-nav)]/95 backdrop-blur-md border-b border-[var(--mb-border-subtle)] px-4 sm:px-6 flex items-center justify-between gap-3">
        <Link to="/movies" className="rounded-lg py-1" aria-label={t.nav.moviesHome}>
          <BrandLogo size="sm" showText />
        </Link>
        <div className="flex items-center gap-2">
          <ThemeToggleButton />
          <Link
            to="/login"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-xs font-semibold transition-colors"
          >
            <LogIn className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.nav.signIn}</span>
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6">
        {subNav}
        {children}
      </main>
    </div>
  );
};
