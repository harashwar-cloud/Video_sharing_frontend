import React from 'react';
import { Link } from 'react-router-dom';
import { ShieldCheck, Info } from 'lucide-react';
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
  { id: 'adsense', label: '6. Google AdSense & Advertising (Planned)' },
  { id: 'security-retention', label: '7. Data Protection & Retention' },
  { id: 'user-rights', label: '8. Your Rights & Choices' },
  { id: 'changes-contact', label: '9. Changes & Contact Information' },
];

export const PrivacyPolicyPage: React.FC = () => {
  usePageMetadata({
    title: 'Privacy Policy | Movbee',
    description:
      'Read the Movbee Privacy Policy detailing account data, uploaded videos, local file verification, browser storage, third-party services, and planned Google AdSense disclosures.',
  });

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-6 py-12 sm:py-16 space-y-10">
        {/* Document Header */}
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[var(--mb-accent-soft)] border border-[var(--mb-accent-control)]/25 text-[var(--mb-accent-control)] text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            Legal &amp; Privacy
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--mb-text-primary)] leading-tight">
            Privacy Policy
          </h1>
          <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed max-w-3xl">
            This Privacy Policy explains how <PlaceholderValue value={siteInfo.operatorName} />{' '}
            (&ldquo;we,&rdquo; &ldquo;our,&rdquo; or &ldquo;us&rdquo;) collects, uses, stores, and
            protects information when you access or use the Movbee web platform.
          </p>
          <p className="text-xs sm:text-sm text-[var(--mb-text-muted)]">
            Last Updated: <PlaceholderValue value={siteInfo.lastUpdated} />
          </p>
        </header>

        {/* AdSense Status Transparency Callout */}
        <div
          role="note"
          className="p-5 rounded-2xl bg-blue-500/10 border border-blue-500/25 flex items-start gap-3 text-sm text-[var(--mb-text-secondary)]"
        >
          <Info className="w-5 h-5 text-blue-500 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong className="text-[var(--mb-text-primary)]">Current Advertising Status:</strong> Google AdSense is{' '}
            <strong className="text-[var(--mb-text-primary)]">not currently integrated or active</strong> on
            Movbee. Section 6 below clearly separates our current platform behavior from
            planned advertising practices should Google AdSense be enabled in the future.
          </p>
        </div>

        {/* Table of Contents */}
        <nav
          aria-label="Privacy Policy sections"
          className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-2xl p-6 space-y-3"
        >
          <h2 className="text-sm font-semibold uppercase tracking-wider text-[var(--mb-text-secondary)]">
            Contents
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
            {POLICY_SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-[var(--mb-accent-control)] hover:opacity-80 hover:underline underline-offset-4 inline-block py-0.5"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* Main Policy Body */}
        <article className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-10 space-y-10 text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
          <section id="overview" aria-labelledby="overview-h" className="space-y-3 scroll-mt-24">
            <h2 id="overview-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              1. Overview &amp; Operator
            </h2>
            <p>
              Movbee is a synchronized video-sharing and co-watching web application hosted on
              Vercel that connects to a backend API and WebSocket server. This policy applies to
              all public pages, authentication screens, dashboards, and watch rooms operated under
              Movbee by <PlaceholderValue value={siteInfo.operatorName} />.
            </p>
          </section>

          <section
            id="information-collected"
            aria-labelledby="collected-h"
            className="space-y-5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="collected-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              2. Information We Collect
            </h2>

            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2.1 Account and Authentication Information
              </h3>
              <p>
                When you register or sign in to Movbee, we collect the credentials and role
                selection you submit:
              </p>
              <ul className="list-disc pl-6 space-y-1.5">
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Username and Password:</strong> Sent to the
                  authentication backend to create your account and verify login requests.
                </li>
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Account Role:</strong> Whether you register as
                  a Viewer (<code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">ROLE_VIEWER</code>) or
                  Host/Admin (<code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">ROLE_ADMIN</code>).
                </li>
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Session Tokens:</strong> Upon login, the
                  backend issues a JSON Web Token (JWT) which, along with your username and role, is
                  stored in your browser&apos;s <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">localStorage</code>{' '}
                  to authenticate API and WebSocket requests.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2.2 Uploaded Videos and User-Generated Content
              </h3>
              <p>
                Depending on how you use watch rooms and the media dashboard, Movbee processes:
              </p>
              <ul className="list-disc pl-6 space-y-1.5">
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Uploaded Media Files:</strong> Video files
                  uploaded by Host/Admin accounts along with the title, description, file size, and
                  content type provided.
                </li>
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Google Drive Folder Imports:</strong> Public
                  Google Drive folder URLs submitted by hosts to list and stream compatible video
                  files in watch rooms.
                </li>
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Local Video Metadata &amp; Checksums:</strong>{' '}
                  When a host uses local file sync mode, the browser extracts the file name, size,
                  duration, resolution, and a SHA-256 checksum and sends that metadata to the
                  server so viewers&apos; local copies can be verified client-side without uploading
                  the local video file itself.
                </li>
                <li>
                  <strong className="text-[var(--mb-text-primary)]">Watch Room &amp; Chat Content:</strong> Room
                  names, room access codes, text chat messages, emoji reactions, typing indicators,
                  and images shared inside watch room chat.
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2.3 Optional Geolocation Data
              </h3>
              <p>
                Inside a watch room, the application may request browser geolocation permission to
                display participants on an interactive Leaflet map. Location sharing occurs only if
                you grant browser permission (or opt into a preset test location) and transmits
                latitude, longitude, username, and update timestamps to the active room.
              </p>
            </div>

            <div className="space-y-2">
              <h3 className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2.4 Technical and Session Analytics Data
              </h3>
              <p>
                While participating in a room, the platform exchanges playback synchronization
                timestamps, viewer buffering readiness status, active/peak participant counts, and
                connection latency measurements to keep playback aligned and display room metrics.
              </p>
            </div>
          </section>

          <section
            id="how-we-use"
            aria-labelledby="use-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="use-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              3. How We Use Information
            </h2>
            <p>We use the information described above solely to operate and maintain Movbee:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>To register accounts, authenticate users, and enforce Viewer vs. Host/Admin permissions.</li>
              <li>To host, stream, or verify video files and synchronize playback state across participants.</li>
              <li>To deliver real-time room chat messages, participant rosters, and optional map markers.</li>
              <li>To monitor room performance, playback status, and connection latency.</li>
              <li>To enforce our Terms and Conditions, moderate rooms, and respond to support or legal requests.</li>
            </ul>
          </section>

          <section
            id="cookies-storage"
            aria-labelledby="cookies-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="cookies-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              4. Cookies, Local Storage &amp; Similar Technologies
            </h2>
            <p>
              <strong className="text-[var(--mb-text-primary)]">Current Behavior:</strong> Movbee currently
              uses browser <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">localStorage</code>{' '}
              (storing <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">token</code>,{' '}
              <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">username</code>, and{' '}
              <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">role</code>) to keep you signed in
              across page reloads. Movbee does not currently set its own advertising or
              cross-site tracking cookies.
            </p>
            <p>
              You can clear <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">localStorage</code>{' '}
              and cookies at any time through your browser settings or by logging out of your
              Movbee account. Note that clearing authentication storage will sign you out.
            </p>
          </section>

          <section
            id="third-party"
            aria-labelledby="third-party-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="third-party-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              5. Third-Party Services
            </h2>
            <p>
              Movbee relies on third-party infrastructure and libraries that may receive
              standard network request data (such as your IP address and browser user agent) when
              you load pages or use specific features:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>
                <strong className="text-[var(--mb-text-primary)]">Vercel:</strong> Static frontend hosting and HTTP
                request delivery.
              </li>
              <li>
                <strong className="text-[var(--mb-text-primary)]">Backend API &amp; WebSocket Host:</strong>{' '}
                Processes authentication, video uploads, room management, and WebSocket STOMP
                messaging.
              </li>
              <li>
                <strong className="text-[var(--mb-text-primary)]">Google Fonts:</strong> Loads the Inter typeface
                referenced in the application stylesheet.
              </li>
              <li>
                <strong className="text-[var(--mb-text-primary)]">OpenStreetMap / Leaflet Tile Servers:</strong>{' '}
                Provides map tiles when you open the Geospatial Viewer Map tab inside a watch room.
              </li>
              <li>
                <strong className="text-[var(--mb-text-primary)]">Google Drive (Host-Initiated):</strong> Used
                only when a Host/Admin imports a public Google Drive folder URL into the library.
              </li>
            </ul>
          </section>

          <section
            id="adsense"
            aria-labelledby="adsense-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="adsense-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              6. Google AdSense &amp; Advertising Cookies (Planned Integration)
            </h2>
            <p>
              <strong className="text-[var(--mb-text-primary)]">Current State:</strong> Google AdSense scripts and
              third-party advertising cookies are{' '}
              <strong className="text-[var(--mb-text-primary)]">not currently deployed</strong> on Movbee.
            </p>
            <p>
              <strong className="text-[var(--mb-text-primary)]">Planned Advertising Integration:</strong> We plan
              to apply for and integrate Google AdSense to help support the hosting and operation of
              Movbee. If and when Google AdSense is activated on this site:
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>
                Third-party vendors, including Google, may use cookies (such as Google&apos;s
                advertising cookies) to serve ads based on a user&apos;s prior visits to Movbee
                or other websites.
              </li>
              <li>
                Google&apos;s use of advertising cookies enables it and its partners to serve ads to
                users based on their visit to Movbee and/or other sites on the Internet.
              </li>
              <li>
                Users may opt out of personalized advertising by visiting{' '}
                <a
                  href="https://adssettings.google.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4"
                >
                  Google Ads Settings
                </a>
                , or opt out of a third-party vendor&apos;s use of cookies for personalized
                advertising by visiting{' '}
                <a
                  href="https://www.aboutads.info/choices/"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4"
                >
                  aboutads.info
                </a>
                .
              </li>
              <li>
                Where required by applicable privacy laws (such as in the EEA, UK, or Switzerland),
                a cookie/consent notice will be presented before non-essential advertising cookies
                are set.
              </li>
            </ul>
          </section>

          <section
            id="security-retention"
            aria-labelledby="security-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="security-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              7. Data Protection &amp; Retention
            </h2>
            <p>
              Production communications between your browser, the frontend host, and the backend
              API/WebSocket server are designed to use encrypted HTTPS and WSS transport, with
              authenticated actions guarded by JWT bearer tokens. Local files selected in local
              synchronization mode remain on your device and are verified in-browser.
            </p>
            <p>
              No method of electronic transmission or storage is completely immune from risk;
              therefore, while we apply standard security practices, we cannot guarantee absolute
              security. Uploaded videos, chat history, and account records are retained until
              deleted by a Host/Admin, ended with a session, or removed upon valid deletion request
              subject to operational and legal requirements.
            </p>
          </section>

          <section
            id="user-rights"
            aria-labelledby="rights-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="rights-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              8. Your Rights &amp; Choices
            </h2>
            <p>Depending on your jurisdiction, you may have the right to:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>Request access to or deletion of account data and uploaded content associated with your username.</li>
              <li>Deny or revoke browser geolocation access at any time via your browser site settings.</li>
              <li>Sign out and clear browser <code className="font-mono text-xs text-[var(--mb-text-primary)] bg-[var(--mb-bg-elevated)] px-1 py-0.5 rounded">localStorage</code> to remove local session tokens.</li>
              <li>Delete videos you uploaded (for Host/Admin accounts) directly from the Dashboard.</li>
            </ul>
          </section>

          <section
            id="changes-contact"
            aria-labelledby="contact-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]"
          >
            <h2 id="contact-h" className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
              9. Changes to This Policy &amp; Contact Information
            </h2>
            <p>
              We may update this Privacy Policy from time to time to reflect changes in platform
              features, legal requirements, or the activation of advertising services such as Google
              AdSense. Updates will be posted on this page with a revised &ldquo;Last Updated&rdquo;
              date.
            </p>
            <p>
              For privacy questions or data requests, contact{' '}
              <PlaceholderValue value={siteInfo.operatorName} /> at{' '}
              <PlaceholderValue value={siteInfo.privacyEmail} asEmail /> (Jurisdiction:{' '}
              <PlaceholderValue value={siteInfo.jurisdiction} />), or visit our{' '}
              <Link
                to="/contact"
                className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4"
              >
                Contact Us
              </Link>{' '}
              page.
            </p>
          </section>
        </article>
      </div>
    </PublicLayout>
  );
};
