import React, { useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, X } from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { getToken } from '../services/api';
import { BrandLogo, ThemeToggleButton } from './ui';

const PRIMARY_LINKS = [
  { to: '/about', label: 'About' },
  { to: '/support', label: 'Support' },
  { to: '/contact', label: 'Contact' },
  { to: '/privacy-policy', label: 'Privacy' },
];

export const PublicHeader: React.FC = () => {
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const drawerDialogRef = useRef<HTMLDialogElement | null>(null);
  const isAuthenticated = Boolean(getToken());

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    const dialog = drawerDialogRef.current;
    if (!dialog) return;
    if (mobileMenuOpen) {
      if (!dialog.open && typeof dialog.showModal === 'function') {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [mobileMenuOpen]);

  const navLinkClass = (path: string) =>
    `min-h-[36px] inline-flex items-center px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${
      pathname === path
        ? 'text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)]'
        : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-elevated)]/60'
    }`;

  return (
    <header className="sticky top-0 z-40 h-15 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)]/95 backdrop-blur-md">
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[var(--mb-accent-control)] focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to main content
      </a>

      <div className="max-w-7xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
        <div className="flex items-center gap-6">
          <Link to="/" className="rounded-lg py-1" aria-label="Movbee Home">
            <BrandLogo size="md" />
          </Link>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-1">
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                aria-current={pathname === link.to ? 'page' : undefined}
                className={navLinkClass(link.to)}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </div>

        <div className="hidden md:flex items-center gap-2.5">
          <ThemeToggleButton />

          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="min-h-[36px] inline-flex items-center text-xs font-medium bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-3.5 py-2 rounded-lg transition-colors"
            >
              Open Workspace
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="min-h-[36px] inline-flex items-center text-sm font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] px-3 py-1.5 rounded-lg transition-colors"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="min-h-[36px] inline-flex items-center text-sm font-medium bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-1.5 rounded-lg transition-colors"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <div className="md:hidden flex items-center gap-2">
          <ThemeToggleButton />
          <IconButton
            icon={<Menu className="w-5 h-5" strokeWidth={1.75} aria-hidden="true" />}
            label="Open navigation menu"
            variant="secondary"
            size="md"
            onClick={() => setMobileMenuOpen(true)}
            aria-expanded={mobileMenuOpen}
            aria-controls="public-mobile-drawer"
            className="min-h-[40px] min-w-[40px] rounded-lg border border-[var(--mb-border-subtle)]"
          />
        </div>
      </div>

      {/* Native top-layer mobile drawer */}
      <dialog
        ref={drawerDialogRef}
        id="public-mobile-drawer"
        aria-label="Movbee site navigation"
        closedby="any"
        onClose={() => setMobileMenuOpen(false)}
        onClick={(e) => {
          if (e.target === drawerDialogRef.current) setMobileMenuOpen(false);
        }}
        className="mb-drawer-dialog md:hidden"
      >
        <div className="h-full w-full bg-[var(--mb-bg-surface)] border-r border-[var(--mb-border-subtle)] flex flex-col justify-between p-4">
          <div className="space-y-6">
            <div className="flex items-center justify-between">
              <Link to="/" onClick={() => setMobileMenuOpen(false)} aria-label="Movbee Home">
                <BrandLogo size="sm" />
              </Link>
              <button
                type="button"
                autoFocus
                aria-label="Close menu"
                onClick={() => setMobileMenuOpen(false)}
                className="h-8 w-8 rounded-lg inline-flex items-center justify-center text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-elevated)] transition-colors"
              >
                <X className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </button>
            </div>

            <nav aria-label="Mobile Navigation" className="flex flex-col gap-1">
              {PRIMARY_LINKS.map((link) => (
                <Link
                  key={link.to}
                  to={link.to}
                  aria-current={pathname === link.to ? 'page' : undefined}
                  onClick={() => setMobileMenuOpen(false)}
                  className={`${navLinkClass(link.to)} min-h-[44px] w-full justify-start`}
                >
                  {link.label}
                </Link>
              ))}
              <Link
                to="/terms"
                aria-current={pathname === '/terms' ? 'page' : undefined}
                onClick={() => setMobileMenuOpen(false)}
                className={`${navLinkClass('/terms')} min-h-[44px] w-full justify-start`}
              >
                Terms
              </Link>
            </nav>
          </div>

          <div className="pt-4 border-t border-[var(--mb-border-subtle)] flex flex-col gap-2.5">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="min-h-[44px] flex items-center justify-center text-sm font-medium bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2 rounded-lg transition-colors"
              >
                Open Workspace
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[44px] flex items-center justify-center text-sm font-medium border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] px-4 py-2 rounded-lg transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  onClick={() => setMobileMenuOpen(false)}
                  className="min-h-[44px] flex items-center justify-center text-sm font-medium bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2 rounded-lg transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      </dialog>
    </header>
  );
};
