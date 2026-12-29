import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import Hls from 'hls.js';
import {
  AlertCircle,
  Headphones,
  Languages,
  RefreshCw,
  Settings,
} from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import {
  buildMovieProgressKey,
  buildTvProgressKey,
  createThrottledProgressSaver,
  getSavedProgressSeconds,
} from '../../lib/progress';
import {
  fetchNetMirrorVariants,
  mergeNetMirrorLanguages,
  resolveDefaultVariantLanguage,
  resolveEffectiveNetMirrorBase,
  resolveNetMirrorStream,
  type NetMirrorDubItem,
  type NetMirrorPlaybackCandidate,
  type NetMirrorVariantItem,
} from '../../lib/providers/netmirror';
import {
  resolveNextEpisodeTarget,
  type VidSrcSeasonSummary,
} from '../../lib/providers/vidsrc';

interface NetMirrorMultiAudioPlayerProps {
  mode: 'movie' | 'tv';
  tmdbId: string;
  title: string;
  season?: number;
  episode?: number;
  tvSeasons?: readonly VidSrcSeasonSummary[];
  onAdvanceEpisode?: (season: number, episode: number) => void;
  onSwitchToServer1?: () => void;
}

interface HlsAudioTrackOption {
  index: number;
  label: string;
  lang: string;
}

