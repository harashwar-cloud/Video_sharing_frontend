import React from 'react';
import { Link } from 'react-router-dom';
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
  { id: 'prohibited', label: '6. Prohibited Content' },
  { id: 'moderation', label: '7. Moderation & Room Controls' },
  { id: 'termination', label: '8. Account Suspension' },
  { id: 'liability', label: '9. Limitation of Liability' },
  { id: 'changes', label: '10. Governing Law & Contact' },
];

export const TermsPage: React.FC = () => {
  usePageMetadata({
    title: 'Terms and Conditions | Movbee',
    description:
      'Movbee Terms and Conditions covering user responsibilities, roles, media uploads, copyright, moderation, and liability.',
  });

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <header className="space-y-3 max-w-3xl pb-6 border-b border-[var(--mb-border-subtle)]">
          <p className="text-xs font-medium text-[var(--mb-accent-primary)]">Platform Agreement</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
            Terms and Conditions
          </h1>
          <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
            These Terms govern your access to and use of Movbee, operated by{' '}
            <PlaceholderValue value={siteInfo.operatorName} />.
          </p>
          <p className="text-xs text-[var(--mb-text-muted)]">
            Last Updated: <PlaceholderValue value={siteInfo.lastUpdated} />
          </p>
        </header>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
          <nav
            aria-label="Terms and Conditions sections"
            className="lg:col-span-4 lg:sticky lg:top-20 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 space-y-2"
          >
            <p className="text-xs font-semibold text-[var(--mb-text-primary)]">On this page</p>
            <ul className="space-y-1 text-xs">
              {TERMS_SECTIONS.map((section) => (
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

          <article className="lg:col-span-8 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 space-y-8 text-sm text-[var(--mb-text-secondary)] leading-relaxed">
            <section id="acceptance" aria-labelledby="acceptance-h" className="space-y-2.5 scroll-mt-24">
              <h2 id="acceptance-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                1. Acceptance of Terms
              </h2>
              <p>
                By creating an account or accessing Movbee, you agree to these Terms and our{' '}
                <Link to="/privacy-policy" className="text-[var(--mb-accent-control)] hover:underline">
                  Privacy Policy
                </Link>. If you do not agree, do not use the service.
              </p>
            </section>

            <section id="responsibilities" aria-labelledby="responsibilities-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="responsibilities-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                2. User Responsibilities
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Comply with all applicable local and international laws.</li>
                <li>Use watch rooms, chat, and shared browsing respectfully and lawfully.</li>
                <li>Accept responsibility for all media, links, and messages you submit.</li>
              </ul>
            </section>

            <section id="accounts" aria-labelledby="accounts-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="accounts-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                3. Account Usage &amp; Roles
              </h2>
              <p>
                Users must be at least <PlaceholderValue value={siteInfo.minimumAge} /> years old. Every registered Movbee user may import media, create watch rooms (becoming Room Admin for that room), or join existing rooms (becoming Room Viewer); you are responsible for keeping your credentials secure.
              </p>
            </section>

            <section id="uploading-sharing" aria-labelledby="uploading-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="uploading-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                4. Video Uploading &amp; Sharing
              </h2>
              <p>
                By uploading videos or linking Google Drive media, you warrant that you hold all necessary rights and permissions to share that content with room participants. Movbee does not claim ownership over user-uploaded media.
              </p>
            </section>

            <section id="copyright" aria-labelledby="copyright-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="copyright-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                5. Copyright &amp; Intellectual Property
              </h2>
              <p>
                Infringement notices or takedown inquiries should be directed to{' '}
                <PlaceholderValue value={siteInfo.copyrightEmail} asEmail /> with sufficient details identifying the material in question.
              </p>
            </section>

            <section id="prohibited" aria-labelledby="prohibited-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="prohibited-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                6. Prohibited Content &amp; Activities
              </h2>
              <ul className="list-disc pl-5 space-y-1.5">
                <li>Unauthorized copyrighted streams or pirated media distribution.</li>
                <li>Malware, harmful scripts, phishing, harassment, or abusive conduct.</li>
                <li>Bypassing authentication checks, room passwords, or rate controls.</li>
              </ul>
            </section>

            <section id="moderation" aria-labelledby="moderation-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="moderation-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                7. Content Moderation &amp; Room Controls
              </h2>
              <p>
                Room Creators control member entry, playback permissions, password locks, and session termination. Platform administrators reserve the right to remove infringing media or close abusive rooms.
              </p>
            </section>

            <section id="termination" aria-labelledby="termination-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="termination-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                8. Account Suspension
              </h2>
              <p>
                Accounts violating these Terms may be suspended or closed. Contact{' '}
                <PlaceholderValue value={siteInfo.supportEmail} asEmail /> to request voluntary account closure.
              </p>
            </section>

            <section id="liability" aria-labelledby="liability-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="liability-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                9. Limitation of Liability
              </h2>
              <p>
                Movbee is provided &ldquo;as is&rdquo; without warranties regarding uninterrupted third-party streams, network availability, or codec compatibility. To the maximum extent permitted by law, <PlaceholderValue value={siteInfo.operatorName} /> is not liable for indirect or consequential damages.
              </p>
            </section>

            <section id="changes" aria-labelledby="changes-h" className="space-y-2.5 scroll-mt-24 pt-6 border-t border-[var(--mb-border-subtle)]">
              <h2 id="changes-h" className="text-lg font-semibold text-[var(--mb-text-primary)]">
                10. Governing Law &amp; Contact
              </h2>
              <p>
                Governed by the laws of <PlaceholderValue value={siteInfo.jurisdiction} />. Questions may be sent to{' '}
                <PlaceholderValue value={siteInfo.supportEmail} asEmail /> or via our{' '}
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
