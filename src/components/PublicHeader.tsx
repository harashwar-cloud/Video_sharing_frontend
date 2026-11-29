import React, { useState, useEffect } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Tv, Menu, X } from 'lucide-react';
import { getToken } from '../services/api';

const PRIMARY_LINKS = [
  { to: '/', label: 'Home' },
  { to: '/about', label: 'About Us' },
  { to: '/contact', label: 'Contact Us' },
];

export const PublicHeader: React.FC = () => {
  const { pathname } = useLocation();
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const isAuthenticated = Boolean(getToken());

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [pathname]);

  const navLinkClass = (path: string) =>
    `text-sm font-medium px-3 py-2 rounded-lg transition-colors ${
      pathname === path
        ? 'text-white bg-slate-900/90 border border-slate-800'
        : 'text-slate-300 hover:text-white hover:bg-slate-900/50'
    }`;

  return (
    <header className="border-b border-slate-900/60 bg-slate-950/75 backdrop-blur-md sticky top-0 z-50">
      <a
        href="#main-content"
        className="visually-hidden focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-blue-600 focus:px-4 focus:py-2.5 focus:text-sm focus:font-semibold focus:text-white focus:shadow-lg"
      >
        Skip to main content
      </a>

      <div className="max-w-7xl mx-auto px-6 py-4 flex items-center justify-between gap-4">
        <Link
          to="/"
          className="flex items-center gap-3 rounded-lg shrink-0"
        >
          <div className="p-2 bg-blue-600 rounded-lg flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Tv className="w-6 h-6 text-white" aria-hidden="true" />
          </div>
          <span className="text-xl font-bold tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
            SyncStream
          </span>
        </Link>

        {/* Desktop Primary Navigation */}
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

        {/* Desktop Auth Actions */}
        <div className="hidden md:flex items-center gap-3">
          {isAuthenticated ? (
            <Link
              to="/dashboard"
              className="text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg transition-all shadow-md shadow-blue-600/10 hover:shadow-blue-600/35 hover:-translate-y-[1px]"
            >
              Go to Dashboard
            </Link>
          ) : (
            <>
              <Link
                to="/login"
                className="text-sm font-medium text-slate-300 hover:text-white px-3 py-2 rounded-lg transition-colors"
              >
                Sign In
              </Link>
              <Link
                to="/register"
                className="text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white px-4 py-2 rounded-lg transition-all shadow-md shadow-blue-600/10 hover:shadow-blue-600/35 hover:-translate-y-[1px]"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        {/* Mobile Menu Toggle */}
        <button
          type="button"
          onClick={() => setMobileMenuOpen((prev) => !prev)}
          aria-expanded={mobileMenuOpen}
          aria-controls="mobile-primary-nav"
          aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
          className="md:hidden min-h-11 min-w-11 inline-flex items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 hover:text-white hover:border-slate-700 transition-colors"
        >
          {mobileMenuOpen ? (
            <X className="w-5 h-5" aria-hidden="true" />
          ) : (
            <Menu className="w-5 h-5" aria-hidden="true" />
          )}
        </button>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <div
          id="mobile-primary-nav"
          className="md:hidden border-t border-slate-900/80 bg-slate-950/95 px-6 py-4 space-y-4"
        >
          <nav aria-label="Mobile Primary" className="flex flex-col gap-1">
            {PRIMARY_LINKS.map((link) => (
              <Link
                key={link.to}
                to={link.to}
                aria-current={pathname === link.to ? 'page' : undefined}
                className={`${navLinkClass(link.to)} min-h-11 flex items-center`}
              >
                {link.label}
              </Link>
            ))}
            <Link
              to="/privacy-policy"
              aria-current={pathname === '/privacy-policy' ? 'page' : undefined}
              className={`${navLinkClass('/privacy-policy')} min-h-11 flex items-center`}
            >
              Privacy Policy
            </Link>
            <Link
              to="/terms"
              aria-current={pathname === '/terms' ? 'page' : undefined}
              className={`${navLinkClass('/terms')} min-h-11 flex items-center`}
            >
              Terms and Conditions
            </Link>
          </nav>

          <div className="pt-3 border-t border-slate-900 flex flex-col sm:flex-row gap-3">
            {isAuthenticated ? (
              <Link
                to="/dashboard"
                className="min-h-11 flex items-center justify-center text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 rounded-xl transition-all"
              >
                Go to Dashboard
              </Link>
            ) : (
              <>
                <Link
                  to="/login"
                  className="min-h-11 flex items-center justify-center text-sm font-medium border border-slate-800 bg-slate-900/70 text-slate-200 hover:text-white px-4 py-2.5 rounded-xl transition-colors"
                >
                  Sign In
                </Link>
                <Link
                  to="/register"
                  className="min-h-11 flex items-center justify-center text-sm font-semibold bg-blue-600 hover:bg-blue-500 text-white px-4 py-2.5 rounded-xl transition-all"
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
