import React, { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { isMovbeeDesktopApp, resolveInitialServerSelection } from '../../lib/desktopBridge';
import { AlertCircle, ArrowLeft, ChevronLeft, ChevronRight, Server } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import {
  resolveNextEpisodeTarget,
  resolvePreviousEpisodeTarget,
  vidsrcProvider,
  type VidSrcEpisodeInfo,
  type VidSrcMovieInfo,
  type VidSrcTvInfo,
} from '../../lib/providers/vidsrc';
import { NetMirrorEmbedView } from '../../components/vidsrc/NetMirrorEmbedView';
import { VidSrcPlayer } from '../../components/vidsrc/VidSrcPlayer';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';

interface VidSrcWatchPageProps {
  mode: 'movie' | 'tv';
}

export const VidSrcWatchPage: React.FC<VidSrcWatchPageProps> = ({ mode }) => {
  const { id = '', season = '1', episode = '1' } = useParams<{
    id: string;
    season?: string;
    episode?: string;
  }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { t } = useAppSettings();

  const seasonNum = Math.max(0, Number(season) || 1);
  const episodeNum = Math.max(1, Number(episode) || 1);

  const isDesktop = isMovbeeDesktopApp();
  const [movieInfo, setMovieInfo] = useState<VidSrcMovieInfo | null>(null);
  const [tvInfo, setTvInfo] = useState<VidSrcTvInfo | null>(null);
  const [episodeInfo, setEpisodeInfo] = useState<VidSrcEpisodeInfo | null>(null);
  const [notFound, setNotFound] = useState<boolean>(false);
  const [loading, setLoading] = useState<boolean>(true);
  const [activeServer, setActiveServer] = useState<'server1' | 'server2'>(() =>
    isDesktop ? 'server2' : resolveInitialServerSelection(location.search)
  );

  useEffect(() => {
    if (isDesktop || resolveInitialServerSelection(location.search) === 'server2') {
      setActiveServer('server2');
    }
  }, [isDesktop, location.search]);

  useEffect(() => {
    if (isDesktop) {
      setLoading(false);
      setNotFound(false);
      return;
    }
    const cleanId = id.trim();
    if (!cleanId) {
      setNotFound(true);
      setLoading(false);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setNotFound(false);

    if (mode === 'movie') {
      vidsrcProvider
        .getMovieInfo(cleanId)
        .then((res) => {
          if (cancelled) return;
          if (!res) {
            setMovieInfo(null);
            setNotFound(true);
          } else {
            setMovieInfo(res);
          }
        })
        .catch(() => {
          if (!cancelled) setNotFound(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    } else {
      Promise.all([
        vidsrcProvider.getTvInfo(cleanId),
        vidsrcProvider.getEpisodeInfo(cleanId, seasonNum, episodeNum),
      ])
        .then(([showRes, epRes]) => {
          if (cancelled) return;
          if (!showRes && !epRes) {
            setNotFound(true);
            return;
          }
          if (epRes === null && showRes === null) {
            setNotFound(true);
            return;
          }
          // Treat explicit 404 on episode endpoint when show itself also 404s or episode missing
          if (!epRes) {
            setTvInfo(showRes);
            setEpisodeInfo(null);
            setNotFound(true);
            return;
          }
          setTvInfo(showRes);
          setEpisodeInfo(epRes);
        })
        .catch(() => {
          if (!cancelled) setNotFound(true);
        })
        .finally(() => {
          if (!cancelled) setLoading(false);
        });
    }

    return () => {
      cancelled = true;
    };
  }, [isDesktop, mode, id, seasonNum, episodeNum]);

  const handleAdvanceEpisode = useCallback(
    (nextSeason: number, nextEpisode: number) => {
      navigate(`/watch/tv/${encodeURIComponent(id)}/${nextSeason}/${nextEpisode}`);
    },
    [navigate, id]
  );

  const prevTarget =
    mode === 'tv' ? resolvePreviousEpisodeTarget(tvInfo?.seasons, seasonNum, episodeNum) : null;
  const nextTarget =
    mode === 'tv' ? resolveNextEpisodeTarget(tvInfo?.seasons, seasonNum, episodeNum) : null;

  const displayTitle =
    mode === 'movie'
      ? movieInfo?.title || id
      : `${episodeInfo?.show_title || tvInfo?.title || id} — ${t.common.seasonEpisodeShort
          .replace('{s}', String(seasonNum))
          .replace('{e}', String(episodeNum))}`;

  const backHref =
    mode === 'movie'
      ? `/movie/${encodeURIComponent(id)}`
      : `/tv/${encodeURIComponent(id)}`;

  if (isDesktop) {
    return (
      <VidSrcShell>
        <NetMirrorEmbedView />
      </VidSrcShell>
    );
  }

  return (
    <VidSrcShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            to={backHref}
            className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--mb-text-secondary)] hover:text-[var(--mb-accent-primary)]"
          >
            <ArrowLeft className="w-4 h-4" aria-hidden="true" />
            <span>{t.nav.backToMovies}</span>
          </Link>

          {mode === 'tv' && !notFound && !loading && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!prevTarget}
                onClick={() => prevTarget && handleAdvanceEpisode(prevTarget.season, prevTarget.episode)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] text-xs font-semibold text-[var(--mb-text-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.player.previousEpisode}</span>
              </button>
              <button
                type="button"
                disabled={!nextTarget}
                onClick={() => nextTarget && handleAdvanceEpisode(nextTarget.season, nextTarget.episode)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] text-xs font-semibold text-[var(--mb-text-primary)] disabled:opacity-40 disabled:cursor-not-allowed"
              >
                <span>{t.player.nextEpisode}</span>
                <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {loading && (
          <div className="aspect-video w-full rounded-2xl bg-[var(--mb-bg-elevated)] border border-[var(--mb-border-subtle)] animate-pulse flex items-center justify-center text-sm text-[var(--mb-text-muted)]">
            {t.common.loading}
          </div>
        )}

        {!loading && notFound && (
          <section
            data-testid="vidsrc-not-available"
            className="rounded-2xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-8 text-center max-w-lg mx-auto space-y-3"
          >
            <AlertCircle className="w-10 h-10 text-[var(--mb-status-warning)] mx-auto" aria-hidden="true" />
            <h1 className="text-xl font-bold text-[var(--mb-text-primary)]">{t.common.notAvailable}</h1>
            <p className="text-sm text-[var(--mb-text-secondary)]">{t.common.notAvailableDescription}</p>
            <Link
              to="/movies"
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--mb-accent-control)] text-white text-sm font-semibold"
            >
              {t.nav.backToMovies}
            </Link>
          </section>
        )}

        {!loading && !notFound && (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-lg sm:text-2xl font-bold text-[var(--mb-text-primary)]">
                  {displayTitle}
                </h1>
                {(movieInfo?.quality || episodeInfo?.quality) && (
                  <span className="px-2 py-0.5 rounded-md bg-[var(--mb-accent-soft)] text-[var(--mb-accent-control)] text-xs font-bold">
                    {movieInfo?.quality || episodeInfo?.quality}
                  </span>
                )}
              </div>

              {/* Server 1 (VidSrc) vs Server 2 (NetMirror Multi-Audio HLS) */}
              <div
                role="tablist"
                aria-label="Streaming server"
                className="inline-flex items-center gap-1 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-1"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeServer === 'server1'}
                  data-testid="server-tab-vidsrc"
                  onClick={() => setActiveServer('server1')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeServer === 'server1'
                      ? 'bg-[var(--mb-accent-primary)] text-white'
                      : 'text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <Server className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.player.server1Label}</span>
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={activeServer === 'server2'}
                  data-testid="server-tab-netmirror"
                  onClick={() => setActiveServer('server2')}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                    activeServer === 'server2'
                      ? 'bg-[var(--mb-accent-control)] text-white'
                      : 'text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]'
                  }`}
                >
                  <Server className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{t.player.server2Label}</span>
                </button>
              </div>
            </div>

            {activeServer === 'server1' ? (
              <VidSrcPlayer
                mode={mode}
                mediaId={id}
                title={displayTitle}
                season={seasonNum}
                episode={episodeNum}
                tvSeasons={tvInfo?.seasons}
                onAdvanceEpisode={handleAdvanceEpisode}
              />
            ) : (
              <NetMirrorEmbedView onSwitchToServer1={() => setActiveServer('server1')} />
            )}
          </>
        )}
      </div>
    </VidSrcShell>
  );
};
