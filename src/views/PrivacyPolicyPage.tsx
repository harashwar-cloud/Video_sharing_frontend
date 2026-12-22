import React from 'react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { siteInfo } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';

const POLICY_SECTIONS = [
  { id: 'overview', label: '1. Overview & Operator' },
  { id: 'information-collected', label: '2. Information We Collect' },
  { id: 'how-we-use', label: '3. How We Use Information' },
  { id: 'cookies-storage', label: '4. Cookies & Local Storage' },
  { id: 'third-party', label: '5. Third-Party Services' },
  { id: 'adsense', label: '6. Advertising Disclosures (Planned)' },
  { id: 'security-retention', label: '7. Data Protection & Retention' },
  { id: 'user-rights', label: '8. Your Rights & Choices' },
  { id: 'changes-contact', label: '9. Changes & Contact Information' },
];

export const PrivacyPolicyPage: React.FC = () => {
  usePageMetadata({
    title: 'Privacy Policy | Movbee',
    description:
      'Movbee Privacy Policy covering authentication records, uploaded media, Google Drive read-only access, local storage, and optional location sharing.',
  });

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <header className="space-y-3 max-w-3xl pb-6 border-b border-[var(--mb-border-subtle)]">
          <p className="text-xs font-medium text-[var(--mb-accent-primary)]">Legal &amp; Privacy</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
            Privacy Policy
          </h1>
          <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
            This Privacy Policy describes how <PlaceholderValue value={siteInfo.operatorName} /> collects,
            uses, stores, and safeguards information when you use the Movbee platform.
          </p>
          <p className="text-xs text-[var(--mb-text-muted)]">
            Last Updated: <PlaceholderValue value={siteInfo.lastUpdated} />
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          {/* Sticky Section Outline */}
          <nav
            aria-label="Privacy Policy sections"
            className="lg:col-span-4 lg:sticky lg:top-20 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 space-y-2"
          >
            <p className="text-xs font-semibold text-[var(--mb-text-primary)]">On this page</p>
            <ul className="space-y-1 text-xs">
              {POLICY_SECTIONS.map((section) => (
                <li key={section.id}>
                  <a
                    href={`#${section.id}`}
                    className="block py-1 text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] transition-colors"
                  >
                    {section.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          {/* Policy Document Body */}
          <article className="lg:col-span-8 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 space-y-8 text-sm text-[var(--mb-text-secondary)] leading-relaxed">
            <section id="overview" aria-labelledby="overview-h" className="space-y-2.5 scroll-mt-24">
              <h2 id="overview-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                1. Overview &amp; Operator
              </h2>
              <p>
                Movbee is a synchronized video-sharing and collaborative watch-together web application.
                This policy applies to all public pages, authentication flows, media libraries, and watch
                rooms operated by <PlaceholderValue value={siteInfo.operatorName} />.
              </p>
            </section>

            <section id="information-collected" aria-labelledby="collected-h" className="space-y-4 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="collected-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2. Information We Collect
              </h2>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)]">
                  2.1 Account and Authentication Information
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>
                    <strong className="text-[var(--mb-text-primary)] font-medium">Credentials &amp; Profile:</strong>{' '}
                    Full name, username, verified email address, password hash, and per-room role (<code className="font-mono text-xs">ROOM_ADMIN</code> or <code className="font-mono text-xs">ROOM_VIEWER</code>).
                  </li>
                  <li>
                    <strong className="text-[var(--mb-text-primary)] font-medium">Session Storage:</strong> JWT tokens are stored in browser storage to authenticate API and WebSocket connections.
                  </li>
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)]">
                  2.2 Media &amp; Room Activity
                </h3>
                <ul className="list-disc pl-5 space-y-1.5">
                  <li>Uploaded video files, Drive folder/file references, and SHA-256 checksums for local verification.</li>
                  <li>Room codes, participant membership lists, chat messages, emoji reactions, and image attachments.</li>
                </ul>
              </div>
              <div className="space-y-2">
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)]">
                  2.3 Optional Geolocation Sharing
                </h3>
                <p>
                  Location sharing in watch rooms is disabled by default. Coordinates are shared only when you
                  explicitly grant browser geolocation permission inside a room.
                </p>
              </div>
            </section>

            <section id="how-we-use" aria-labelledby="use-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="use-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                3. How We Use Information
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>To verify accounts, authenticate logins, and enforce room-level Room Admin, Room Viewer, and Movbee Team permissions.</li>
                <li>To stream authorized media and keep synchronized playback timelines aligned across room members.</li>
                <li>To deliver room chat, presence indicators, and optional viewer map markers.</li>
                <li>To enforce Terms, maintain reliability, and answer support requests.</li>
              </ul>
            </section>

            <section id="cookies-storage" aria-labelledby="cookies-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="cookies-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                4. Cookies &amp; Local Storage
              </h2>
              <p>
                Movbee stores authentication state, appearance preferences (dark/light/system theme), and local
                &ldquo;Continue Watching&rdquo; progress inside browser <code className="font-mono text-xs">localStorage</code>.
                Movbee does not set cross-site advertising cookies.
              </p>
            </section>

            <section id="third-party" aria-labelledby="third-party-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="third-party-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                5. Third-Party Services
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li><strong className="text-[var(--mb-text-primary)] font-medium">Frontend &amp; API Hosting:</strong> Delivers static assets, REST APIs, and real-time WebSockets.</li>
                <li><strong className="text-[var(--mb-text-primary)] font-medium">Google Identity &amp; Google Drive:</strong> Used for optional Google Sign-In and read-only media access when explicitly authorized by you.</li>
                <li><strong className="text-[var(--mb-text-primary)] font-medium">OpenStreetMap / Leaflet:</strong> Supplies map tiles when a user opens the Map tab inside a room.</li>
              </ul>
            </section>

            <section id="adsense" aria-labelledby="adsense-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="adsense-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                6. Google AdSense &amp; Advertising Disclosures (Planned)
              </h2>
              <p>
                <strong className="text-[var(--mb-text-primary)] font-medium">Current Status:</strong> Third-party advertising scripts are not active on Movbee. Should Google AdSense be introduced in the future, consent notices and opt-out controls (such as{' '}
                <a href="https://adssettings.google.com" target="_blank" rel="noopener noreferrer" className="text-[var(--mb-accent-control)] hover:underline">
                  Google Ads Settings
                </a>
                ) will be provided.
              </p>
            </section>

            <section id="security-retention" aria-labelledby="security-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="security-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                7. Data Protection &amp; Retention
              </h2>
              <p>
                Production connections use HTTPS and WSS transport with bcrypt password hashing and encrypted Drive
                refresh-token storage. Local files verified inside rooms never leave your device.
              </p>
            </section>

            <section id="user-rights" aria-labelledby="rights-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="rights-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                8. Your Rights &amp; Choices
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Disconnect Google Drive access at any time from Profile &amp; Settings.</li>
                <li>Revoke browser geolocation permissions directly through browser site settings.</li>
                <li>Delete uploaded videos directly from your library or request account deletion.</li>
              </ul>
            </section>

            <section id="changes-contact" aria-labelledby="contact-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="contact-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                9. Changes &amp; Contact Information
              </h2>
              <p>
                For privacy inquiries or data requests, contact{' '}
                <PlaceholderValue value={siteInfo.operatorName} /> at{' '}
                <PlaceholderValue value={siteInfo.privacyEmail} asEmail /> or use our{' '}
                <Link to="/contact" className="text-[var(--mb-accent-control)] hover:underline">
                  Contact page
                </Link>.
              </p>
            </section>
          </article>
        </div>
      </div>
    </PublicLayout>
  );
};
