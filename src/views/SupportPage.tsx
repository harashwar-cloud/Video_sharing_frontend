import React, { useMemo, useState } from 'react';
import { ChevronDown, Mail, Search, ShieldCheck, Wifi } from 'lucide-react';
import { Link } from 'react-router-dom';
import { PublicLayout } from '../components/PublicLayout';
import { usePageMetadata } from '../hooks/usePageMetadata';

type SupportArticle = {
  category: string;
  question: string;
  answer: string;
};

const SUPPORT_ARTICLES: SupportArticle[] = [
  {
    category: 'Account & authentication',
    question: 'How do I create or verify my account?',
    answer:
      'Create an account with your email, username, and password. Movbee sends a 6-digit verification PIN before activating email login. Google Sign-In is separate from Google Drive authorization.',
  },
  {
    category: 'Uploading videos',
    question: 'Which videos can I upload?',
    answer:
      'Hosts can upload MP4, WebM, OGG, MOV, M4V, and MKV files through Import Source. Files are validated before transfer and show live progress.',
  },
  {
    category: 'Google Drive integration',
    question: 'Why can a Drive video fall back to Google Drive Preview?',
    answer:
      'Some codecs or Drive files do not expose byte-range streams in every browser. Movbee uses direct streaming where supported and switches to Google Drive Preview fallback automatically when needed.',
  },
  {
    category: 'Creating watch rooms',
    question: 'Who can control playback in a room?',
    answer:
      'The room creator and participants granted Full Access can play, pause, seek, restart, and change media. Standard viewers watch in sync and participate via chat and reactions.',
  },
  {
    category: 'Joining private rooms',
    question: 'What should I do when a room asks for a password?',
    answer:
      'Enter the 6-character room code and the password shared by the host. Only the room creator bypasses a room password automatically.',
  },
  {
    category: 'Video synchronization',
    question: 'Why does playback occasionally make small speed adjustments?',
    answer:
      'Movbee compares client time against server room timestamps. Minor drift uses a subtle rate nudge; larger offsets perform a direct seek without pausing the room.',
  },
  {
    category: 'Shared browser',
    question: 'How does Shared Browser work?',
    answer:
      'Shared Browser runs an isolated cloud browser session streamed over WebSockets inside the room. Hosts control URL navigation and can delegate input to another participant.',
  },
  {
    category: 'Privacy & security',
    question: 'How is location sharing handled?',
    answer:
      'Location sharing inside a room map is strictly opt-in via browser permissions. You can disable location sharing at any time without leaving the room.',
  },
];

const CATEGORIES = ['All topics', ...Array.from(new Set(SUPPORT_ARTICLES.map((item) => item.category)))];

export const SupportPage: React.FC = () => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All topics');
  const [openQuestion, setOpenQuestion] = useState<string | null>(SUPPORT_ARTICLES[0].question);

  usePageMetadata({
    title: 'Help & Support | Movbee',
    description: 'Practical guides for Movbee accounts, watch rooms, synchronized playback, uploads, and Google Drive.',
  });

  const visibleArticles = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    return SUPPORT_ARTICLES.filter((article) => {
      const matchesCategory = category === 'All topics' || article.category === category;
      const matchesQuery =
        !normalized ||
        `${article.category} ${article.question} ${article.answer}`.toLowerCase().includes(normalized);
      return matchesCategory && matchesQuery;
    });
  }, [category, query]);

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-10">
        <header className="space-y-4 pb-8 border-b border-[var(--mb-border-subtle)] max-w-3xl">
          <p className="text-xs font-medium text-[var(--mb-accent-primary)]">Help &amp; Support</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
            Answers for rooms, sync, uploads &amp; Drive
          </h1>
          <label className="relative block max-w-xl pt-1">
            <span className="sr-only">Search help articles</span>
            <Search
              className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--mb-text-placeholder)]"
              strokeWidth={1.75}
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search help articles"
              className="h-10 w-full rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] pl-10 pr-4 text-sm text-[var(--mb-text-primary)] placeholder-[var(--mb-text-placeholder)] outline-none focus:border-[var(--mb-accent-control)]"
            />
          </label>
        </header>

        <section aria-labelledby="support-topics-heading" className="space-y-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <h2 id="support-topics-heading" className="text-lg font-semibold text-[var(--mb-text-primary)]">
              Troubleshooting &amp; Documentation
            </h2>
            <div className="flex flex-wrap gap-1.5" aria-label="Support categories">
              {CATEGORIES.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setCategory(item)}
                  className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                    category === item
                      ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-brand-soft)] text-[var(--mb-accent-primary)]'
                      : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  {item}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] divide-y divide-[var(--mb-border-subtle)]">
            {visibleArticles.map((article) => {
              const isOpen = openQuestion === article.question;
              return (
                <article key={article.question}>
                  <button
                    type="button"
                    aria-expanded={isOpen}
                    onClick={() => setOpenQuestion(isOpen ? null : article.question)}
                    className="flex min-h-[56px] w-full items-center justify-between gap-4 px-5 py-3.5 text-left hover:bg-[var(--mb-bg-elevated)]/40 transition-colors"
                  >
                    <div>
                      <span className="block text-[11px] font-medium text-[var(--mb-text-muted)]">
                        {article.category}
                      </span>
                      <span className="mt-0.5 block text-sm font-medium text-[var(--mb-text-primary)]">
                        {article.question}
                      </span>
                    </div>
                    <ChevronDown
                      className={`h-4 w-4 shrink-0 text-[var(--mb-text-muted)] transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <p className="px-5 pb-4 text-sm leading-relaxed text-[var(--mb-text-secondary)]">
                      {article.answer}
                    </p>
                  )}
                </article>
              );
            })}
            {visibleArticles.length === 0 && (
              <div className="px-6 py-10 text-center">
                <p className="text-sm font-medium text-[var(--mb-text-primary)]">No matching articles found.</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery('');
                    setCategory('All topics');
                  }}
                  className="mt-2 text-xs font-medium text-[var(--mb-accent-control)] hover:underline"
                >
                  Clear filters
                </button>
              </div>
            )}
          </div>
        </section>

        <section className="grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5">
            <Wifi className="h-4 w-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-[var(--mb-text-primary)]">Playback recovery</h2>
            <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[var(--mb-text-muted)]">
              Retry the stream or switch to Google Drive Preview if a specific file format cannot stream natively.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5">
            <ShieldCheck className="h-4 w-4 text-[var(--mb-status-success)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-[var(--mb-text-primary)]">Privacy &amp; data</h2>
            <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[var(--mb-text-muted)]">
              Read the{' '}
              <Link to="/privacy-policy" className="font-medium text-[var(--mb-accent-control)] hover:underline">
                Privacy Policy
              </Link>{' '}
              for details on storage, permissions, and Google Drive scopes.
            </p>
          </div>
          <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5">
            <Mail className="h-4 w-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
            <h2 className="mt-3 text-sm font-semibold text-[var(--mb-text-primary)]">Direct support</h2>
            <p className="mt-1 text-xs sm:text-sm leading-relaxed text-[var(--mb-text-muted)]">
              Prepare an inquiry or email our team via the{' '}
              <Link to="/contact" className="font-medium text-[var(--mb-accent-control)] hover:underline">
                Contact page
              </Link>
              .
            </p>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
