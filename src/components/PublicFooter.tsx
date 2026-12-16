import React from 'react';
import { Link } from 'react-router-dom';
import { BrandLogo } from './ui/BrandLogo';

export const PublicFooter: React.FC = () => {
  return (
    <footer className="border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-canvas)] text-[var(--mb-text-muted)]">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Brand Summary */}
          <div className="md:col-span-5 space-y-3">
            <Link to="/" className="inline-flex rounded-lg" aria-label="Movbee Home">
              <BrandLogo size="sm" showTagline />
            </Link>
            <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed max-w-md pt-1">
              Social video-sharing and synchronized watch-together platform with host-controlled
              playback, real-time chat, collaborative browsing, and live room analytics.
            </p>
          </div>

          {/* Navigation Columns */}
          <nav
            aria-label="Footer"
            className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8"
          >
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-secondary)] mb-3">
                Platform
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    Home
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-secondary)] mb-3">
                Legal
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link
                    to="/privacy-policy"
                    className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    Terms and Conditions
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-secondary)] mb-3">
                Account
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/login" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-[var(--mb-text-primary)] transition-colors inline-block py-1">
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="mt-10 pt-6 border-t border-[var(--mb-border-subtle)] flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-[var(--mb-text-muted)]">
          <p>© 2026 Movbee. Watch. Share. Connect.</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link to="/about" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">
              About
            </Link>
            <Link to="/contact" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">
              Contact
            </Link>
            <Link to="/privacy-policy" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-[var(--mb-text-primary)] transition-colors py-1">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
