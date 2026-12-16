import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Menu, Moon, Sun, X } from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import { getToken } from '../services/api';
import { useMovbeeTheme } from '../context/ThemeContext';
import { BrandLogo } from './ui/BrandLogo';

const PRIMARY_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact Us' },
];

export const PublicHeader: React.FC = () => {
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAuthenticated = Boolean(getToken());
  const { resolvedMode, toggleMode } = useMovbeeTheme();

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMobileMenuOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mobileMenuOpen]);

  const navLinkClass = (path: string) =>
    `text-sm font-medium px-3.5 py-2 rounded-lg transition-colors min-h-[40px] inline-flex items-center ${
      pathname === path
        ? 'text-[var(--mb-text-primary)] bg-[var(--mb-bg-surface)] border border-[var(--mb-border-default)]'
        : 'text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] hover:bg-[var(--mb-bg-surface)]/70 border border-transparent'
    }`;

  return (
    <header className="border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-nav)]/95 backdrop-blur-md sticky top-0 z-40">
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#2563eb] focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 min-h-[68px] flex items-center justify-between gap-4">
        <Link to="/" className="rounded-lg py-1" aria-label="Movbee Home">
          <BrandLogo size="md" />
        </Link>

        {/* Desktop Primary Navigation */}
        <nav aria-label="Primary" className="hidden md:flex items-center gap-1.5">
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

        {/* Desktop Theme Switch + Auth Actions */}
        <div className="hidden md:flex items-center gap-3">
          <IconButton
            icon={
              resolvedMode === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )
            }
            label={resolvedMode === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            tooltip={resolvedMode === 'dark' ? 'Light theme' : 'Dark theme'}
            variant="secondary"
            size="md"
            onClick={toggleMode}
            className="rounded-full"
          />

          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="min-h-[40px] inline-flex items-center text-sm font-semibold bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2 rounded-xl transition-colors"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="min-h-[40px] inline-flex items-center text-sm font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] px-3.5 py-2 rounded-lg transition-colors"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="min-h-[40px] inline-flex items-center text-sm font-semibold bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2 rounded-xl transition-colors"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile Controls */}
        <div className="md:hidden flex items-center gap-2">
          <IconButton
            icon={
              resolvedMode === 'dark' ? (
                <Sun className="w-4 h-4" aria-hidden="true" />
              ) : (
                <Moon className="w-4 h-4" aria-hidden="true" />
              )
            }
            label={resolvedMode === 'dark' ? 'Switch to Light theme' : 'Switch to Dark theme'}
            variant="secondary"
            size="md"
            onClick={toggleMode}
            className="rounded-full"
          />

          <IconButton
            icon={
              mobileMenuOpen ? (
                <X className="w-5 h-5" aria-hidden="true" />
              ) : (
                <Menu className="w-5 h-5" aria-hidden="true" />
              )
            }
            label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            variant="secondary"
            size="md"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-primary-nav"
            className="min-h-[44px] min-w-[44px] rounded-xl"
          />
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-primary-nav"
          className="md:hidden border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-4 sm:px-6 py-4 space-y-4"
        >
          <nav aria-label="Mobile Primary" className="flex flex-col gap-1">
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                aria-current={pathname === link.to ? 'page' : undefined}
                className={`${navLinkClass(link.to)} min-h-[44px] flex items-center`}
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/privacy-policy"
              aria-current={pathname === '/privacy-policy' ? 'page' : undefined}
              className={`${navLinkClass('/privacy-policy')} min-h-[44px] flex items-center`}
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              aria-current={pathname === '/terms' ? 'page' : undefined}
              className={`${navLinkClass('/terms')} min-h-[44px] flex items-center`}
            >
              Terms and Conditions
            </Link>
          </nav>

          <div className="pt-3 border-t border-[var(--mb-border-subtle)] flex flex-col sm:flex-row gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="min-h-[44px] flex items-center justify-center text-sm font-semibold bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2.5 rounded-xl transition-colors"
              >
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="min-h-[44px] flex items-center justify-center text-sm font-medium border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] px-4 py-2.5 rounded-xl transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="min-h-[44px] flex items-center justify-center text-sm font-semibold bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white px-4 py-2.5 rounded-xl transition-colors"
                >
                  Get Started
                </Link>
              </>
            )}
          </div>
        </div>
      )}
    </header>
  );
};