export const NetMirrorMultiAudioPlayer: React.FC<NetMirrorMultiAudioPlayerProps> = ({
  mode,
  tmdbId,
  title,
  season = 1,
  episode = 1,
  tvSeasons,
  onAdvanceEpisode,
  onSwitchToServer1,
}) => {
  const { settings, t } = useAppSettings();
  const effectiveBase = resolveEffectiveNetMirrorBase(settings.netmirrorApiBase);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const hlsRef = useRef<Hls | null>(null);
  const resumedOnceRef = useRef<boolean>(false);

  const progressKey =
    mode === 'tv'
      ? buildTvProgressKey(tmdbId, season, episode)
      : buildMovieProgressKey(tmdbId);
  const saverRef = useRef(createThrottledProgressSaver(progressKey));

  useEffect(() => {
    saverRef.current = createThrottledProgressSaver(progressKey);
    resumedOnceRef.current = false;
  }, [progressKey]);

  const [variants, setVariants] = useState<NetMirrorVariantItem[]>([]);
  const [selectedLanguage, setSelectedLanguage] = useState<string>('');
  const [availableLanguages, setAvailableLanguages] = useState<string[]>([]);
  const [dubs, setDubs] = useState<NetMirrorDubItem[]>([]);
  const [candidates, setCandidates] = useState<NetMirrorPlaybackCandidate[]>([]);
  const [candidateIdx, setCandidateIdx] = useState<number>(0);

  const [loadingVariants, setLoadingVariants] = useState<boolean>(false);
  const [variantsReadyKey, setVariantsReadyKey] = useState<string>('');
  const [loadingStream, setLoadingStream] = useState<boolean>(false);
  const [fallbackNotice, setFallbackNotice] = useState<string | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);
  const [reloadNonce, setReloadNonce] = useState<number>(0);

  const [audioTracks, setAudioTracks] = useState<HlsAudioTrackOption[]>([]);
  const [activeAudioTrack, setActiveAudioTrack] = useState<number>(0);

  const expectedVariantKey =
    effectiveBase && tmdbId.trim() ? `${effectiveBase}:${mode}:${tmdbId}` : '';

  const languageOptions = useMemo(
    () => mergeNetMirrorLanguages(variants, availableLanguages, dubs),
    [variants, availableLanguages, dubs]
  );

  // Step 1: Fetch available language variants for this title (never hardcoded)
  useEffect(() => {
    if (!expectedVariantKey) {
      setVariants([]);
      setSelectedLanguage('');
      setAvailableLanguages([]);
      setDubs([]);
      setCandidates([]);
      setVariantsReadyKey('');
      return;
    }

    const controller = new AbortController();
    setLoadingVariants(true);
    setStreamError(null);
    setFallbackNotice(null);

    fetchNetMirrorVariants(effectiveBase, {
      tmdbId,
      type: mode,
      signal: controller.signal,
    })
      .then((res) => {
        if (controller.signal.aborted) return;
        setVariants(res.variants);
        const defLang = resolveDefaultVariantLanguage(res);
        setSelectedLanguage(defLang);
      })
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setVariants([]);
        setSelectedLanguage('');
        setStreamError(err instanceof Error ? err.message : t.player.noVariantsAvailable);
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingVariants(false);
          setVariantsReadyKey(expectedVariantKey);
        }
      });

    return () => {
      controller.abort();
    };
  }, [effectiveBase, mode, tmdbId, expectedVariantKey, t.player.noVariantsAvailable]);

  // Step 2: Resolve fresh signed /stream on every play, language switch, and episode change (NEVER cached)
  useEffect(() => {
    if (!expectedVariantKey || variantsReadyKey !== expectedVariantKey) return;

    const controller = new AbortController();
    let fallbackAttempted = false;

    const resolveNow = async (langToTry: string) => {
      setLoadingStream(true);
      setStreamError(null);
      setCandidates([]);
      setCandidateIdx(0);
      setAudioTracks([]);

      try {
        const res = await resolveNetMirrorStream(effectiveBase, {
          tmdbId,
          type: mode,
          season: mode === 'tv' ? season : undefined,
          episode: mode === 'tv' ? episode : undefined,
          lang: langToTry || undefined,
          quality: 1080,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        if (!res.ok) {
          if (res.availableLanguages.length > 0) {
            setAvailableLanguages(res.availableLanguages);
            const fallbackLang =
              res.availableLanguages.find((l) => l !== langToTry) || res.availableLanguages[0];
            if (!fallbackAttempted && fallbackLang && fallbackLang !== langToTry) {
              fallbackAttempted = true;
              setFallbackNotice(`${t.player.fallbackLanguageUsed} ${fallbackLang}`);
              setSelectedLanguage(fallbackLang);
              return;
            }
          }
          setStreamError(res.reason || t.common.notAvailable);
          return;
        }

        setAvailableLanguages(res.data.availableLanguages);
        setDubs(res.data.dubs);
        setCandidates(res.candidates);
        setCandidateIdx(0);
        if (res.data.language && !langToTry) {
          setSelectedLanguage(res.data.language);
        }
      } catch (err: unknown) {
        if (controller.signal.aborted) return;
        setStreamError(err instanceof Error ? err.message : t.common.notAvailable);
      } finally {
        if (!controller.signal.aborted) setLoadingStream(false);
      }
    };

    void resolveNow(selectedLanguage);

    return () => {
      controller.abort();
    };
  }, [
    effectiveBase,
    mode,
    tmdbId,
    season,
    episode,
    selectedLanguage,
    expectedVariantKey,
    variantsReadyKey,
    reloadNonce,
    t.common.notAvailable,
    t.player.fallbackLanguageUsed,
  ]);

  const activeCandidate = candidates[candidateIdx] ?? null;

  // Step 3: Attach hls.js & populate hls.audioTracks (with selected.url -> proxyUrl -> upstreamProxyUrl failover)
  useEffect(() => {
    const video = videoRef.current;
    if (!video || !activeCandidate) return;

    if (hlsRef.current) {
      hlsRef.current.destroy();
      hlsRef.current = null;
    }

    const syncHlsTracks = (hls: Hls) => {
      const tracks: HlsAudioTrackOption[] = (hls.audioTracks || []).map((tr, i) => ({
        index: i,
        label: tr.name || tr.lang || `Audio ${i + 1}`,
        lang: tr.lang || '',
      }));
      setAudioTracks(tracks);
      if (typeof hls.audioTrack === 'number' && hls.audioTrack >= 0) {
        setActiveAudioTrack(hls.audioTrack);
      }
    };

    if (Hls.isSupported()) {
      const hls = new Hls({ enableWorker: true });
      hlsRef.current = hls;
      let hopped = false;

      hls.on(Hls.Events.MANIFEST_PARSED, () => syncHlsTracks(hls));
      hls.on(Hls.Events.AUDIO_TRACKS_UPDATED, () => syncHlsTracks(hls));
      hls.on(Hls.Events.AUDIO_TRACK_SWITCHED, (_evt, data) => {
        if (typeof data?.id === 'number') setActiveAudioTrack(data.id);
      });

      hls.on(Hls.Events.ERROR, (_evt, data) => {
        if (hopped) return;
        const httpCode = (data as { response?: { code?: number } })?.response?.code;
        const fastHopFailover =
          data?.details === Hls.ErrorDetails.MANIFEST_LOAD_ERROR &&
          (httpCode === 429 || httpCode === 403 || httpCode === 404 || httpCode === 0);
        if (!data?.fatal && !fastHopFailover) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR || fastHopFailover) {
          if (candidateIdx + 1 < candidates.length) {
            hopped = true;
            hls.destroy();
            if (hlsRef.current === hls) hlsRef.current = null;
            setCandidateIdx((prev) => prev + 1);
            return;
          }
          setStreamError(`Stream failed on ${activeCandidate.hop} route (${data.details}).`);
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls.recoverMediaError();
        } else {
          if (candidateIdx + 1 < candidates.length) {
            hopped = true;
            hls.destroy();
            if (hlsRef.current === hls) hlsRef.current = null;
            setCandidateIdx((prev) => prev + 1);
            return;
          }
          setStreamError(`Playback error: ${data.details}`);
        }
      });

      hls.loadSource(activeCandidate.url);
      hls.attachMedia(video);

      return () => {
        hls.destroy();
        if (hlsRef.current === hls) hlsRef.current = null;
      };
    }

    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = activeCandidate.url;
      return () => {
        video.removeAttribute('src');
        video.load();
      };
    }

    return undefined;
  }, [activeCandidate, candidateIdx, candidates.length]);

  const handleSelectAudioTrack = (idx: number) => {
    setActiveAudioTrack(idx);
    if (hlsRef.current) {
      hlsRef.current.audioTrack = idx;
      return;
    }
    const video = videoRef.current as (HTMLVideoElement & {
      audioTracks?: { length: number; [k: number]: { enabled: boolean } };
    }) | null;
    if (video?.audioTracks) {
      for (let i = 0; i < video.audioTracks.length; i += 1) {
        video.audioTracks[i].enabled = i === idx;
      }
    }
  };

  if (!effectiveBase) {
    return (
      <div
        data-testid="netmirror-unconfigured"
        className="rounded-2xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)] p-6 sm:p-8 text-center space-y-4"
      >
        <AlertCircle className="w-9 h-9 text-[var(--mb-status-warning)] mx-auto" aria-hidden="true" />
        <h2 className="text-base sm:text-lg font-bold text-[var(--mb-text-primary)]">
          {t.player.server2Label}
        </h2>
        <p className="text-sm text-[var(--mb-text-secondary)] max-w-xl mx-auto">
          {t.player.server2Unconfigured}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            to="/settings"
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[var(--mb-accent-control)] text-white text-xs font-semibold"
          >
            <Settings className="w-4 h-4" aria-hidden="true" />
            <span>{t.common.openSettings}</span>
          </Link>
          {onSwitchToServer1 && (
            <button
              type="button"
              onClick={onSwitchToServer1}
              className="px-4 py-2 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-xs font-semibold text-[var(--mb-text-primary)]"
            >
              {t.player.server1Label}
            </button>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-3" data-testid="netmirror-hls-player">
      {/* Responsive 16:9 HLS Video Stage */}
      <div className="relative aspect-video w-full rounded-2xl overflow-hidden bg-black border border-[var(--mb-border-subtle)] shadow-lg">
        <video
          ref={videoRef}
          controls
          playsInline
          aria-label={title}
          className="w-full h-full bg-black"
          onLoadedMetadata={(e) => {
            if (!resumedOnceRef.current) {
              resumedOnceRef.current = true;
              const saved = getSavedProgressSeconds(progressKey);
              if (saved > 0 && Number.isFinite(e.currentTarget.duration)) {
                e.currentTarget.currentTime = Math.min(saved, Math.max(0, e.currentTarget.duration - 1));
              } else if (saved > 0) {
                e.currentTarget.currentTime = saved;
              }
            }
          }}
          onTimeUpdate={(e) => {
            saverRef.current.save(e.currentTarget.currentTime, e.currentTarget.duration, false);
          }}
          onPause={(e) => {
            saverRef.current.save(e.currentTarget.currentTime, e.currentTarget.duration, true);
          }}
          onEnded={(e) => {
            saverRef.current.save(e.currentTarget.currentTime, e.currentTarget.duration, true);
            if (mode === 'tv' && onAdvanceEpisode) {
              const next = resolveNextEpisodeTarget(tvSeasons, season, episode);
              if (next) onAdvanceEpisode(next.season, next.episode);
            }
          }}
          onError={() => {
            if (candidateIdx + 1 < candidates.length) {
              setCandidateIdx((prev) => prev + 1);
            }
          }}
        />

        {(loadingVariants || loadingStream) && (
          <div className="absolute inset-0 bg-black/75 flex items-center justify-center text-sm text-white font-medium pointer-events-none">
            {loadingVariants ? t.player.loadingVariants : t.player.resolvingStream}
          </div>
        )}
      </div>

      {fallbackNotice && (
        <div className="rounded-xl border border-[var(--mb-status-warning-border)] bg-[var(--mb-status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--mb-status-warning)]">
          {fallbackNotice}
        </div>
      )}

      {streamError && (
        <div className="rounded-xl border border-[var(--mb-status-error-border)] bg-[var(--mb-status-error-bg)] px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mb-status-error)]">
          <span>{streamError}</span>
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-[var(--mb-accent-primary)] text-white font-semibold"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.player.reResolveStream}</span>
          </button>
        </div>
      )}

      {/* Language (Dub) & HLS Audio Track Controls */}
      <div className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-3 sm:p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          {languageOptions.length > 0 && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--mb-text-secondary)]">
              <Languages className="w-4 h-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
              <span>{t.player.dubLanguageLabel}</span>
              <select
                data-testid="netmirror-language-select"
                aria-label={t.player.dubLanguageLabel}
                value={selectedLanguage}
                onChange={(e) => {
                  setFallbackNotice(null);
                  setSelectedLanguage(e.target.value);
                }}
                className="rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-2.5 py-1.5 text-xs font-semibold text-[var(--mb-text-primary)]"
              >
                {languageOptions.map((lang) => (
                  <option key={lang} value={lang}>
                    {lang}
                  </option>
                ))}
              </select>
            </label>
          )}

          {(audioTracks.length > 0 || dubs.length > 1) && (
            <label className="inline-flex items-center gap-2 text-xs font-medium text-[var(--mb-text-secondary)]">
              <Headphones className="w-4 h-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
              <span>{t.player.audioTrackLabel}</span>
              <select
                data-testid="netmirror-audiotrack-select"
                aria-label={t.player.audioTrackLabel}
                value={activeAudioTrack}
                onChange={(e) => handleSelectAudioTrack(Number(e.target.value))}
                className="rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-2.5 py-1.5 text-xs font-semibold text-[var(--mb-text-primary)]"
              >
                {audioTracks.map((tr) => (
                  <option key={tr.index} value={tr.index}>
                    {tr.label}
                    {tr.lang ? ` (${tr.lang})` : ''}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs text-[var(--mb-text-muted)]">
          {activeCandidate && (
            <span className="px-2 py-0.5 rounded bg-[var(--mb-bg-elevated)] font-mono">
              {t.player.streamHopLabel}: {activeCandidate.hop}
            </span>
          )}
          <button
            type="button"
            onClick={() => setReloadNonce((n) => n + 1)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] text-xs font-semibold text-[var(--mb-text-primary)] hover:border-[var(--mb-accent-control)]"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{t.player.reResolveStream}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
