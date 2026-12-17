import React from 'react';
import { Link } from 'react-router-dom';
import {
  Tv,
  Zap,
  MessageSquare,
  MapPin,
  BarChart,
  Shield,
  Film,
  Users,
  CheckCircle2,
  ArrowRight,
} from 'lucide-react';
import { PublicLayout } from '../components/PublicLayout';
import { PlaceholderValue } from '../components/PlaceholderValue';
import { siteInfo } from '../config/siteInfo';
import { usePageMetadata } from '../hooks/usePageMetadata';

const PLATFORM_FEATURES = [
  {
    icon: <Tv className="w-6 h-6 text-blue-500" aria-hidden="true" />,
    title: 'Host-Controlled Playback Sync',
    description:
      'Room hosts (Admin accounts) control play, pause, seek, and video selection. Connected participants receive frame synchronization events in real time.',
  },
  {
    icon: <Zap className="w-6 h-6 text-purple-500" aria-hidden="true" />,
    title: 'Real-Time WebSocket Messaging',
    description:
      'Built around STOMP over WebSockets with a FastAPI and MongoDB backend paired with a React frontend to coordinate room state, participant lists, and playback actions.',
  },
  {
    icon: <Film className="w-6 h-6 text-indigo-500" aria-hidden="true" />,
    title: 'Flexible Media & Local File Verification',
    description:
      'Supports server-hosted library uploads, public Google Drive folder imports, and local file synchronization verified via file name, size, duration, and SHA-256 checksums.',
  },
  {
    icon: <MessageSquare className="w-6 h-6 text-emerald-500" aria-hidden="true" />,
    title: 'Live Room Chat & Image Sharing',
    description:
      'Participants can exchange text messages, emoji reactions, typing indicators, and image attachments inside each watch room alongside chat history.',
  },
  {
    icon: <MapPin className="w-6 h-6 text-pink-500" aria-hidden="true" />,
    title: 'Opt-In Geospatial Viewer Map',
    description:
      'With explicit browser geolocation permission (or optional test preset locations), room members can display approximate coordinates on an interactive Leaflet map.',
  },
  {
    icon: <BarChart className="w-6 h-6 text-amber-500" aria-hidden="true" />,
    title: 'Room Analytics & Host Moderation',
    description:
      'Displays live active viewer counts, peak room attendance, average latency, playback status, and host moderation tools including participant removal.',
  },
];

const WORKFLOW_STEPS = [
  {
    step: '01',
    title: 'Create an Account & Choose a Role',
    description:
      'Register as a Viewer to join watch rooms using a 6-character access code, or as a Host/Admin to upload media, import public Google Drive folders, and create rooms.',
  },
  {
    step: '02',
    title: 'Select or Verify Your Video Source',
    description:
      'Hosts pick a video from the dashboard library or select a local video file. For local sync sessions, viewer files are verified client-side against metadata and SHA-256 checksums.',
  },
  {
    step: '03',
    title: 'Watch, Chat & Sync Together',
    description:
      'Once participants are ready, playback stays aligned across screens while everyone interacts in real-time chat and views live room status.',
  },
];

