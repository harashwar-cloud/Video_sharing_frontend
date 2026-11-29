import React from 'react';
import { Link } from 'react-router-dom';
import { Tv } from 'lucide-react';

export const PublicFooter: React.FC = () => {
  return (
    <footer className="border-t border-slate-900/80 bg-slate-950/60 text-slate-400">
      <div className="max-w-7xl mx-auto px-6 py-12">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-10">
          {/* Brand Summary */}
          <div className="md:col-span-5 space-y-3">
            <Link to="/" className="inline-flex items-center gap-2.5 rounded-lg">
              <div className="p-1.5 bg-blue-600 rounded-lg flex items-center justify-center shadow-md shadow-blue-500/20">
                <Tv className="w-5 h-5 text-white" aria-hidden="true" />
              </div>
              <span className="text-lg font-bold tracking-tight bg-gradient-to-r from-white to-slate-400 bg-clip-text text-transparent">
                SyncStream
              </span>
            </Link>
            <p className="text-sm text-slate-400 leading-relaxed max-w-md">
              Synchronized video-sharing and co-watching watch parties with host-controlled
              playback, real-time chat, optional geospatial viewer maps, and live room analytics.
            </p>
          </div>

          {/* Navigation Columns */}
          <nav
            aria-label="Footer"
            className="md:col-span-7 grid grid-cols-2 sm:grid-cols-3 gap-8"
          >
            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                Platform
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/" className="hover:text-white transition-colors inline-block py-0.5">
                    Home
                  </Link>
                </li>
                <li>
                  <Link to="/about" className="hover:text-white transition-colors inline-block py-0.5">
                    About Us
                  </Link>
                </li>
                <li>
                  <Link to="/contact" className="hover:text-white transition-colors inline-block py-0.5">
                    Contact Us
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                Legal
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link
                    to="/privacy-policy"
                    className="hover:text-white transition-colors inline-block py-0.5"
                  >
                    Privacy Policy
                  </Link>
                </li>
                <li>
                  <Link to="/terms" className="hover:text-white transition-colors inline-block py-0.5">
                    Terms and Conditions
                  </Link>
                </li>
              </ul>
            </div>

            <div>
              <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300 mb-3">
                Account
              </h2>
              <ul className="space-y-2 text-sm">
                <li>
                  <Link to="/login" className="hover:text-white transition-colors inline-block py-0.5">
                    Sign In
                  </Link>
                </li>
                <li>
                  <Link to="/register" className="hover:text-white transition-colors inline-block py-0.5">
                    Create Account
                  </Link>
                </li>
              </ul>
            </div>
          </nav>
        </div>

        <div className="mt-10 pt-6 border-t border-slate-900/80 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <p>© 2026 SyncStream. Built with Spring Boot, WebSockets &amp; React.</p>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <Link to="/about" className="hover:text-slate-300 transition-colors">
              About
            </Link>
            <Link to="/contact" className="hover:text-slate-300 transition-colors">
              Contact
            </Link>
            <Link to="/privacy-policy" className="hover:text-slate-300 transition-colors">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-300 transition-colors">
              Terms
            </Link>
          </div>
        </div>
      </div>
    </footer>
  );
};
