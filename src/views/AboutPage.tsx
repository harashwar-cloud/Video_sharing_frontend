import React from 'react';
import { Link } from 'react-router-dom';
import {
  CheckCircle2,
  Globe,
  HardDrive,
  Lock,
  MessageSquare,
  ShieldCheck,
  Tv,
  Users,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { siteInfo } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';

export const AboutPage: React.FC = () => {
  usePageMetadata({
    title: 'About Movbee | Movbee',
    description:
      'Learn about Movbee, our purpose, synchronized watch-together architecture, privacy model, and collaborative browsing.',
  });

  const capabilities = [
    {
      icon: Tv,
      title: 'Frame-Accurate Watch Together',
      description:
        'Hosts manage play, pause, seek, and media switches while viewers automatically stay aligned against server timestamps.',
    },
    {
      icon: Globe,
      title: 'Isolated Shared Browser',
      description:
        'Launch collaborative web browsing or YouTube viewing inside the room with explicit host permission controls.',
    },
    {
      icon: HardDrive,
      title: 'Google Drive Streaming & Fallback',
      description:
        'Connect Google Drive read-only or import shared folder links with range-request seeking and preview fallback.',
    },
    {
      icon: ShieldCheck,
      title: 'In-Browser Local File Verification',
      description:
        'Verify local copies via SHA-256 checksums, duration, and file size without transferring large media files through the server.',
    },
    {
      icon: MessageSquare,
      title: 'Real-Time Room Chat & Presence',
      description:
        'Message participants live with image sharing, emoji reactions, typing status, and optional opt-in map coordinates.',
    },
    {
      icon: Lock,
      title: 'Room-Level Access Isolation',
      description:
        'Independent per-room Room Admin and Room Viewer permissions keep watch-room settings, passwords, and moderation scoped to each room.',
    },
  ];

  return (
    <PublicLayout>
      <div className="max-w-5xl mx-auto px-4 sm:px-6 py-12 sm:py-16 space-y-14">
        {/* Hero */}
        <header className="space-y-4 max-w-3xl pb-8 border-b border-[var(--mb-border-subtle)]">
          <p className="text-xs font-medium text-[var(--mb-accent-primary)]">About Movbee</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
            Synchronized group watching built for clarity, privacy, and control
          </h1>
          <p className="text-base text-[var(--mb-text-secondary)] leading-relaxed">
            Movbee combines shared media rooms, isolated browser streaming, real-time messaging,
            and verifiable local playback into one structured platform so distributed groups can watch
            together without countdown guesswork.
          </p>
        </header>

        {/* Purpose & Why Movbee Exists */}
        <section className="grid grid-cols-1 md:grid-cols-2 gap-8">
          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-[var(--mb-text-primary)]">Our Purpose</h2>
            <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
              Remote movie nights and collaborative media reviews usually fail in one of two ways:
              heavy screen-sharing streams degrade quality, or manual play/pause countdowns drift apart
              whenever one person buffers. Movbee coordinates timing cleanly on a shared clock so every
              viewer stays together while preserving source quality.
            </p>
          </div>

          <div className="space-y-3">
            <h2 className="text-xl font-semibold text-[var(--mb-text-primary)]">Why Movbee Exists</h2>
            <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
              Teams and friends often juggle separate chat apps, cloud folders, and video tools just to
              watch one clip together. Movbee gives every standard account full access to create and join rooms,
              with independent{' '}
              <strong className="text-[var(--mb-text-primary)] font-medium">Room Admin</strong> and{' '}
              <strong className="text-[var(--mb-text-primary)] font-medium">Room Viewer</strong> controls per
              room alongside{' '}
              <strong className="text-[var(--mb-text-primary)] font-medium">Movbee Team</strong> support operations.
            </p>
          </div>
        </section>

        {/* Main Platform Capabilities */}
        <section className="space-y-6">
          <div>
            <h2 className="text-xl font-semibold text-[var(--mb-text-primary)]">
              Main Platform Capabilities
            </h2>
            <p className="text-sm text-[var(--mb-text-muted)] mt-1">
              Core building blocks powering every Movbee workspace and watch room.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {capabilities.map(({ icon: Icon, title, description }) => (
              <article
                key={title}
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-2"
              >
                <Icon className="w-4 h-4 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-sm font-semibold text-[var(--mb-text-primary)]">{title}</h3>
                <p className="text-xs sm:text-sm text-[var(--mb-text-muted)] leading-relaxed">{description}</p>
              </article>
            ))}
          </div>
        </section>

        {/* Watch-Together Experience + Privacy & Security */}
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-6 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
              <Users className="w-4 h-4 text-[var(--mb-accent-primary)]" strokeWidth={1.75} aria-hidden="true" />
              Watch-Together Experience
            </div>
            <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
              Inside any room, participants can switch between synchronized video playback, Shared Browser
              tabs, and the dedicated YouTube workspace without re-joining. Hosts can delegate temporary Full Access
              to another room member or protect entry with a room password.
            </p>
          </div>

          <div className="lg:col-span-6 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-3">
            <div className="flex items-center gap-2 text-sm font-semibold text-[var(--mb-text-primary)]">
              <ShieldCheck className="w-4 h-4 text-[var(--mb-accent-control)]" strokeWidth={1.75} aria-hidden="true" />
              Privacy, Security &amp; Product Benefits
            </div>
            <ul className="space-y-2 text-sm text-[var(--mb-text-secondary)]">
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Authenticated JWT sessions with email OTP verification and optional Google Sign-In.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Uploaded and imported media stays scoped privately to its owner until chosen for a room.</span>
              </li>
              <li className="flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Location sharing is strictly opt-in via explicit browser permissions.</span>
              </li>
            </ul>
          </div>
        </section>

        {/* TMDB & Provider Attribution */}
        <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 max-w-2xl">
              <p className="text-xs font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                Metadata &amp; Streaming Data Attribution
              </p>
              <p className="text-sm text-[var(--mb-text-primary)] font-medium">
                This product uses the TMDB API but is not endorsed or certified by TMDB.
              </p>
              <p className="text-xs text-[var(--mb-text-muted)]">
                Streaming, rental, and purchase availability listings in Online Movies are powered by JustWatch via TMDB.
              </p>
            </div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)]">
              <svg
                viewBox="0 0 112 24"
                className="h-3.5 w-auto text-[var(--mb-text-secondary)]"
                role="img"
                aria-label="TMDB"
              >
                <rect x="0" y="4" width="32" height="16" rx="8" fill="currentColor" opacity="0.2" />
                <text
                  x="16"
                  y="15.5"
                  textAnchor="middle"
                  fontSize="9"
                  fontWeight="700"
                  fill="currentColor"
                  fontFamily="sans-serif"
                >
                  TMDB
                </text>
                <text
                  x="40"
                  y="15.5"
                  fontSize="10"
                  fontWeight="600"
                  fill="currentColor"
                  fontFamily="sans-serif"
                >
                  The Movie Database
                </text>
              </svg>
            </div>
          </div>
        </section>

        {/* Operator & Footer Actions */}
        <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1 text-sm">
            <p className="font-semibold text-[var(--mb-text-primary)]">
              Operated by <PlaceholderValue value={siteInfo.operatorName} />
            </p>
            <p className="text-xs text-[var(--mb-text-muted)]">
              Questions or legal inquiries? Review our Privacy Policy or get in touch with support.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <Link
              to="/contact"
              className="min-h-[38px] inline-flex items-center px-4 py-2 rounded-lg bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-xs font-medium transition-colors"
            >
              Contact Support
            </Link>
            <Link
              to="/privacy-policy"
              className="min-h-[38px] inline-flex items-center px-4 py-2 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-[var(--mb-text-primary)] text-xs font-medium transition-colors"
            >
              Privacy Policy
            </Link>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