export const AboutPage: React.FC = () => {
  usePageMetadata({
    title: 'About Us | Movbee',
    description:
      'Learn what Movbee is, its purpose as a synchronized video-sharing and co-watching platform, and the core features powering real-time watch rooms.',
  });

  return (
    <PublicLayout>
      <div className="max-w-6xl mx-auto px-6 py-12 sm:py-16 space-y-16">
        {/* Hero / Overview */}
        <article aria-labelledby="about-heading" className="space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#e11d48]/12 border border-[#e11d48]/30 text-[#e11d48] text-xs font-semibold">
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            About Movbee
          </div>

          <h1
            id="about-heading"
            className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[var(--mb-text-primary)] leading-tight max-w-3xl"
          >
            Synchronized Video Sharing Built for{' '}
            <span className="text-[#e11d48]">
              Shared Watch Experiences
            </span>
          </h1>

          <p className="text-base sm:text-lg text-[var(--mb-text-secondary)] leading-relaxed max-w-3xl">
            Movbee is a web-based video-sharing and co-watching platform designed to help hosts
            and viewers watch video content together in real time. Instead of manually counting down
            to press play across separate devices, Movbee coordinates playback state through a
            central host room so every connected participant stays aligned.
          </p>
        </article>

        {/* Purpose Section */}
        <section
          aria-labelledby="purpose-heading"
          className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-3xl p-6 sm:p-10 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start"
        >
          <div className="lg:col-span-7 space-y-4">
            <h2 id="purpose-heading" className="text-2xl font-bold text-[var(--mb-text-primary)]">
              Our Purpose
            </h2>
            <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
              Watching videos together remotely often suffers from playback drift, buffering delays,
              and fragmented communication across separate chat apps. Movbee brings playback
              coordination, media preparation, live room chat, and session visibility into one
              streamlined web interface.
            </p>
            <p className="text-sm sm:text-base text-[var(--mb-text-secondary)] leading-relaxed">
              The platform is structured around clear roles: <strong className="text-[var(--mb-text-primary)]">Room Hosts (Admin accounts)</strong>{' '}
              upload or link videos, create invite-only rooms with 6-character room codes, and
              manage room playback and participant access; <strong className="text-[var(--mb-text-primary)]">Viewers</strong> join rooms, confirm
              playback readiness, and participate in synchronized viewing and discussion; and internal <strong className="text-[var(--mb-text-primary)]">Movbee Team</strong>{' '}
              administrators manage platform-wide accounts.
            </p>
          </div>

          <div className="lg:col-span-5 bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-default)] rounded-2xl p-6 space-y-4">
            <h3 className="text-sm font-semibold text-[var(--mb-accent-control)] flex items-center gap-2">
              <Shield className="w-4 h-4" aria-hidden="true" />
              Platform Principles
            </h3>
            <ul className="space-y-3 text-sm text-[var(--mb-text-secondary)]">
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Authenticated JWT sessions separating Viewers, Room Hosts, and Movbee internal team administrators.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Local video files stay on your device when using local file verification mode.</span>
              </li>
              <li className="flex items-start gap-2.5">
                <CheckCircle2 className="w-4 h-4 text-[var(--mb-status-success)] shrink-0 mt-0.5" aria-hidden="true" />
                <span>Location sharing in watch rooms is strictly opt-in via browser permissions.</span>
              </li>
            </ul>
          </div>
        </section>

        {/* Key Features */}
        <section aria-labelledby="features-heading" className="space-y-8">
          <div className="space-y-2">
            <h2 id="features-heading" className="text-2xl sm:text-3xl font-bold text-[var(--mb-text-primary)]">
              Core Platform Features
            </h2>
            <p className="text-sm sm:text-base text-[var(--mb-text-muted)] max-w-2xl">
              Every capability below reflects the current Movbee frontend and WebSocket room
              architecture.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {PLATFORM_FEATURES.map((feature) => (
              <div
                key={feature.title}
                className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] p-6 rounded-2xl flex flex-col items-start gap-4 hover:border-[var(--mb-border-strong)] transition-colors"
              >
                <div className="p-3 bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-default)] rounded-xl flex items-center justify-center">
                  {feature.icon}
                </div>
                <div className="space-y-2">
                  <h3 className="text-lg font-bold text-[var(--mb-text-primary)]">{feature.title}</h3>
                  <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">{feature.description}</p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* How It Works */}
        <section aria-labelledby="how-it-works-heading" className="space-y-8">
          <h2 id="how-it-works-heading" className="text-2xl sm:text-3xl font-bold text-[var(--mb-text-primary)]">
            How Movbee Works
          </h2>

          <ol className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {WORKFLOW_STEPS.map((item) => (
              <li
                key={item.step}
                className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] p-6 rounded-2xl space-y-3 flex flex-col justify-between"
              >
                <div className="space-y-3">
                  <span className="inline-block font-mono text-xs font-bold text-[var(--mb-accent-control)] bg-[var(--mb-accent-soft)] border border-[var(--mb-accent-control)]/25 px-2.5 py-1 rounded-md">
                    Step {item.step}
                  </span>
                  <h3 className="text-lg font-bold text-[var(--mb-text-primary)]">{item.title}</h3>
                  <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">{item.description}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        {/* Operator & Transparency Box */}
        <section
          aria-labelledby="operator-heading"
          className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6"
        >
          <div className="space-y-2 max-w-2xl">
            <h2 id="operator-heading" className="text-xl font-bold text-[var(--mb-text-primary)]">
              Platform Operation &amp; Policies
            </h2>
            <p className="text-sm text-[var(--mb-text-secondary)] leading-relaxed">
              Movbee is operated by <PlaceholderValue value={siteInfo.operatorName} />. Review
              our{' '}
              <Link to="/privacy-policy" className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4">
                Privacy Policy
              </Link>{' '}
              and{' '}
              <Link to="/terms" className="text-[var(--mb-accent-control)] hover:opacity-80 underline underline-offset-4">
                Terms and Conditions
              </Link>{' '}
              to learn how account data, uploaded media, and room interactions are handled.
            </p>
          </div>

          <div className="flex flex-wrap gap-3 shrink-0">
            <Link
              to="/contact"
              className="min-h-11 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[var(--mb-accent-primary)] hover:bg-[var(--mb-accent-primary-hover)] text-white text-sm font-semibold transition-colors shadow-sm"
            >
              Contact Us
              <ArrowRight className="w-4 h-4" aria-hidden="true" />
            </Link>
            <Link
              to="/register"
              className="min-h-11 inline-flex items-center px-5 py-2.5 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-default)] hover:border-[var(--mb-border-strong)] text-[var(--mb-text-primary)] text-sm font-semibold transition-colors"
            >
              Create Account
            </Link>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
