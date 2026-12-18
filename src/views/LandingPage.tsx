import React from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  ArrowRight,
  Check,
  Globe,
  HardDrive,
  Lock,
  MessageSquare,
  Play,
  ShieldCheck,
  Tv,
  Users,
} from 'lucide-react';
import { getToken } from '../services/api';
import { PublicLayout } from '../components/PublicLayout';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { Button } from '../components/ui';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();

  usePageMetadata({
    title: 'Movbee — Watch. Share. Connect.',
    description:
      'Synchronized video rooms, isolated collaborative browsing, Google Drive streaming, and real-time room chat in one calm workspace.',
  });

  const handlePrimaryAction = () => {
    navigate(getToken() ? '/dashboard' : '/register');
  };

  return (
    <PublicLayout>
      {/* Hero Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-12 pb-16 sm:pt-20 sm:pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
          {/* Left Typography & Actions */}
          <div className="lg:col-span-5 space-y-6">
            <div className="inline-flex items-center gap-2 text-xs font-medium text-[var(--mb-text-muted)]">
              <span className="h-2 w-2 rounded-full bg-[var(--mb-accent-primary)]" aria-hidden="true" />
              <span>Synchronized watching &amp; shared browsing</span>
            </div>

            <h1 className="text-3xl sm:text-5xl font-semibold tracking-tight text-[var(--mb-text-primary)] leading-[1.1]">
              Watch together without drifting apart
            </h1>

            <p className="text-base text-[var(--mb-text-secondary)] leading-relaxed max-w-lg">
              Movbee keeps every participant locked to the same frame, chat thread, and collaborative
              browser session — whether your video lives in the library, Google Drive, or local files.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Button variant="brand" size="lg" onClick={handlePrimaryAction}>
                {getToken() ? 'Open Workspace' : 'Start Watching'}
                <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
              </Button>
              <Link
                to="/about"
                className="min-h-[44px] inline-flex items-center px-4 py-2 text-sm font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)] transition-colors"
              >
                How Movbee works
              </Link>
            </div>

            <div className="pt-4 border-t border-[var(--mb-border-subtle)] grid grid-cols-3 gap-4 text-xs">
              <div>
                <p className="font-mono font-semibold text-[var(--mb-text-primary)] tabular-nums">6-char</p>
                <p className="text-[var(--mb-text-muted)] mt-0.5">Private room codes</p>
              </div>
              <div>
                <p className="font-mono font-semibold text-[var(--mb-text-primary)]">SHA-256</p>
                <p className="text-[var(--mb-text-muted)] mt-0.5">Local file match</p>
              </div>
              <div>
                <p className="font-mono font-semibold text-[var(--mb-text-primary)]">Isolated</p>
                <p className="text-[var(--mb-text-muted)] mt-0.5">Shared browser</p>
              </div>
            </div>
          </div>

          {/* Right: Realistic Cinema Workspace Product Mockup */}
          <div className="lg:col-span-7">
            <div
              aria-label="Movbee synchronized watch room preview"
              className="rounded-xl border border-[var(--mb-border-default)] bg-[#0f1117] text-[#f4f5f7] shadow-lg overflow-hidden"
            >
              {/* Mock Window Header */}
              <div className="h-10 px-4 border-b border-white/10 bg-[#14171e] flex items-center justify-between text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
                    <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                    Synced
                  </span>
                  <span className="text-white/40">/</span>
                  <span className="font-medium truncate">Friday Screening</span>
                  <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-white/8 text-[#9ca3b4]">
                    7NN7NP
                  </span>
                </div>
                <span className="inline-flex items-center gap-1.5 text-[11px] text-[#9ca3b4]">
                  <Users className="w-3.5 h-3.5" strokeWidth={1.75} aria-hidden="true" />
                  3 in room
                </span>
              </div>

              {/* Split Video Stage + Live Sidebar Preview */}
              <div className="grid grid-cols-1 md:grid-cols-12">
                <div className="md:col-span-8 p-4 space-y-3 border-b md:border-b-0 md:border-r border-white/10">
                  <div className="aspect-video rounded-lg bg-[#08090c] border border-white/10 flex flex-col justify-between p-4">
                    <div className="flex items-center justify-between text-[11px] text-[#9ca3b4]">
                      <span>Google Drive · Range seeking ready</span>
                      <span className="font-mono tabular-nums">1080p MP4</span>
                    </div>

                    <div className="flex items-center justify-center my-auto">
                      <span className="h-12 w-12 rounded-full bg-[#e11d48] text-white flex items-center justify-center">
                        <Play className="w-5 h-5 fill-white ml-0.5" aria-hidden="true" />
                      </span>
                    </div>

                    <div className="space-y-1.5">
                      <div className="h-1 w-full rounded-full bg-white/15 overflow-hidden">
                        <div className="h-full w-2/3 bg-[#e11d48]" />
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono text-[#9ca3b4] tabular-nums">
                        <span>42:18 / 01:04:10</span>
                        <span>Drift &lt; 40 ms</span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Live Chat & Readiness Preview */}
                <div className="md:col-span-4 p-3.5 bg-[#11131a] flex flex-col justify-between gap-3 text-xs">
                  <div className="space-y-2.5">
                    <p className="text-[11px] font-medium text-[#8a93a5]">Room Chat</p>
                    <div className="space-y-2">
                      <div className="rounded-lg bg-white/5 border border-white/8 p-2">
                        <p className="font-medium text-white">Maya · Host</p>
                        <p className="text-[#9ca3b4] mt-0.5">Range stream loaded for everyone</p>
                      </div>
                      <div className="rounded-lg bg-white/5 border border-white/8 p-2">
                        <p className="font-medium text-white">Rohan</p>
                        <p className="text-[#9ca3b4] mt-0.5">Audio and sync are sharp here</p>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/25 px-2.5 py-2 flex items-center justify-between text-[11px] text-emerald-300">
                    <span className="inline-flex items-center gap-1.5">
                      <Check className="w-3.5 h-3.5" strokeWidth={2} aria-hidden="true" />
                      3 / 3 Ready
                    </span>
                    <span className="font-mono">0 ms skew</span>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Core Architecture Capabilities */}
      <section className="border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-10">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
              Built around how people actually watch together
            </h2>
            <p className="text-sm text-[var(--mb-text-muted)]">
              Every media path — server uploads, Drive folders, local files, or remote browser sessions — shares the same room controls and permissions.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {[
              {
                icon: Tv,
                title: 'Authoritative Room Clock',
                copy: 'Hosts play, pause, and seek while viewers gently re-align on drift without interrupting everyone else.',
              },
              {
                icon: Globe,
                title: 'Collaborative Shared Browser',
                copy: 'Co-browse web media or YouTube in an isolated cloud browser tab with delegated host input control.',
              },
              {
                icon: HardDrive,
                title: 'Google Drive Streaming & Fallback',
                copy: 'Stream directly from connected Google Drive or public links with range seeking and automatic preview fallback.',
              },
              {
                icon: ShieldCheck,
                title: 'Private SHA-256 Local Sync',
                copy: 'Verify local files in-browser by checksum and duration without uploading large media files to the server.',
              },
              {
                icon: Lock,
                title: 'Room Passwords & Full Access',
                copy: 'Protect rooms with host-managed passwords and grant per-room playback control to trusted members.',
              },
              {
                icon: MessageSquare,
                title: 'Live Chat, Reactions & Viewer Map',
                copy: 'Stay connected with WebSocket room chat, typing status, reactions, and optional opt-in location markers.',
              },
            ].map(({ icon: Icon, title, copy }) => (
              <article
                key={title}
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-canvas)] p-5 space-y-2.5"
              >
                <Icon className="w-5 h-5 text-[var(--mb-text-secondary)]" strokeWidth={1.75} aria-hidden="true" />
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">{title}</h3>
                <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed">{copy}</p>
              </article>
            ))}
          </div>
        </div>
      </section>

      {/* Workflow Strip */}
      <section className="border-t border-[var(--mb-border-subtle)] py-16">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 space-y-8">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div>
              <h2 className="text-2xl font-semibold tracking-tight text-[var(--mb-text-primary)]">
                Three steps from setup to screening
              </h2>
              <p className="text-sm text-[var(--mb-text-muted)] mt-1">
                Sign in with email OTP or Google and launch a room in seconds.
              </p>
            </div>
            <Link
              to={getToken() ? '/dashboard' : '/register'}
              className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mb-accent-primary)] hover:underline"
            >
              Create free account
              <ArrowRight className="w-4 h-4" strokeWidth={1.75} aria-hidden="true" />
            </Link>
          </div>

          <ol className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {[
              {
                step: '01',
                title: 'Import or connect media',
                detail: 'Upload MP4/WebM videos, link public or authorized Google Drive folders, or select a local movie file.',
              },
              {
                step: '02',
                title: 'Share a 6-character code',
                detail: 'Open a public or password-protected room link. Invited viewers authenticate safely before joining.',
              },
              {
                step: '03',
                title: 'Stay locked on the same frame',
                detail: 'Control playback, delegate permissions, chat, or switch to Shared Browser without losing your room.',
              },
            ].map((item) => (
              <li
                key={item.step}
                className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-2"
              >
                <span className="font-mono text-xs font-semibold text-[var(--mb-text-muted)] tabular-nums">
                  {item.step}
                </span>
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">{item.title}</h3>
                <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed">{item.detail}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>
    </PublicLayout>
  );
};
