import React from 'react';
import { Link } from 'react-router-dom';
import { FileText } from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { siteInfo } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';

const TERMS_SECTIONS = [
  { id: 'acceptance', label: '1. Acceptance of Terms' },
  { id: 'responsibilities', label: '2. User Responsibilities' },
  { id: 'accounts', label: '3. Account Usage & Roles' },
  { id: 'uploading-sharing', label: '4. Video Uploading & Sharing' },
  { id: 'copyright', label: '5. Copyright & Intellectual Property' },
  { id: 'prohibited', label: '6. Prohibited Content & Activities' },
  { id: 'moderation', label: '7. Content Moderation & Removal' },
  { id: 'termination', label: '8. Account Suspension & Termination' },
  { id: 'liability', label: '9. Limitation of Liability' },
  { id: 'changes', label: '10. Changes to Terms & Contact' },
];

export const TermsPage: React.FC = () => {
  usePageMetadata({
    title: 'Terms and Conditions | SyncStream',
    description:
      'Review SyncStream Terms and Conditions covering user responsibilities, account roles, video uploads, copyright, prohibited conduct, moderation, and liability.',
  });

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-6 py-12 sm:py-16 space-y-10">
        {/* Document Header */}
        <header className="space-y-4">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-blue-500/10 border border-blue-500/20 text-blue-400 text-xs font-semibold">
            <FileText className="w-3.5 h-3.5" aria-hidden="true" />
            Platform Agreement
          </div>
          <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-white leading-tight">
            Terms and Conditions
          </h1>
          <p className="text-sm sm:text-base text-slate-300 leading-relaxed max-w-3xl">
            These Terms and Conditions govern your access to and use of the SyncStream video-sharing
            and synchronized watch-party platform operated by{' '}
            <PlaceholderValue value={siteInfo.operatorName} />.
          </p>
          <p className="text-xs sm:text-sm text-slate-400">
            Last Updated: <PlaceholderValue value={siteInfo.lastUpdated} />
          </p>
        </header>

        {/* Table of Contents */}
        <nav
          aria-label="Terms and Conditions sections"
          className="glass-panel rounded-2xl p-6 space-y-3"
        >
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-300">
            Contents
          </h2>
          <ul className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 text-sm">
            {TERMS_SECTIONS.map((section) => (
              <li key={section.id}>
                <a
                  href={`#${section.id}`}
                  className="text-blue-400 hover:text-blue-300 hover:underline underline-offset-4 inline-block py-0.5"
                >
                  {section.label}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        {/* Main Terms Body */}
        <article className="glass-panel rounded-3xl p-6 sm:p-10 space-y-10 text-sm sm:text-base text-slate-300 leading-relaxed">
          <section id="acceptance" aria-labelledby="acceptance-h" className="space-y-3 scroll-mt-24">
            <h2 id="acceptance-h" className="text-xl sm:text-2xl font-bold text-white">
              1. Acceptance of Terms
            </h2>
            <p>
              By accessing, browsing, registering for, or using SyncStream, you agree to be bound by
              these Terms and Conditions and our{' '}
              <Link
                to="/privacy-policy"
                className="text-blue-400 hover:text-blue-300 underline underline-offset-4"
              >
                Privacy Policy
              </Link>
              . If you do not agree to these Terms, you must not use the platform.
            </p>
          </section>

          <section
            id="responsibilities"
            aria-labelledby="responsibilities-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="responsibilities-h" className="text-xl sm:text-2xl font-bold text-white">
              2. User Responsibilities
            </h2>
            <p>When using SyncStream, you agree that you will:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>Comply with all applicable local, national, and international laws and regulations.</li>
              <li>Use watch rooms, chat, and media features respectfully and lawfully.</li>
              <li>Accept sole responsibility for all videos, links, messages, and images you upload or share.</li>
              <li>Respect room access controls and refrain from interfering with synchronization or server availability.</li>
            </ul>
          </section>

          <section
            id="accounts"
            aria-labelledby="accounts-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="accounts-h" className="text-xl sm:text-2xl font-bold text-white">
              3. Account Usage &amp; Roles
            </h2>
            <p>
              You must be at least <PlaceholderValue value={siteInfo.minimumAge} /> years old (or
              the minimum age required in your jurisdiction) to create a SyncStream account.
            </p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>
                <strong className="text-slate-100">Roles:</strong> SyncStream provides Viewer
                accounts (for joining rooms and participating in synchronized viewing and chat) and
                Host/Admin accounts (for uploading media, importing public Google Drive folders,
                creating rooms, and controlling playback).
              </li>
              <li>
                <strong className="text-slate-100">Credential Security:</strong> You are responsible
                for safeguarding your password and any active browser session tokens stored on your
                device, and for all activity conducted under your username.
              </li>
              <li>
                <strong className="text-slate-100">Accurate Registration:</strong> You must not
                impersonate another person or register usernames intended to mislead or harass others.
              </li>
            </ul>
          </section>

          <section
            id="uploading-sharing"
            aria-labelledby="uploading-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="uploading-h" className="text-xl sm:text-2xl font-bold text-white">
              4. Video Uploading &amp; Sharing
            </h2>
            <p>
              Host/Admin users may upload compatible video files (such as MP4 and WebM), import
              public Google Drive folders, or register local video metadata (file name, size,
              duration, resolution, and SHA-256 checksum) to synchronize locally held files across
              participants.
            </p>
            <p>
              By uploading or linking media on SyncStream, you represent and warrant that you own
              the content or hold all necessary licenses, permissions, and rights to stream, store,
              and share it with room participants. SyncStream acts as a technical platform for
              synchronized playback and does not claim ownership over user-uploaded media.
            </p>
          </section>

          <section
            id="copyright"
            aria-labelledby="copyright-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="copyright-h" className="text-xl sm:text-2xl font-bold text-white">
              5. Copyright &amp; Intellectual Property
            </h2>
            <p>
              All SyncStream branding, user interface designs, source code, and documentation belong
              to <PlaceholderValue value={siteInfo.operatorName} /> or its licensors and are
              protected by applicable intellectual property laws.
            </p>
            <p>
              We respect the intellectual property rights of creators and rights holders. Users are
              strictly prohibited from uploading, linking, or sharing copyrighted movies, shows, or
              media without authorization from the copyright owner. If you believe content accessible
              through SyncStream infringes your copyright, please submit a written notice identifying
              the work and the specific content to{' '}
              <PlaceholderValue value={siteInfo.copyrightEmail} asEmail />.
            </p>
          </section>

          <section
            id="prohibited"
            aria-labelledby="prohibited-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="prohibited-h" className="text-xl sm:text-2xl font-bold text-white">
              6. Prohibited Content &amp; Activities
            </h2>
            <p>You must not use SyncStream to upload, share, transmit, or facilitate:</p>
            <ul className="list-disc pl-6 space-y-1.5">
              <li>Content that infringes copyrights, trademarks, privacy, or other third-party rights.</li>
              <li>Unlawful, defamatory, hateful, harassing, abusive, or sexually explicit content.</li>
              <li>Malware, phishing links, harmful scripts, or deceptive image attachments in chat.</li>
              <li>Automated scraping, denial-of-service attacks, or attempts to bypass JWT authentication or room codes.</li>
              <li>Unauthorized commercial redistribution or re-broadcasting of platform streams.</li>
            </ul>
          </section>

          <section
            id="moderation"
            aria-labelledby="moderation-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="moderation-h" className="text-xl sm:text-2xl font-bold text-white">
              7. Content Moderation &amp; Removal
            </h2>
            <p>
              Room Hosts/Admins have real-time moderation controls within their rooms, including the
              ability to remove participants, change active media, end active sessions, and delete
              videos from their library. Platform administrators also reserve the right, without
              prior notice, to remove uploaded videos, disable Drive imports, or close rooms that
              violate these Terms, infringe third-party rights, or pose security risks.
            </p>
          </section>

          <section
            id="termination"
            aria-labelledby="termination-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="termination-h" className="text-xl sm:text-2xl font-bold text-white">
              8. Account Suspension &amp; Termination
            </h2>
            <p>
              We may suspend or permanently terminate your access to SyncStream at our discretion if
              we determine that you have violated these Terms, engaged in repeated copyright
              infringement, or abused platform infrastructure. You may stop using the service at any
              time and may request account removal by contacting{' '}
              <PlaceholderValue value={siteInfo.supportEmail} asEmail />.
            </p>
          </section>

          <section
            id="liability"
            aria-labelledby="liability-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="liability-h" className="text-xl sm:text-2xl font-bold text-white">
              9. Disclaimer of Warranties &amp; Limitation of Liability
            </h2>
            <p>
              SyncStream is provided on an &ldquo;as is&rdquo; and &ldquo;as available&rdquo; basis.
              We do not warrant that synchronized playback, WebSocket connections, third-party
              Google Drive streams, or map services will be uninterrupted, error-free, or compatible
              with every device or media codec.
            </p>
            <p>
              To the fullest extent permitted by applicable law,{' '}
              <PlaceholderValue value={siteInfo.operatorName} /> shall not be liable for any
              indirect, incidental, special, consequential, or punitive damages, or for loss of data,
              profits, or media resulting from your use of or inability to use the platform, or from
              user-generated content shared by participants.
            </p>
          </section>

          <section
            id="changes"
            aria-labelledby="changes-h"
            className="space-y-3 scroll-mt-24 pt-6 border-t border-slate-800/80"
          >
            <h2 id="changes-h" className="text-xl sm:text-2xl font-bold text-white">
              10. Changes to Terms, Governing Law &amp; Contact
            </h2>
            <p>
              These Terms are governed by the laws of{' '}
              <PlaceholderValue value={siteInfo.jurisdiction} />, without regard to conflict-of-law
              principles. We may revise these Terms periodically by updating this page and changing
              the &ldquo;Last Updated&rdquo; date above. Continued use of SyncStream after changes
              take effect constitutes acceptance of the revised Terms.
            </p>
            <p>
              Questions about these Terms may be directed to{' '}
              <PlaceholderValue value={siteInfo.supportEmail} asEmail /> or submitted through our{' '}
              <Link
                to="/contact"
                className="text-blue-400 hover:text-blue-300 underline underline-offset-4"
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
