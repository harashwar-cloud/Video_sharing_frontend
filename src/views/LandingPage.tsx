import React from 'react';
import { useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Tv, Shield, Zap, MapPin, MessageSquare, BarChart, Globe, Lock } from 'lucide-react';
import { getToken } from '../services/api';
import { PublicLayout } from '../components/PublicLayout';
import { usePageMetadata } from '../hooks/usePageMetadata';
import { Button, StatusBadge } from '../components/ui';

export const LandingPage: React.FC = () => {
  const navigate = useNavigate();

  usePageMetadata({
    title: 'Movbee — Watch. Share. Connect.',
    description:
      'Movbee — Watch. Share. Connect. Social video-sharing and synchronized watch-together platform with real-time chat, viewer map, and live analytics.',
  });

  const handleStart = () => {
    if (getToken()) {
      navigate('/dashboard');
    } else {
      navigate('/login');
    }
  };

  const features = [
    {
      icon: <Tv className="w-5 h-5 text-rose-400" aria-hidden="true" />,
      title: 'Host-Controlled Sync',
      description:
        'Hosts play, pause, seek, and switch media in real time while every participant stays tightly aligned.',
    },
    {
      icon: <Globe className="w-5 h-5 text-blue-400" aria-hidden="true" />,
      title: 'Shared Browser & YouTube',
      description:
        'Co-browse the web or watch YouTube together inside an isolated, smoothly streamed room viewport.',
    },
    {
      icon: <MessageSquare className="w-5 h-5 text-emerald-400" aria-hidden="true" />,
      title: 'Live Chat & Reactions',
      description:
        'Talk as scenes unfold with typing indicators, reactions, and inline image sharing built into every room.',
    },
    {
      icon: <Lock className="w-5 h-5 text-amber-400" aria-hidden="true" />,
      title: 'Private & Password Rooms',
      description:
        'Create open watch parties or protect private rooms with host-managed passwords and invite links.',
    },
    {
      icon: <MapPin className="w-5 h-5 text-sky-400" aria-hidden="true" />,
      title: 'Opt-In Viewer Map',
      description:
        'Share optional live or simulated coordinates to see where your watch group is tuning in from.',
    },
    {
      icon: <BarChart className="w-5 h-5 text-indigo-400" aria-hidden="true" />,
      title: 'Live Room Analytics',
      description:
        'Monitor active participants, peak attendance, latency telemetry, and local file readiness.',
    },
  ];

  return (
    <PublicLayout>
      <div className="max-w-7xl mx-auto px-4 sm:px-6">
        {/* Hero */}
        <section className="py-16 sm:py-24 flex flex-col items-center text-center">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: [0.22, 1, 0.36, 1] }}
            className="max-w-3xl flex flex-col items-center space-y-6"
          >
            <StatusBadge tone="brand">
              <Zap className="w-3.5 h-3.5" aria-hidden="true" />
              Watch. Share. Connect.
            </StatusBadge>

            <h1 className="text-4xl sm:text-6xl font-extrabold tracking-tight text-[var(--mb-text-primary)] leading-[1.08] text-balance">
              Watch together in lockstep, from anywhere.
            </h1>

            <p className="text-base sm:text-xl text-[var(--mb-text-secondary)] max-w-2xl leading-relaxed">
              Movbee brings synchronized video rooms, collaborative browsing, and real-time chat into
              one focused cinema workspace — no manual countdowns required.
            </p>

            <div className="flex flex-col sm:flex-row items-center gap-3 pt-2 w-full sm:w-auto">
              <Button variant="brand" size="lg" onClick={handleStart} className="w-full sm:w-auto">
                Start Watching Now
              </Button>
              <Button
                variant="secondary"
                size="lg"
                onClick={() => {
                  document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' });
                }}
                className="w-full sm:w-auto"
              >
                Explore Features
              </Button>
            </div>
          </motion.div>
        </section>

        {/* Feature Matrix */}
        <section id="features" className="py-16 border-t border-[var(--mb-border-subtle)]">
          <div className="max-w-2xl mx-auto text-center mb-12 space-y-2">
            <h2 className="text-2xl sm:text-3xl font-bold text-[var(--mb-text-primary)] tracking-tight">
              Built for shared viewing sessions
            </h2>
            <p className="text-sm sm:text-base text-[var(--mb-text-muted)] leading-relaxed">
              Everything hosts and viewers need to queue media, stay synced, and connect seamlessly.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {features.map((feature) => (
              <article
                key={feature.title}
                className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] rounded-2xl p-6 flex flex-col items-start gap-4 transition-colors"
              >
                <div className="w-11 h-11 rounded-xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] flex items-center justify-center">
                  {feature.icon}
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-bold text-[var(--mb-text-primary)]">{feature.title}</h3>
                  <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed">{feature.description}</p>
                </div>
              </article>
            ))}
          </div>
        </section>

        {/* Security & Roles Strip */}
        <section className="pb-16">
          <div className="bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] rounded-2xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
            <div className="flex items-start gap-4 max-w-2xl">
              <div className="w-11 h-11 rounded-xl bg-blue-500/12 border border-blue-500/30 flex items-center justify-center shrink-0">
                <Shield className="w-5 h-5 text-blue-500" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 className="text-lg font-bold text-[var(--mb-text-primary)]">
                  Verified accounts &amp; protected rooms
                </h2>
                <p className="text-sm text-[var(--mb-text-muted)] leading-relaxed">
                  Email PIN verification, Google Sign-In, role-based room controls, and local
                  checksum verification keep every watch session reliable and private.
                </p>
              </div>
            </div>
            <Button variant="primary" onClick={handleStart} className="shrink-0">
              Open Movbee
            </Button>
          </div>
        </section>
      </div>
    </PublicLayout>
  );
};
