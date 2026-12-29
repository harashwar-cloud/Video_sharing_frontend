import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useLocation } from 'react-router-dom';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import {
  Calendar,
  ChevronLeft,
  ChevronRight,
  Clock,
  Clapperboard,
  ExternalLink,
  Film,
  Flame,
  Home,
  Info,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  RotateCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  SkipBack,
  SkipForward,
  Star,
  Trash2,
  Tv,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  api,
  embedProxyUrl,
  type OnlineMoviesConfig,
  type OnlineMovieSyncState,
  type RoomSummary,
} from '../../services/api';
import type { RoomMemberItem } from '../../utils/authValidation';
import { openExternalWebsiteSafely, sanitizeSafeExternalHref } from '../../utils/externalWebsiteHelpers';
import {
  buildTmdbImageUrl,
  formatMovieRuntime,
  formatRatingScore,
  getPlaybackBadgeInfo,
  type OnlineMovieMediaType,
  type OnlineMoviesNavSection,
  type ResolvedMovieSource,
  type ResolvedMovieSourcesBundle,
  type TmdbGenre,
  type TmdbHomeFeed,
  type TmdbMediaCard,
  type TmdbMovieDetails,
  type TmdbPaginatedCards,
  type TmdbSeasonDetails,
  type TmdbTvDetails,
} from '../../utils/onlineMoviesHelpers';
import { estimateCalibratedTargetTime } from '../../utils/playbackSyncHelpers';
import { loadYouTubeIframeApi, type YTPlayerInstance } from '../../utils/youtubeIframeLoader';
import {
  computeYouTubeDriftDecision,
  describeYouTubePlayerError,
  formatYouTubeClock,
} from '../../utils/youtubeSyncHelpers';
import { isProviderUrlForBase } from '../../lib/providers/vidsrc';
import {
  deduplicateMetadataItems,
  netmirrorMetadataProvider,
  type MetadataSearchItem,
} from '../../lib/providers/metadata';
import { VidSrcPlayer, type VidSrcRoomWaitStatus } from '../vidsrc/VidSrcPlayer';
import { VideoPlayer } from '../VideoPlayer';
import { NetMirrorEmbedView } from '../vidsrc/NetMirrorEmbedView';
import {
  isMovbeeDesktopApp,
  resolveInitialServerSelection,
  type NetMirrorRoomSyncState,
  type NetMirrorWaitStatus,
} from '../../lib/desktopBridge';
import {
  AlertBanner,
  Button,
  Dialog,
  EmptyState,
  InputField,
  SkeletonBlock,
  StatusBadge,
  UserAvatar,
} from '../ui';

function makeMovieOpId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

export interface OnlineMoviesPanelProps {
  roomCode: string;
  onlineMovieSync: OnlineMovieSyncState | null;
  onlineMovieWaitStatus?: VidSrcRoomWaitStatus | null;
  lastSignalAction?: string | null;
  netmirrorSync?: NetMirrorRoomSyncState | null;
  netmirrorWaitStatus?: NetMirrorWaitStatus | null;
  lastNetMirrorSignalAction?: string | null;
  clockOffsetMs: number;
  currentUsername: string;
  isRoomAdmin: boolean;
  roomMembers: RoomMemberItem[];
  onRoomUpdated: (room: RoomSummary) => void;
  onSendOnlineMovieSync: (params: {
    action: 'MOVIE_PLAY' | 'MOVIE_PAUSE' | 'MOVIE_SEEK' | 'MOVIE_RATE' | 'MOVIE_HEARTBEAT';
    currentTime: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }) => boolean | void;
  onSendOnlineMovieReadiness?: (params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) => void;
  onSendNetMirrorSync?: (params: {
    action:
      | 'NETMIRROR_NAVIGATE'
      | 'NETMIRROR_PLAY'
      | 'NETMIRROR_PAUSE'
      | 'NETMIRROR_SEEK'
      | 'NETMIRROR_RATE'
      | 'NETMIRROR_HEARTBEAT';
    url?: string;
    title?: string;
    currentTime?: number;
    playing?: boolean;
    playbackRate?: number;
    duration?: number;
    hasVideoControl?: boolean;
    revision?: number;
    operationId?: string;
    forcePlay?: boolean;
  }) => boolean | void;
  onSendNetMirrorReadiness?: (params: {
    ready: boolean;
    state: 'loading' | 'buffering' | 'seeking' | 'ready';
    currentTime: number;
    revision: number;
  }) => void;
  onRequestRoomSync: () => void;
}

export const OnlineMoviesPanel: React.FC<OnlineMoviesPanelProps> = ({
  roomCode,
  onlineMovieSync,
  onlineMovieWaitStatus = null,
  lastSignalAction = null,
  netmirrorSync = null,
  netmirrorWaitStatus = null,
  lastNetMirrorSignalAction = null,
  clockOffsetMs,
  currentUsername,
  isRoomAdmin,
  roomMembers,
  onRoomUpdated,
  onSendOnlineMovieSync,
  onSendOnlineMovieReadiness,
  onSendNetMirrorSync,
  onSendNetMirrorReadiness,
  onRequestRoomSync,
}) => {
  const [section, setSection] = useState<OnlineMoviesNavSection>('home');
  const [config, setConfig] = useState<OnlineMoviesConfig | null>(null);
  const [genres, setGenres] = useState<{ movie: TmdbGenre[]; tv: TmdbGenre[]; all: TmdbGenre[] }>({
    movie: [],
    tv: [],
    all: [],
  });
  const [selectedGenreId, setSelectedGenreId] = useState<number | null>(null);
  const [nexstreamLanguage, setNexstreamLanguage] = useState<string>('en');
  const [netmirrorLanguage, setNetmirrorLanguage] = useState<string>('');
  const [sortBy, setSortBy] = useState<string>('popularity.desc');
  const [page, setPage] = useState<number>(1);
  const [searchInput, setSearchInput] = useState<string>('');
  const [debouncedQuery, setDebouncedQuery] = useState<string>('');
  const [searchProvider, setSearchProvider] = useState<'tmdb' | 'netmirror'>('tmdb');
  const [netmirrorSearchItems, setNetmirrorSearchItems] = useState<MetadataSearchItem[]>([]);
  const [isLoadingNetmirrorSearch, setIsLoadingNetmirrorSearch] = useState<boolean>(false);
  const [netmirrorSearchError, setNetmirrorSearchError] = useState<string | null>(null);
  const [brokenPosterKeys, setBrokenPosterKeys] = useState<Record<string, boolean>>({});

  const [homeFeed, setHomeFeed] = useState<TmdbHomeFeed | null>(null);
  const [gridData, setGridData] = useState<TmdbPaginatedCards | null>(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState<boolean>(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);

  // Title details & TV season/episode state
  const [detailTarget, setDetailTarget] = useState<{ mediaType: OnlineMovieMediaType; tmdbId: number } | null>(null);
  const [movieDetails, setMovieDetails] = useState<TmdbMovieDetails | null>(null);
  const [tvDetails, setTvDetails] = useState<TmdbTvDetails | null>(null);
  const [selectedSeasonNum, setSelectedSeasonNum] = useState<number>(1);
  const [seasonDetails, setSeasonDetails] = useState<TmdbSeasonDetails | null>(null);
  const [selectedEpisodeNum, setSelectedEpisodeNum] = useState<number>(1);
  const [sourcesBundle, setSourcesBundle] = useState<ResolvedMovieSourcesBundle | null>(null);
  const [isLoadingDetails, setIsLoadingDetails] = useState<boolean>(false);
  const [isLoadingSeason, setIsLoadingSeason] = useState<boolean>(false);
  const [isLoadingSources, setIsLoadingSources] = useState<boolean>(false);
  const [isSelectingPlayback, setIsSelectingPlayback] = useState<boolean>(false);
  const isDesktop = isMovbeeDesktopApp();
  const [selectedServer, setSelectedServer] = useState<'server1' | 'server2'>(() => {
    const initial = resolveInitialServerSelection(
      typeof window !== 'undefined' ? window.location.search : ''
    );
    if (initial === 'server2') {
      if (
        isDesktop &&
        onlineMovieSync?.tmdbId &&
        (!netmirrorSync?.url ||
          (onlineMovieSync.updatedAtMs || 0) > (netmirrorSync?.updatedAtMs || 0))
      ) {
        return 'server1';
      }
      return 'server2';
    }
    if (onlineMovieSync?.tmdbId) {
      if (
        netmirrorSync?.url &&
        (netmirrorSync.updatedAtMs || 0) > (onlineMovieSync.updatedAtMs || 0)
      ) {
        return 'server2';
      }
      return 'server1';
    }
    if (isDesktop || netmirrorSync?.url) return 'server2';
    return 'server1';
  });
  const location = useLocation();
  useEffect(() => {
    if (resolveInitialServerSelection(location.search) === 'server2' && !onlineMovieSync?.tmdbId) {
      setSelectedServer('server2');
    } else if (isDesktop && !onlineMovieSync?.tmdbId) {
      setSelectedServer('server2');
    }
  }, [isDesktop, location.search, onlineMovieSync?.tmdbId]);

  const movieTriggerKey = onlineMovieSync?.tmdbId
    ? `${onlineMovieSync.mediaType}:${onlineMovieSync.tmdbId}:${onlineMovieSync.seasonNumber ?? 0}:${onlineMovieSync.episodeNumber ?? 0}:${onlineMovieSync.revision}`
    : '';
  const lastMovieTriggerRef = useRef<string>(movieTriggerKey);
  useEffect(() => {
    if (!onlineMovieSync?.tmdbId) {
      lastMovieTriggerRef.current = '';
      if (isDesktop) {
        setSelectedServer('server2');
      }
      return;
    }
    const isExplicitMovieEvent =
      lastSignalAction === 'MOVIE_LOAD' ||
      lastSignalAction === 'MOVIE_PLAY' ||
      lastSignalAction === 'MOVIE_SEEK';
    const movieChanged = movieTriggerKey !== lastMovieTriggerRef.current;
    if (movieChanged || isExplicitMovieEvent) {
      lastMovieTriggerRef.current = movieTriggerKey;
      const movieUpdatedAt = Number(onlineMovieSync.updatedAtMs || 0);
      const nmUpdatedAt = Number(netmirrorSync?.updatedAtMs || 0);
      if (!netmirrorSync?.url || movieUpdatedAt >= nmUpdatedAt || isExplicitMovieEvent) {
        setSelectedServer('server1');
      }
    }
  }, [
    isDesktop,
    movieTriggerKey,
    lastSignalAction,
    onlineMovieSync?.tmdbId,
    onlineMovieSync?.updatedAtMs,
    netmirrorSync?.url,
    netmirrorSync?.updatedAtMs,
  ]);
  const lastNetMirrorNavRevRef = useRef<number>(netmirrorSync?.revision ?? 0);
  useEffect(() => {
    const nextRev = netmirrorSync?.revision ?? 0;
    if (!netmirrorSync?.url) {
      lastNetMirrorNavRevRef.current = 0;
      return;
    }
    const isExplicitNmEvent =
      lastNetMirrorSignalAction === 'NETMIRROR_NAVIGATE' ||
      lastNetMirrorSignalAction === 'NETMIRROR_PLAY' ||
      lastNetMirrorSignalAction === 'NETMIRROR_SEEK' ||
      lastNetMirrorSignalAction === 'NETMIRROR_PAUSE';
    const revIncreased = nextRev > lastNetMirrorNavRevRef.current;
    const nmNewerThanTmdb =
      !onlineMovieSync?.tmdbId ||
      Number(netmirrorSync?.updatedAtMs || 0) >= Number(onlineMovieSync?.updatedAtMs || 0);
    if (revIncreased || isExplicitNmEvent || (lastNetMirrorSignalAction === 'SYNC_STATE' && nmNewerThanTmdb)) {
      lastNetMirrorNavRevRef.current = Math.max(1, nextRev);
      if (isExplicitNmEvent || nmNewerThanTmdb) {
        setSelectedServer('server2');
      }
    }
  }, [
    netmirrorSync?.url,
    netmirrorSync?.revision,
    netmirrorSync?.updatedAtMs,
    lastNetMirrorSignalAction,
    onlineMovieSync?.tmdbId,
    onlineMovieSync?.updatedAtMs,
  ]);
  const netmirrorRoomSyncProp = useMemo(
    () => ({
      syncState: netmirrorSync,
      lastSignalAction: lastNetMirrorSignalAction,
      clockOffsetMs,
      currentUsername,
      isController: isRoomAdmin,
      waitStatus: netmirrorWaitStatus,
      onRoomUpdated,
      onSendSync: onSendNetMirrorSync,
      onReportReadiness: onSendNetMirrorReadiness,
      onRequestRoomSync,
    }),
    [
      netmirrorSync,
      lastNetMirrorSignalAction,
      clockOffsetMs,
      currentUsername,
      isRoomAdmin,
      netmirrorWaitStatus,
      onRoomUpdated,
      onSendNetMirrorSync,
      onSendNetMirrorReadiness,
      onRequestRoomSync,
    ]
  );
  const [detailsError, setDetailsError] = useState<string | null>(null);
  const [sourcesError, setSourcesError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isClearingSelection, setIsClearingSelection] = useState<boolean>(false);
  const [showPlayerExpanded, setShowPlayerExpanded] = useState<boolean>(true);

  // Embedded YouTube IFrame API player state (for official trailers / YouTube sources)
  const ytHostRef = useRef<HTMLDivElement | null>(null);
  const ytPlayerRef = useRef<YTPlayerInstance | null>(null);
  const ytReadyRef = useRef<boolean>(false);
  const [ytReady, setYtReady] = useState<boolean>(false);
  const [ytError, setYtError] = useState<string | null>(null);
  const [ytTime, setYtTime] = useState<number>(0);
  const [ytDuration, setYtDuration] = useState<number>(0);
  const [ytPlaying, setYtPlaying] = useState<boolean>(false);
  const [ytBuffering, setYtBuffering] = useState<boolean>(false);
  const [ytMuted, setYtMuted] = useState<boolean>(false);
  const [ytAutoplayMuted, setYtAutoplayMuted] = useState<boolean>(false);
  const [driftMs, setDriftMs] = useState<number>(0);

  const latestSyncRef = useRef<OnlineMovieSyncState | null>(onlineMovieSync);
  const latestClockOffsetRef = useRef<number>(clockOffsetMs);
  const isAdminRef = useRef<boolean>(isRoomAdmin);
  const remoteApplyUntilRef = useRef<number>(0);
  const lastSentOpIdRef = useRef<string | null>(null);
  const lastAppliedKeyRef = useRef<string>('');
  const autoplayTimerRef = useRef<number | null>(null);

  latestSyncRef.current = onlineMovieSync;
  latestClockOffsetRef.current = clockOffsetMs;
  isAdminRef.current = isRoomAdmin;

  const imageBase = config?.imageBaseUrl || 'https://image.tmdb.org/t/p/';
  const onlineWatchers = useMemo(
    () => roomMembers.filter((m) => m.online),
    [roomMembers]
  );

  // Load static config + genres once
  useEffect(() => {
    if (isDesktop) return;
    let active = true;
    Promise.allSettled([api.getOnlineMoviesConfig(), api.getOnlineMoviesGenres()]).then(
      ([cfgRes, genreRes]) => {
        if (!active) return;
        if (cfgRes.status === 'fulfilled') {
          setConfig(cfgRes.value);
        }
        if (genreRes.status === 'fulfilled') {
          setGenres(genreRes.value);
        }
      }
    );
    return () => {
      active = false;
    };
  }, []);

  // Debounce live search query cleanly
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedQuery(searchInput.trim());
    }, 340);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  // Fetch active catalog view whenever navigation/filter/pagination changes
  const reloadCatalog = useCallback(() => {
    if (isDesktop) return;
    let active = true;
    setIsLoadingCatalog(true);
    setCatalogError(null);

    if (section === 'home') {
      api
        .getOnlineMoviesHome()
        .then((feed) => {
          if (active) setHomeFeed(feed);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setCatalogError(err instanceof Error ? err.message : 'Unable to load TMDB catalog.');
        })
        .finally(() => {
          if (active) setIsLoadingCatalog(false);
        });
      return () => {
        active = false;
      };
    }

    if (section === 'search') {
      if (searchProvider === 'netmirror') {
        setGridData(null);
        setIsLoadingCatalog(false);
        return () => {
          active = false;
        };
      }
      if (!debouncedQuery) {
        setGridData(null);
        setIsLoadingCatalog(false);
        return () => {
          active = false;
        };
      }
      api
        .searchOnlineMovies({ q: debouncedQuery, mediaType: 'all', page })
        .then((res) => {
          if (active) setGridData(res);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setCatalogError(err instanceof Error ? err.message : 'Search failed.');
        })
        .finally(() => {
          if (active) setIsLoadingCatalog(false);
        });
      return () => {
        active = false;
      };
    }

    const cat =
      section === 'movies'
        ? 'popular_movies'
        : section === 'tv'
          ? 'popular_tv'
          : 'trending';

    api
      .discoverOnlineMovies({
        category: cat,
        genreId: selectedGenreId,
        sortBy,
        page,
      })
      .then((res) => {
        if (active) setGridData(res);
      })
      .catch((err: unknown) => {
        if (!active) return;
        setCatalogError(err instanceof Error ? err.message : 'Unable to browse TMDB catalog.');
      })
      .finally(() => {
        if (active) setIsLoadingCatalog(false);
      });

    return () => {
      active = false;
    };
  }, [section, selectedGenreId, sortBy, page, debouncedQuery, searchProvider]);

  useEffect(() => {
    if (section !== 'search' || searchProvider !== 'netmirror' || !debouncedQuery) {
      setNetmirrorSearchItems([]);
      setNetmirrorSearchError(null);
      setIsLoadingNetmirrorSearch(false);
      return;
    }
    const controller = new AbortController();
    setIsLoadingNetmirrorSearch(true);
    setNetmirrorSearchError(null);
    netmirrorMetadataProvider
      .search({ query: debouncedQuery, mediaType: 'all', limit: 15, signal: controller.signal })
      .then((bundle) => {
        if (!controller.signal.aborted) {
          setNetmirrorSearchItems(deduplicateMetadataItems(bundle.results));
        }
      })
      .catch((err: unknown) => {
        if (!controller.signal.aborted) {
          setNetmirrorSearchItems([]);
          setNetmirrorSearchError(
            err instanceof Error ? err.message : 'NetMirror metadata search failed.'
          );
        }
      })
      .finally(() => {
        if (!controller.signal.aborted) setIsLoadingNetmirrorSearch(false);
      });
    return () => controller.abort();
  }, [section, searchProvider, debouncedQuery]);

  useEffect(() => {
    return reloadCatalog();
  }, [reloadCatalog]);

  // Fetch Title Details + Authorized Sources whenever modal opens
  const openTitleDetails = useCallback((mediaType: OnlineMovieMediaType, tmdbId: number) => {
    setDetailTarget({ mediaType, tmdbId });
    setMovieDetails(null);
    setTvDetails(null);
    setSeasonDetails(null);
    setSourcesBundle(null);
    setDetailsError(null);
    setSourcesError(null);
    setSelectedSeasonNum(1);
    setSelectedEpisodeNum(1);
    setIsLoadingDetails(true);
    setIsLoadingSources(true);
  }, []);

  useEffect(() => {
    if (!detailTarget) return;
    let active = true;
    const { mediaType, tmdbId } = detailTarget;

    if (mediaType === 'movie') {
      Promise.all([
        api.getOnlineMovieDetails(tmdbId),
        api.getOnlineMovieSources('movie', tmdbId, { includeNetmirror: false }),
      ])
        .then(([det, srcBundle]) => {
          if (!active) return;
          setMovieDetails(det);
          setSourcesBundle(srcBundle);
          const nmHls = srcBundle.sources.find((s) => s.providerId === 'netmirror_hls');
          setNetmirrorLanguage(
            nmHls?.selectedLanguage || nmHls?.availableLanguages?.[0] || ''
          );
          setSourcesError(null);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setDetailsError(err instanceof Error ? err.message : 'Unable to load title details.');
        })
        .finally(() => {
          if (active) {
            setIsLoadingDetails(false);
            setIsLoadingSources(false);
          }
        });
    } else {
      api
        .getOnlineTvDetails(tmdbId)
        .then((tvDet) => {
          if (!active) return;
          setTvDetails(tvDet);
          const firstRegular =
            tvDet.seasons.find((s) => s.seasonNumber >= 1) || tvDet.seasons[0];
          const initSeason = firstRegular ? firstRegular.seasonNumber : 1;
          setSelectedSeasonNum(initSeason);
        })
        .catch((err: unknown) => {
          if (!active) return;
          setDetailsError(err instanceof Error ? err.message : 'Unable to load title details.');
        })
        .finally(() => {
          if (active) setIsLoadingDetails(false);
        });
    }

    return () => {
      active = false;
    };
  }, [detailTarget]);

  // Resolve playback sources per selected TV season/episode dynamically (clearing stale episode sources immediately)
  const detailTmdbId = detailTarget?.tmdbId ?? null;
  const detailMediaType = detailTarget?.mediaType ?? null;
  useEffect(() => {
    if (!detailTmdbId || detailMediaType !== 'tv') return;
    let active = true;
    setSourcesBundle(null);
    setSourcesError(null);
    setIsLoadingSources(true);
    api
      .getOnlineMovieSources('tv', detailTmdbId, {
        season: selectedSeasonNum,
        episode: selectedEpisodeNum,
        includeNetmirror: false,
      })
      .then((srcBundle) => {
        if (active) {
          setSourcesBundle(srcBundle);
          const nmHls = srcBundle.sources.find((s) => s.providerId === 'netmirror_hls');
          setNetmirrorLanguage(
            nmHls?.selectedLanguage || nmHls?.availableLanguages?.[0] || ''
          );
          setSourcesError(null);
        }
      })
      .catch((err: unknown) => {
        if (active) {
          setSourcesError(
            err instanceof Error ? err.message : 'Unable to resolve playback sources for this episode.'
          );
        }
      })
      .finally(() => {
        if (active) setIsLoadingSources(false);
      });
    return () => {
      active = false;
    };
  }, [detailTmdbId, detailMediaType, selectedSeasonNum, selectedEpisodeNum]);

  // Fetch TV Season episodes when season changes inside TV details dialog
  useEffect(() => {
    if (!detailTarget || detailTarget.mediaType !== 'tv') return;
    let active = true;
    setIsLoadingSeason(true);
    api
      .getOnlineTvSeason(detailTarget.tmdbId, selectedSeasonNum)
      .then((seasonRes) => {
        if (!active) return;
        setSeasonDetails(seasonRes);
        const firstEp = seasonRes.episodes[0]?.episodeNumber ?? 1;
        setSelectedEpisodeNum(firstEp);
      })
      .catch(() => {
        if (active) setSeasonDetails(null);
      })
      .finally(() => {
        if (active) setIsLoadingSeason(false);
      });

    return () => {
      active = false;
    };
  }, [detailTarget, selectedSeasonNum]);

  // Also load season episodes silently when an active TV selection is playing so Next/Prev Episode works cleanly
  const activeTvSeasonData = useRef<TmdbSeasonDetails | null>(null);
  const [activeSeasonEpisodes, setActiveSeasonEpisodes] = useState<number[]>([]);
  const activeSyncTmdbId = onlineMovieSync?.tmdbId ?? null;
  const activeSyncMediaType = onlineMovieSync?.mediaType ?? null;
  const activeSyncSeasonNum = onlineMovieSync?.seasonNumber ?? null;
  useEffect(() => {
    if (!activeSyncTmdbId || activeSyncMediaType !== 'tv' || !activeSyncSeasonNum) {
      activeTvSeasonData.current = null;
      setActiveSeasonEpisodes([]);
      return;
    }
    let active = true;
    api
      .getOnlineTvSeason(activeSyncTmdbId, activeSyncSeasonNum)
      .then((res) => {
        if (!active) return;
        activeTvSeasonData.current = res;
        setActiveSeasonEpisodes(res.episodes.map((e) => e.episodeNumber));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [activeSyncTmdbId, activeSyncMediaType, activeSyncSeasonNum]);

  const handleSelectForRoom = async (params: {
    mediaType: OnlineMovieMediaType;
    tmdbId: number;
    seasonNumber?: number | null;
    episodeNumber?: number | null;
    providerId?: string | null;
  }) => {
    if (!isRoomAdmin || isSelectingPlayback) return;
    setIsSelectingPlayback(true);
    setActionError(null);
    setDetailsError(null);
    try {
      const updated = await api.selectRoomOnlineMovie(roomCode, {
        mediaType: params.mediaType,
        tmdbId: params.tmdbId,
        seasonNumber: params.seasonNumber ?? undefined,
        episodeNumber: params.episodeNumber ?? undefined,
        providerId: params.providerId ?? undefined,
        progressSeconds: 0,
        language:
          params.providerId === 'netmirror_hls'
            ? netmirrorLanguage || undefined
            : ['nexstream', 'vidsrc'].includes(params.providerId ?? '')
              ? nexstreamLanguage
              : undefined,
      });
      onRoomUpdated(updated);
      setDetailTarget(null);
      setShowPlayerExpanded(true);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unable to start synchronized playback.';
      setDetailsError(msg);
      setActionError(msg);
    } finally {
      setIsSelectingPlayback(false);
    }
  };

  const handleClearSelection = async () => {
    if (!isRoomAdmin || isClearingSelection) return;
    setIsClearingSelection(true);
    setActionError(null);
    try {
      const updated = await api.clearRoomOnlineMovie(roomCode);
      onRoomUpdated(updated);
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Unable to clear room movie.');
    } finally {
      setIsClearingSelection(false);
    }
  };

  // ── YouTube Transport Sync Helpers (when selected source is youtube_iframe) ──
  const beginRemoteApply = useCallback((ms = 950) => {
    remoteApplyUntilRef.current = Date.now() + ms;
  }, []);

  const attemptYtPlay = useCallback(
    (player: YTPlayerInstance, options?: { targetSeconds?: number; ensurePlaying?: boolean }) => {
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
        autoplayTimerRef.current = null;
      }
      try {
        player.playVideo();
      } catch {
        return;
      }
      autoplayTimerRef.current = window.setTimeout(() => {
        autoplayTimerRef.current = null;
        try {
          const st = player.getPlayerState();
          const curSync = latestSyncRef.current;
          if ((options?.ensurePlaying || curSync?.playing) && st !== 1 && st !== 3) {
            beginRemoteApply(1200);
            player.mute();
            setYtMuted(true);
            setYtAutoplayMuted(true);
            const desired = curSync
              ? estimateCalibratedTargetTime({
                  currentTime: curSync.currentTime,
                  playing: curSync.playing,
                  updatedAtMs: curSync.updatedAtMs,
                  clockOffsetMs: latestClockOffsetRef.current,
                  playbackRate: curSync.playbackRate,
                }).targetTime
              : Number(options?.targetSeconds || 0);
            if (desired > 0.3 && Math.abs(Number(player.getCurrentTime?.() || 0) - desired) > 1.0) {
              player.seekTo(desired, true);
              setYtTime(desired);
            }
            player.playVideo();
          }
        } catch {
          // Ignore player teardown
        }
      }, 650);
    },
    [beginRemoteApply]
  );

  const applyTargetToYtPlayer = useCallback(
    (player: YTPlayerInstance, sync: OnlineMovieSyncState, forceSeek = false) => {
      const target = estimateCalibratedTargetTime({
        currentTime: sync.currentTime,
        playing: sync.playing,
        updatedAtMs: sync.updatedAtMs,
        clockOffsetMs: latestClockOffsetRef.current,
        playbackRate: sync.playbackRate,
      });
      let localTime = sync.currentTime;
      let localState = 2;
      let localRate = sync.playbackRate || 1;
      let availRates: number[] | undefined;
      try {
        localTime = Number(player.getCurrentTime() || 0);
        localState = player.getPlayerState();
        localRate = Number(player.getPlaybackRate() || 1);
        availRates = player.getAvailablePlaybackRates?.();
      } catch {
        // Ignore initial startup getter miss
      }
      const decision = computeYouTubeDriftDecision({
        localTime,
        targetTime: target.targetTime,
        localPlaying: localState === 1 || localState === 3,
        remotePlaying: sync.playing,
        localRate,
        remoteRate: target.rate,
        forceSeek,
        availableRates: availRates,
      });
      setDriftMs(Math.round((localTime - target.targetTime) * 1000));

      const needsChange =
        decision.shouldSeek ||
        decision.playStateAction !== null ||
        Math.abs(localRate - decision.targetRate) > 0.04;
      if (!needsChange) return;

      beginRemoteApply(decision.shouldSeek ? 1150 : 800);
      if (decision.shouldSeek) {
        player.seekTo(decision.targetTime, true);
        setYtTime(decision.targetTime);
        setDriftMs(0);
      }
      if (Math.abs(localRate - decision.targetRate) > 0.04) {
        player.setPlaybackRate(decision.targetRate);
      }
      if (decision.playStateAction === 'play') {
        attemptYtPlay(player, { targetSeconds: decision.targetTime });
        setYtPlaying(true);
      } else if (decision.playStateAction === 'pause') {
        player.pauseVideo();
        setYtPlaying(false);
        setYtAutoplayMuted(false);
      }
    },
    [attemptYtPlay, beginRemoteApply]
  );

  const ytSelectionKey =
    onlineMovieSync &&
    onlineMovieSync.playbackTransport === 'youtube_iframe' &&
    onlineMovieSync.youtubeVideoId
      ? `${onlineMovieSync.revision}:${onlineMovieSync.tmdbId}:${onlineMovieSync.youtubeVideoId}`
      : '';

  useEffect(() => {
    const syncSnap = latestSyncRef.current;
    const hostNode = ytHostRef.current;
    if (!ytSelectionKey || !syncSnap?.youtubeVideoId || !hostNode) {
      ytReadyRef.current = false;
      setYtReady(false);
      return;
    }

    let cancelled = false;
    ytReadyRef.current = false;
    setYtReady(false);
    setYtError(null);
    setYtBuffering(false);

    hostNode.innerHTML = '';
    const slot = document.createElement('div');
    slot.className = 'w-full h-full';
    slot.dataset.testid = 'online-movie-youtube-frame';
    hostNode.appendChild(slot);

    loadYouTubeIframeApi()
      .then((YT) => {
        if (cancelled || !ytHostRef.current) return;
        const startAt = Math.max(0, Math.floor(syncSnap.currentTime || 0));
        const inst = new YT.Player(slot, {
          host: 'https://www.youtube-nocookie.com',
          width: '100%',
          height: '100%',
          videoId: syncSnap.youtubeVideoId || undefined,
          playerVars: {
            enablejsapi: 1,
            autoplay: 0,
            controls: isRoomAdmin ? 1 : 0,
            disablekb: isRoomAdmin ? 0 : 1,
            modestbranding: 1,
            rel: 0,
            playsinline: 1,
            origin: window.location.origin,
            ...(startAt > 0 ? { start: startAt } : {}),
          },
          events: {
            onReady: (ev) => {
              if (cancelled) return;
              ytPlayerRef.current = ev.target;
              ytReadyRef.current = true;
              setYtReady(true);
              try {
                const dur = Number(ev.target.getDuration() || 0);
                if (Number.isFinite(dur) && dur > 0) setYtDuration(dur);
                setYtMuted(Boolean(ev.target.isMuted()));
              } catch {
                // Ignore startup getter errors
              }
              const cur = latestSyncRef.current;
              if (cur) {
                applyTargetToYtPlayer(ev.target, cur, true);
                lastAppliedKeyRef.current = `${cur.revision}:${cur.syncSeq}:${cur.operationId || ''}`;
              }
            },
            onStateChange: (ev) => {
              if (cancelled) return;
              const st = Number(ev.data);
              setYtBuffering(st === 3);
              if (st === 1) setYtPlaying(true);
              else if (st === 2 || st === 0) setYtPlaying(false);

              if (!isAdminRef.current || Date.now() < remoteApplyUntilRef.current) return;
              const curSync = latestSyncRef.current;
              if (!curSync) return;
              const curTime = Number(ev.target.getCurrentTime?.() || curSync.currentTime || 0);
              const dur = Number(ev.target.getDuration?.() || curSync.duration || 0);
              const rate = Number(ev.target.getPlaybackRate?.() || 1);

              if (st === 1 && !curSync.playing) {
                const opId = makeMovieOpId('mv_play');
                lastSentOpIdRef.current = opId;
                onSendOnlineMovieSync({
                  action: 'MOVIE_PLAY',
                  currentTime: curTime,
                  playing: true,
                  playbackRate: rate,
                  duration: dur,
                  revision: curSync.revision,
                  operationId: opId,
                });
              } else if ((st === 2 || st === 0) && curSync.playing) {
                const opId = makeMovieOpId('mv_pause');
                lastSentOpIdRef.current = opId;
                onSendOnlineMovieSync({
                  action: 'MOVIE_PAUSE',
                  currentTime: curTime,
                  playing: false,
                  playbackRate: rate,
                  duration: dur,
                  revision: curSync.revision,
                  operationId: opId,
                });
              }
            },
            onError: (ev) => {
              if (!cancelled) setYtError(describeYouTubePlayerError(ev.data));
            },
          },
        });
        ytPlayerRef.current = inst;
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setYtError(err instanceof Error ? err.message : 'Unable to load YouTube IFrame API.');
        }
      });

    return () => {
      cancelled = true;
      ytReadyRef.current = false;
      if (autoplayTimerRef.current !== null) {
        window.clearTimeout(autoplayTimerRef.current);
        autoplayTimerRef.current = null;
      }
      if (ytPlayerRef.current) {
        try {
          ytPlayerRef.current.destroy();
        } catch {
          // Ignore teardown
        }
        ytPlayerRef.current = null;
      }
      hostNode.innerHTML = '';
    };
  }, [ytSelectionKey, isRoomAdmin, applyTargetToYtPlayer, onSendOnlineMovieSync]);

  // Apply remote MOVIE_* sync commands onto YT.Player
  useEffect(() => {
    const player = ytPlayerRef.current;
    if (
      !onlineMovieSync ||
      onlineMovieSync.playbackTransport !== 'youtube_iframe' ||
      !player ||
      !ytReadyRef.current
    ) {
      return;
    }
    const key = `${onlineMovieSync.revision}:${onlineMovieSync.syncSeq}:${onlineMovieSync.operationId || ''}`;
    if (key === lastAppliedKeyRef.current) return;
    lastAppliedKeyRef.current = key;
    if (onlineMovieSync.operationId && lastSentOpIdRef.current === onlineMovieSync.operationId) {
      return;
    }
    const forceSeek = lastSignalAction === 'MOVIE_SEEK' || lastSignalAction === 'SYNC_STATE';
    applyTargetToYtPlayer(player, onlineMovieSync, forceSeek);
  }, [onlineMovieSync, lastSignalAction, applyTargetToYtPlayer]);

  // Periodic Admin heartbeat & Viewer drift correction on YouTube transport
  useEffect(() => {
    if (!ytSelectionKey) return;
    let lastDriftCheck = 0;
    let lastHb = 0;
    const id = window.setInterval(() => {
      const player = ytPlayerRef.current;
      const sync = latestSyncRef.current;
      if (!player || !ytReadyRef.current || !sync) return;
      const now = Date.now();
      let cur = 0;
      let dur = Number(sync.duration || 0);
      let state = 2;
      let rate = 1;
      try {
        cur = Number(player.getCurrentTime() || 0);
        const rawDur = Number(player.getDuration() || 0);
        if (Number.isFinite(rawDur) && rawDur > 0) dur = rawDur;
        state = player.getPlayerState();
        rate = Number(player.getPlaybackRate() || 1);
      } catch {
        return;
      }
      setYtTime(cur);
      if (dur > 0) setYtDuration(dur);
      setYtBuffering(state === 3);
      if (state === 1) setYtPlaying(true);
      else if (state === 2 || state === 0) setYtPlaying(false);

      if (isAdminRef.current) {
        if (state === 1 && now > remoteApplyUntilRef.current && now - lastHb >= 2500) {
          lastHb = now;
          const opId = makeMovieOpId('mv_hb');
          lastSentOpIdRef.current = opId;
          onSendOnlineMovieSync({
            action: 'MOVIE_HEARTBEAT',
            currentTime: cur,
            playing: true,
            playbackRate: rate,
            duration: dur,
            revision: sync.revision,
            operationId: opId,
          });
        }
        return;
      }

      if (state !== 3) {
        const est = estimateCalibratedTargetTime({
          currentTime: sync.currentTime,
          playing: sync.playing,
          updatedAtMs: sync.updatedAtMs,
          clockOffsetMs: latestClockOffsetRef.current,
          playbackRate: sync.playbackRate,
        });
        setDriftMs(Math.round((cur - est.targetTime) * 1000));
      }
      if (now - lastDriftCheck >= 1000 && now > remoteApplyUntilRef.current && state !== 3) {
        lastDriftCheck = now;
        applyTargetToYtPlayer(player, sync, false);
      }
    }, 250);
    return () => window.clearInterval(id);
  }, [ytSelectionKey, applyTargetToYtPlayer, onSendOnlineMovieSync]);

  const handleMovieYtTogglePlay = () => {
    if (!isRoomAdmin || !onlineMovieSync || !ytPlayerRef.current || !ytReady) return;
    const player = ytPlayerRef.current;
    const cur = Number(player.getCurrentTime?.() || ytTime || 0);
    const dur = Number(player.getDuration?.() || ytDuration || 0);
    const nextPlaying = !ytPlaying;
    beginRemoteApply(1200);
    if (nextPlaying) {
      attemptYtPlay(player, { targetSeconds: cur, ensurePlaying: true });
    } else {
      player.pauseVideo();
      setYtAutoplayMuted(false);
    }
    setYtPlaying(nextPlaying);
    const opId = makeMovieOpId(nextPlaying ? 'mv_play' : 'mv_pause');
    lastSentOpIdRef.current = opId;
    onSendOnlineMovieSync({
      action: nextPlaying ? 'MOVIE_PLAY' : 'MOVIE_PAUSE',
      currentTime: cur,
      playing: nextPlaying,
      playbackRate: onlineMovieSync.playbackRate || 1,
      duration: dur,
      revision: onlineMovieSync.revision,
      operationId: opId,
    });
  };

  const handleMovieYtSeek = (seconds: number) => {
    if (!isRoomAdmin || !onlineMovieSync || !ytPlayerRef.current || !ytReady) return;
    const player = ytPlayerRef.current;
    const dur = Number(player.getDuration?.() || ytDuration || 0);
    const clamped = dur > 0 ? Math.max(0, Math.min(dur, seconds)) : Math.max(0, seconds);
    beginRemoteApply(1150);
    player.seekTo(clamped, true);
    setYtTime(clamped);
    const opId = makeMovieOpId('mv_seek');
    lastSentOpIdRef.current = opId;
    onSendOnlineMovieSync({
      action: 'MOVIE_SEEK',
      currentTime: clamped,
      playing: ytPlaying,
      playbackRate: onlineMovieSync.playbackRate || 1,
      duration: dur,
      revision: onlineMovieSync.revision,
      operationId: opId,
    });
  };

  const handleToggleYtMute = () => {
    const player = ytPlayerRef.current;
    if (!player || !ytReady) return;
    if (ytMuted) {
      player.unMute();
      setYtMuted(false);
      setYtAutoplayMuted(false);
    } else {
      player.mute();
      setYtMuted(true);
    }
  };

  const handleEpisodeStep = (delta: -1 | 1) => {
    if (
      !isRoomAdmin ||
      !onlineMovieSync ||
      onlineMovieSync.mediaType !== 'tv' ||
      onlineMovieSync.seasonNumber == null ||
      onlineMovieSync.episodeNumber == null
    ) {
      return;
    }
    const idx = activeSeasonEpisodes.indexOf(onlineMovieSync.episodeNumber);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx < 0 || nextIdx >= activeSeasonEpisodes.length) return;
    const nextEp = activeSeasonEpisodes[nextIdx];
    void handleSelectForRoom({
      mediaType: 'tv',
      tmdbId: onlineMovieSync.tmdbId,
      seasonNumber: onlineMovieSync.seasonNumber,
      episodeNumber: nextEp,
      providerId: onlineMovieSync.providerId,
    });
  };

  const activeGenreList =
    section === 'tv'
      ? (genres?.tv || [])
      : genres?.movie?.length
        ? genres.movie
        : (genres?.all || []);

  const renderPosterCard = (item: TmdbMediaCard) => {
    const posterUrl = buildTmdbImageUrl(item.posterPath, 'w342', imageBase);
    const ratingStr = formatRatingScore(item.voteAverage);

    return (
      <article
        key={`${item.mediaType}-${item.tmdbId}`}
        className="group relative flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-strong)] overflow-hidden transition-colors"
      >
        <button
          type="button"
          aria-label={`Open details for ${item.title}`}
          onClick={() => openTitleDetails(item.mediaType, item.tmdbId)}
          className="text-left flex flex-col flex-1 w-full focus:outline-none cursor-pointer"
        >
          <div className="relative aspect-[2/3] w-full bg-[var(--mb-bg-elevated)] overflow-hidden">
            {posterUrl ? (
              <img
                src={posterUrl}
                alt={item.title}
                loading="lazy"
                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
            ) : (
              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--mb-text-muted)] p-3">
                <Film className="w-8 h-8 opacity-50" aria-hidden="true" />
                <span className="text-[11px] text-center line-clamp-2">{item.title}</span>
              </div>
            )}

            <div className="absolute top-2 left-2">
              <StatusBadge tone={item.mediaType === 'tv' ? 'info' : 'neutral'}>
                {item.mediaType === 'tv' ? 'TV' : 'Movie'}
              </StatusBadge>
            </div>
            {ratingStr && (
              <div className="absolute top-2 right-2">
                <StatusBadge tone="brand">
                  <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                  <span>{ratingStr}</span>
                </StatusBadge>
              </div>
            )}

            {/* Subtle hover reveal */}
            {item.overview && (
              <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-[var(--mb-bg-stage)] via-[var(--mb-bg-stage)]/85 to-transparent opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity">
                <p className="text-[11px] text-white/90 line-clamp-3 leading-snug">
                  {item.overview}
                </p>
              </div>
            )}
          </div>

          <div className="p-2.5 space-y-1">
            <h3 className="text-xs sm:text-sm font-semibold text-[var(--mb-text-primary)] line-clamp-1">
              {item.title}
            </h3>
            <p className="text-[11px] text-[var(--mb-text-muted)]">
              {item.releaseYear || 'Year N/A'}
            </p>
          </div>
        </button>
      </article>
    );
  };

  const activeDetails = detailTarget?.mediaType === 'tv' ? tvDetails : movieDetails;
  const activeHeroUrl = homeFeed?.featured
    ? buildTmdbImageUrl(
        homeFeed.featured.backdropPath || homeFeed.featured.posterPath,
        'w1280',
        imageBase
      )
    : null;

  const canStepPrev =
    Boolean(onlineMovieSync?.mediaType === 'tv') &&
    onlineMovieSync?.episodeNumber != null &&
    activeSeasonEpisodes.indexOf(onlineMovieSync.episodeNumber) > 0;
  const canStepNext =
    Boolean(onlineMovieSync?.mediaType === 'tv') &&
    onlineMovieSync?.episodeNumber != null &&
    activeSeasonEpisodes.indexOf(onlineMovieSync.episodeNumber) >= 0 &&
    activeSeasonEpisodes.indexOf(onlineMovieSync.episodeNumber) < activeSeasonEpisodes.length - 1;

  const renderActiveMoviePlayerSection = (desktopAppMode: boolean) => {
    if (!onlineMovieSync) return null;
    const hideExpandControls = desktopAppMode;
    return (
      <section
        aria-label="Room Online Movie Player"
        data-testid="online-movie-player-area"
        className="border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)]"
      >
        <div className="p-3 sm:px-4 flex flex-wrap items-center justify-between gap-2 border-b border-[var(--mb-border-subtle)]">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <h3 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
              {onlineMovieSync.title}
              {onlineMovieSync.mediaType === 'tv' &&
                onlineMovieSync.seasonNumber != null &&
                onlineMovieSync.episodeNumber != null && (
                  <span className="ml-1.5 text-xs font-normal text-[var(--mb-text-muted)]">
                    S{onlineMovieSync.seasonNumber} · E{onlineMovieSync.episodeNumber}
                    {onlineMovieSync.episodeTitle ? ` · ${onlineMovieSync.episodeTitle}` : ''}
                  </span>
                )}
            </h3>
            <StatusBadge tone={getPlaybackBadgeInfo(onlineMovieSync).tone}>
              {getPlaybackBadgeInfo(onlineMovieSync).label}
            </StatusBadge>
            {onlineMovieSync.playbackTransport === 'youtube_iframe' && (
              <span data-testid="online-movie-sync-status" className="inline-flex">
                <StatusBadge
                  tone={ytError ? 'danger' : ytBuffering ? 'warning' : Math.abs(driftMs) <= 650 ? 'success' : 'warning'}
                >
                  {ytError
                    ? 'Player Error'
                    : ytBuffering
                      ? 'Buffering'
                      : !ytPlaying
                        ? 'Paused · Synced'
                        : Math.abs(driftMs) <= 650
                          ? 'Synced'
                          : `Aligning (${(Math.abs(driftMs) / 1000).toFixed(1)}s)`}
                </StatusBadge>
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Live Room Member Watching Indicator */}
            <div
              data-testid="room-watching-indicator"
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] text-xs text-[var(--mb-text-secondary)]"
            >
              <Users className="w-3.5 h-3.5 text-emerald-500 shrink-0" aria-hidden="true" />
              <span>{onlineWatchers.length} watching</span>
              <span className="inline-flex items-center -space-x-1.5 pl-1">
                {onlineWatchers.slice(0, 4).map((member) => (
                  <UserAvatar
                    key={member.username}
                    username={member.fullName || member.username}
                    size="sm"
                  />
                ))}
              </span>
            </div>

            {!hideExpandControls && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setShowPlayerExpanded((v) => !v)}
              >
                {showPlayerExpanded ? 'Hide Player' : 'Show Player'}
              </Button>
            )}
            {!isRoomAdmin && onlineMovieSync.syncSupported && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  onRequestRoomSync();
                  if (
                    onlineMovieSync.playbackTransport === 'youtube_iframe' &&
                    ytPlayerRef.current &&
                    ytReadyRef.current
                  ) {
                    applyTargetToYtPlayer(ytPlayerRef.current, onlineMovieSync, true);
                  }
                }}
              >
                Re-sync
              </Button>
            )}
            {isRoomAdmin && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                loading={isClearingSelection}
                icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={handleClearSelection}
              >
                Close Player
              </Button>
            )}
          </div>
        </div>

        {(desktopAppMode || showPlayerExpanded) && (
          <div className="p-3 sm:p-4 space-y-3">
            {/* Server Selection Tabs */}
            <div className="flex gap-2 mb-3">
              <Button
                type="button"
                size="sm"
                variant={selectedServer === 'server1' ? 'primary' : 'secondary'}
                onClick={() => setSelectedServer('server1')}
                className="flex-1"
                data-testid={desktopAppMode ? 'desktop-room-server1' : undefined}
              >
                Server 1 – VidSrc
              </Button>
              <Button
                type="button"
                size="sm"
                variant={selectedServer === 'server2' ? 'primary' : 'secondary'}
                onClick={() => setSelectedServer('server2')}
                className="flex-1"
                data-testid={desktopAppMode ? 'desktop-room-server2' : undefined}
              >
                Server 2 (full site)
              </Button>
            </div>

            {ytAutoplayMuted && (
              <AlertBanner tone="info" title="Muted for Browser Autoplay">
                Browser autoplay policy muted playback initially.{' '}
                <button
                  type="button"
                  onClick={handleToggleYtMute}
                  className="underline font-semibold ml-1 text-[var(--mb-text-primary)] cursor-pointer"
                >
                  Click to unmute
                </button>
              </AlertBanner>
            )}

            {onlineMovieSync.playbackTransport === 'youtube_iframe' && onlineMovieSync.youtubeVideoId ? (
              ytError ? (
                <EmptyState
                  icon={<Film className="w-7 h-7" />}
                  title="Trailer Embed Blocked"
                  description={ytError}
                  action={
                    onlineMovieSync.mediaUrl ? (
                      <Button
                        type="button"
                        variant="primary"
                        icon={<ExternalLink className="w-4 h-4" aria-hidden="true" />}
                        onClick={() => openExternalWebsiteSafely(onlineMovieSync.mediaUrl)}
                      >
                        Open on YouTube
                      </Button>
                    ) : undefined
                  }
                />
              ) : (
                <div className="rounded-xl overflow-hidden border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)]">
                  <div className="relative aspect-video max-h-[440px] bg-black">
                    <div ref={ytHostRef} className="w-full h-full" />
                  </div>
                  <div className="p-2.5 sm:px-3 bg-[var(--mb-bg-surface)] border-t border-[var(--mb-border-subtle)] flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono tabular-nums text-[var(--mb-text-secondary)]">
                        {formatYouTubeClock(ytTime)} / {formatYouTubeClock(ytDuration)}
                      </span>
                      {isRoomAdmin && (
                        <>
                          <Button
                            type="button"
                            variant="primary"
                            size="sm"
                            disabled={!ytReady}
                            icon={
                              ytPlaying ? (
                                <Pause className="w-3.5 h-3.5" aria-hidden="true" />
                              ) : (
                                <Play className="w-3.5 h-3.5" aria-hidden="true" />
                              )
                            }
                            onClick={handleMovieYtTogglePlay}
                          >
                            {ytPlaying ? 'Pause' : 'Play'}
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!ytReady}
                            icon={<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => handleMovieYtSeek(ytTime - 10)}
                          >
                            -10s
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!ytReady}
                            icon={<RotateCw className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => handleMovieYtSeek(ytTime + 10)}
                          >
                            +10s
                          </Button>
                        </>
                      )}
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={!ytReady}
                        icon={
                          ytMuted ? (
                            <VolumeX className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <Volume2 className="w-4 h-4" aria-hidden="true" />
                          )
                        }
                        onClick={handleToggleYtMute}
                      >
                        {ytMuted ? 'Unmute' : 'Mute'}
                      </Button>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {isRoomAdmin && onlineMovieSync.mediaType === 'tv' && (
                        <>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!canStepPrev || isSelectingPlayback}
                            icon={<SkipBack className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => handleEpisodeStep(-1)}
                          >
                            Prev Ep
                          </Button>
                          <Button
                            type="button"
                            variant="secondary"
                            size="sm"
                            disabled={!canStepNext || isSelectingPlayback}
                            icon={<SkipForward className="w-3.5 h-3.5" aria-hidden="true" />}
                            onClick={() => handleEpisodeStep(1)}
                          >
                            Next Episode
                          </Button>
                        </>
                      )}
                      <span className="text-[11px] font-mono text-[var(--mb-text-muted)]">
                        By {onlineMovieSync.updatedBy || 'Admin'} · Rev #{onlineMovieSync.revision}
                      </span>
                    </div>
                  </div>
                </div>
              )
            ) : onlineMovieSync.playbackTransport === 'html5_video' && onlineMovieSync.mediaUrl ? (
              <VideoPlayer
                key={`${onlineMovieSync.mediaType}-${onlineMovieSync.tmdbId}-${onlineMovieSync.seasonNumber ?? 0}-${onlineMovieSync.episodeNumber ?? 0}-${onlineMovieSync.providerId}-${onlineMovieSync.revision}`}
                videoUrl={onlineMovieSync.mediaUrl}
                fallbackUrls={onlineMovieSync.fallbackUrls}
                adaptiveSupported={
                  onlineMovieSync.providerId === 'netmirror_hls' ||
                  /\.m3u8(?:$|\?)/i.test(onlineMovieSync.mediaUrl)
                }
                adaptiveManifestType={
                  onlineMovieSync.providerId === 'netmirror_hls' ||
                  /\.m3u8(?:$|\?)/i.test(onlineMovieSync.mediaUrl)
                    ? 'hls'
                    : null
                }
                videoSource="remote"
                isAdmin={isRoomAdmin}
                isHeartbeatEmitter={isRoomAdmin}
                clockOffsetMs={clockOffsetMs}
                currentUsername={currentUsername}
                syncState={{
                  action:
                    onlineMovieSync.lastAction === 'MOVIE_PLAY'
                      ? 'PLAY'
                      : onlineMovieSync.lastAction === 'MOVIE_PAUSE'
                        ? 'PAUSE'
                        : onlineMovieSync.lastAction === 'MOVIE_SEEK'
                          ? 'SEEK'
                          : onlineMovieSync.lastAction === 'MOVIE_HEARTBEAT'
                            ? 'TIME_HEARTBEAT'
                            : 'SYNC_STATE',
                  playing: onlineMovieSync.playing,
                  currentTime: onlineMovieSync.currentTime,
                  duration: onlineMovieSync.duration || undefined,
                  playbackRate: onlineMovieSync.playbackRate || 1,
                  updatedAt: onlineMovieSync.updatedAtMs || Date.now(),
                  syncSeq: onlineMovieSync.syncSeq,
                  playbackRevision: onlineMovieSync.revision,
                  operationId: onlineMovieSync.operationId ?? null,
                  sender: onlineMovieSync.updatedBy ?? undefined,
                }}
                onPlaybackChange={(action, time, extra) => {
                  if (!isRoomAdmin) return;
                  const mapped =
                    action === 'PLAY'
                      ? 'MOVIE_PLAY'
                      : action === 'PAUSE'
                        ? 'MOVIE_PAUSE'
                        : action === 'SEEK'
                          ? 'MOVIE_SEEK'
                          : action === 'TIME_HEARTBEAT'
                            ? 'MOVIE_HEARTBEAT'
                            : null;
                  if (!mapped) return;
                  onSendOnlineMovieSync({
                    action: mapped,
                    currentTime: time,
                    playing: extra?.playing,
                    playbackRate: extra?.playbackRate,
                    duration: extra?.duration,
                    revision: onlineMovieSync.revision,
                    operationId: extra?.operationId || makeMovieOpId('mv_html5'),
                  });
                }}
              />
            ) : onlineMovieSync.playbackTransport === 'verified_iframe' &&
              sanitizeSafeExternalHref(onlineMovieSync.mediaUrl) ? (
              <div className="space-y-2">
                {!onlineMovieSync.syncSupported && (
                  <AlertBanner tone="info" title="Embed-Only Provider (No Synchronized Play/Pause SDK)">
                    Title selection stays synchronized for everyone. Play, pause, and timeline controls remain local inside the provider frame.
                  </AlertBanner>
                )}
                {selectedServer === 'server1' &&
                (onlineMovieSync.providerId === 'vidsrc' ||
                  isProviderUrlForBase(sanitizeSafeExternalHref(onlineMovieSync.mediaUrl))) ? (
                  <VidSrcPlayer
                    key={`${onlineMovieSync.mediaType}-${onlineMovieSync.tmdbId}-${onlineMovieSync.seasonNumber ?? 0}-${onlineMovieSync.episodeNumber ?? 0}-${onlineMovieSync.providerId}-${onlineMovieSync.revision}`}
                    mode={onlineMovieSync.mediaType === 'tv' ? 'tv' : 'movie'}
                    mediaId={String(onlineMovieSync.tmdbId)}
                    title={onlineMovieSync.title}
                    season={onlineMovieSync.seasonNumber ?? 1}
                    episode={onlineMovieSync.episodeNumber ?? 1}
                    tvSeasons={
                      tvDetails?.tmdbId === onlineMovieSync.tmdbId && Array.isArray(tvDetails.seasons)
                        ? tvDetails.seasons.map((s) => ({
                            season: s.seasonNumber,
                            episodes: s.episodeCount,
                            first_episode: 1,
                            last_episode: s.episodeCount,
                          }))
                        : undefined
                    }
                    roomSync={{
                      syncState: onlineMovieSync,
                      lastSignalAction,
                      clockOffsetMs,
                      currentUsername,
                      isController: isRoomAdmin,
                      waitStatus: onlineMovieWaitStatus,
                      onSendSync: onSendOnlineMovieSync,
                      onReportReadiness: onSendOnlineMovieReadiness,
                      onRequestRoomSync,
                    }}
                  />
                ) : selectedServer === 'server2' ? (
                  <NetMirrorEmbedView
                    key={`netmirror-${onlineMovieSync.mediaType}-${onlineMovieSync.tmdbId}-${onlineMovieSync.seasonNumber ?? 0}-${onlineMovieSync.episodeNumber ?? 0}`}
                    roomCode={roomCode}
                    occluded={Boolean(detailTarget)}
                    roomSync={netmirrorRoomSyncProp}
                    onSwitchToServer1={() => setSelectedServer('server1')}
                  />
                ) : (
                  <iframe
                    key={`${onlineMovieSync.mediaType}-${onlineMovieSync.tmdbId}-${onlineMovieSync.seasonNumber ?? 0}-${onlineMovieSync.episodeNumber ?? 0}-${onlineMovieSync.providerId}-${onlineMovieSync.revision}`}
                    src={
                      sanitizeSafeExternalHref(onlineMovieSync.mediaUrl)
                        ? embedProxyUrl(sanitizeSafeExternalHref(onlineMovieSync.mediaUrl)!)
                        : undefined
                    }
                    title={onlineMovieSync.title}
                    allow="autoplay; fullscreen; encrypted-media; picture-in-picture"
                    referrerPolicy="strict-origin-when-cross-origin"
                    allowFullScreen
                    className="w-full aspect-video max-h-[440px] rounded-xl border border-[var(--mb-border-subtle)] bg-black"
                  />
                )}
              </div>
            ) : (
              <EmptyState
                icon={<ShieldAlert className="w-6 h-6" />}
                title="Playback Source Unavailable"
                description="The selected provider cannot play in this room."
              />
            )}
          </div>
        )}
      </section>
    );
  };

  if (isDesktop) {
    return (
      <section
        aria-label="Room Online Movies Server 2"
        data-testid="online-movies-panel"
        className="flex flex-col rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-x-clip min-w-0"
      >
        {selectedServer === 'server1' && onlineMovieSync?.tmdbId ? (
          renderActiveMoviePlayerSection(true)
        ) : (
          <div
            aria-label="Server 2 NetMirror Full Site"
            data-testid="room-netmirror-panel"
            className="p-3 sm:p-4 bg-[var(--mb-bg-elevated)]"
          >
            <NetMirrorEmbedView
              roomCode={roomCode}
              occluded={Boolean(detailTarget)}
              roomSync={netmirrorRoomSyncProp}
              onSwitchToServer1={
                onlineMovieSync?.tmdbId ? () => setSelectedServer('server1') : undefined
              }
            />
          </div>
        )}
      </section>
    );
  }

  return (
    <section
      aria-label="Online Movies Workspace"
      data-testid="online-movies-panel"
      className="flex flex-col rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-x-clip min-w-0"
    >
      {/* Top Cinema Navigation + Search */}
      <header className="p-3 sm:p-4 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <Clapperboard className="w-4 h-4 text-[var(--mb-accent-primary)] shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--mb-text-primary)]">
              Online Movies &amp; TV Series
            </h2>
            <StatusBadge tone="neutral">TMDB Catalog</StatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs text-[var(--mb-text-muted)]">
            <div
              role="group"
              aria-label="Online movies streaming server"
              className="inline-flex items-center gap-1 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-0.5"
            >
              <Button
                type="button"
                size="sm"
                variant={selectedServer === 'server1' ? 'primary' : 'ghost'}
                onClick={() => setSelectedServer('server1')}
                data-testid="room-header-server1"
              >
                Server 1
              </Button>
              <Button
                type="button"
                size="sm"
                variant={selectedServer === 'server2' ? 'primary' : 'ghost'}
                onClick={() => setSelectedServer('server2')}
                data-testid="room-header-server2"
              >
                Server 2 (full site)
              </Button>
            </div>
            {isRoomAdmin ? (
              <span className="inline-flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                Room Admin
              </span>
            ) : (
              <span className="inline-flex items-center gap-1">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                Room Viewer
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div className="max-w-full overflow-x-auto overflow-y-hidden">
            <TabList
              aria-label="Online Movies Navigation"
              role="tablist"
              value={section}
              onChange={(next) => {
                if (
                  next === 'home' ||
                  next === 'movies' ||
                  next === 'tv' ||
                  next === 'trending' ||
                  next === 'search'
                ) {
                  setSection(next);
                  setPage(1);
                }
              }}
            >
              <Tab value="home" label="Home" icon={<Home className="w-3.5 h-3.5" aria-hidden="true" />} />
              <Tab value="movies" label="Movies" icon={<Film className="w-3.5 h-3.5" aria-hidden="true" />} />
              <Tab value="tv" label="TV Series" icon={<Tv className="w-3.5 h-3.5" aria-hidden="true" />} />
              <Tab value="trending" label="Trending" icon={<Flame className="w-3.5 h-3.5" aria-hidden="true" />} />
              <Tab value="search" label="Search" icon={<Search className="w-3.5 h-3.5" aria-hidden="true" />} />
            </TabList>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setSection('search');
              setPage(1);
            }}
            className="flex items-center gap-2 w-full md:w-72"
          >
            <div className="flex-1 min-w-0">
              <InputField
                label="Search movies and TV series"
                hideLabel
                placeholder="Search movies & TV..."
                value={searchInput}
                onChange={(e) => {
                  const val = e.target.value;
                  setSearchInput(val);
                  if (val.trim() && section !== 'search') {
                    setSection('search');
                    setPage(1);
                  }
                }}
              />
            </div>
          </form>
        </div>

        {(section === 'movies' || section === 'tv') && (
          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant={selectedGenreId === null ? 'primary' : 'ghost'}
                onClick={() => {
                  setSelectedGenreId(null);
                  setPage(1);
                }}
              >
                All Genres
              </Button>
              {activeGenreList.slice(0, 8).map((g) => (
                <Button
                  key={g.id}
                  type="button"
                  size="sm"
                  variant={selectedGenreId === g.id ? 'primary' : 'ghost'}
                  onClick={() => {
                    setSelectedGenreId(g.id);
                    setPage(1);
                  }}
                >
                  {g.name}
                </Button>
              ))}
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-[var(--mb-text-muted)] shrink-0">
              <span>Sort</span>
              <select
                aria-label="Sort catalog"
                value={sortBy}
                onChange={(e) => {
                  setSortBy(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] px-2 py-1 text-xs text-[var(--mb-text-primary)]"
              >
                <option value="popularity.desc">Popular</option>
                <option value="vote_average.desc">Top Rated</option>
                <option value={section === 'tv' ? 'first_air_date.desc' : 'primary_release_date.desc'}>
                  Newest
                </option>
              </select>
            </label>
          </div>
        )}

        {actionError && (
          <AlertBanner tone="error" title="Playback Notice" onDismiss={() => setActionError(null)}>
            {actionError}
          </AlertBanner>
        )}
      </header>

      {/* Standalone Room Server 2 (NetMirror Full Site) when no active iframe player holds Server 2 */}
      {selectedServer === 'server2' &&
        !(
          onlineMovieSync &&
          onlineMovieSync.playbackTransport === 'verified_iframe' &&
          sanitizeSafeExternalHref(onlineMovieSync.mediaUrl)
        ) && (
          <section
            aria-label="Server 2 NetMirror Full Site"
            data-testid="room-netmirror-panel"
            className="p-3 sm:p-4 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)]"
          >
            <NetMirrorEmbedView
              roomCode={roomCode}
              occluded={Boolean(detailTarget)}
              roomSync={netmirrorRoomSyncProp}
              onSwitchToServer1={() => setSelectedServer('server1')}
            />
          </section>
        )}

      {/* Active Player Area + Room Member Watching Indicator */}
      {renderActiveMoviePlayerSection(false)}

      {/* Catalog Workspace Canvas */}
      <div className="flex-1 p-4 sm:p-5 space-y-6 bg-[var(--mb-bg-canvas)]">
        {catalogError && !(section === 'search' && searchProvider === 'netmirror') ? (
          <AlertBanner
            tone="warning"
            title="Catalog Service Unavailable"
            action={
              <Button type="button" variant="secondary" size="sm" onClick={reloadCatalog}>
                Retry
              </Button>
            }
          >
            {catalogError}
          </AlertBanner>
        ) : isLoadingCatalog ? (
          <div className="space-y-5" data-testid="online-movies-skeleton">
            <SkeletonBlock className="h-56 rounded-2xl" />
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
              {Array.from({ length: 10 }).map((_, idx) => (
                <SkeletonBlock key={idx} index={idx} className="aspect-[2/3] rounded-xl" />
              ))}
            </div>
          </div>
        ) : section === 'home' && homeFeed ? (
          <div className="space-y-8">
            {/* Featured Hero */}
            {homeFeed.featured && (
              <article className="relative rounded-2xl overflow-hidden border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] min-h-[240px] sm:min-h-[300px] flex items-end">
                {activeHeroUrl && (
                  <img
                    src={activeHeroUrl}
                    alt={homeFeed.featured.title}
                    className="absolute inset-0 w-full h-full object-cover opacity-40"
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--mb-bg-surface)] via-[var(--mb-bg-surface)]/80 to-transparent" />
                <div className="relative z-10 p-5 sm:p-7 max-w-2xl space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <StatusBadge tone="brand">Featured Today</StatusBadge>
                    <StatusBadge tone="info">
                      {homeFeed.featured.mediaType === 'tv' ? 'TV Series' : 'Movie'}
                    </StatusBadge>
                    {homeFeed.featured.releaseYear && (
                      <StatusBadge tone="neutral">{homeFeed.featured.releaseYear}</StatusBadge>
                    )}
                    {formatRatingScore(homeFeed.featured.voteAverage) && (
                      <StatusBadge tone="success">
                        <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>{formatRatingScore(homeFeed.featured.voteAverage)}</span>
                      </StatusBadge>
                    )}
                  </div>
                  <h3 className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)] tracking-tight">
                    {homeFeed.featured.title}
                  </h3>
                  {homeFeed.featured.overview && (
                    <p className="text-xs sm:text-sm text-[var(--mb-text-secondary)] line-clamp-3 leading-relaxed">
                      {homeFeed.featured.overview}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <Button
                      type="button"
                      variant="primary"
                      size="md"
                      icon={<Info className="w-4 h-4" aria-hidden="true" />}
                      onClick={() =>
                        openTitleDetails(homeFeed.featured!.mediaType, homeFeed.featured!.tmdbId)
                      }
                    >
                      Details &amp; Watch Sources
                    </Button>
                  </div>
                </div>
              </article>
            )}

            {[
              {
                key: 'trending',
                title: 'Trending Now',
                items: Array.isArray(homeFeed?.sections?.trending) ? homeFeed.sections.trending : [],
              },
              {
                key: 'popularMovies',
                title: 'Popular Movies',
                items: Array.isArray(homeFeed?.sections?.popularMovies)
                  ? homeFeed.sections.popularMovies
                  : [],
              },
              {
                key: 'topRatedMovies',
                title: 'Top Rated Movies',
                items: Array.isArray(homeFeed?.sections?.topRatedMovies)
                  ? homeFeed.sections.topRatedMovies
                  : [],
              },
              {
                key: 'upcomingMovies',
                title: 'Upcoming & Recently Released',
                items: Array.isArray(homeFeed?.sections?.upcomingMovies)
                  ? homeFeed.sections.upcomingMovies
                  : [],
              },
              {
                key: 'popularTv',
                title: 'Popular TV Series',
                items: Array.isArray(homeFeed?.sections?.popularTv) ? homeFeed.sections.popularTv : [],
              },
            ].map((row) =>
              row.items.length > 0 ? (
                <section key={row.key} className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm sm:text-base font-semibold text-[var(--mb-text-primary)]">
                      {row.title}
                    </h3>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                    {row.items.slice(0, 10).map(renderPosterCard)}
                  </div>
                </section>
              ) : null
            )}
          </div>
        ) : section === 'search' ? (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-[var(--mb-border-subtle)]">
              <div className="inline-flex items-center gap-1.5">
                <Button
                  type="button"
                  size="sm"
                  variant={searchProvider === 'tmdb' ? 'primary' : 'secondary'}
                  onClick={() => setSearchProvider('tmdb')}
                >
                  Server 1: TMDB Search
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant={searchProvider === 'netmirror' ? 'primary' : 'secondary'}
                  onClick={() => setSearchProvider('netmirror')}
                >
                  Server 2: NetMirror Metadata
                </Button>
              </div>
              {searchProvider === 'netmirror' && (
                <span className="text-[11px] text-[var(--mb-text-muted)]">
                  Live metadata lookup (movies &amp; TV)
                </span>
              )}
            </div>

            {!debouncedQuery ? (
              <EmptyState
                icon={<Search className="w-7 h-7" />}
                title="Search Movies & TV Series"
                description="Type any movie or TV series title in the search bar above to browse metadata, trailers, cast, and authorized sources."
              />
            ) : searchProvider === 'netmirror' ? (
              isLoadingNetmirrorSearch ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-4">
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <SkeletonBlock key={idx} index={idx} className="aspect-[2/3] rounded-xl" />
                  ))}
                </div>
              ) : netmirrorSearchError ? (
                <AlertBanner tone="warning" title="NetMirror Search Unavailable">
                  {netmirrorSearchError}
                </AlertBanner>
              ) : netmirrorSearchItems.length === 0 ? (
                <EmptyState
                  icon={<Film className="w-7 h-7" />}
                  title="No NetMirror Matches Found"
                  description="Try a different movie or series title, or switch to Server 1: TMDB Search."
                />
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                  {netmirrorSearchItems.map((item) => {
                    const cardKey = `${item.mediaType}-${item.id ?? item.imdbId ?? item.title}`;
                    const canOpenDetails = item.id !== null;
                    const imgBroken = Boolean(brokenPosterKeys[cardKey]);
                    return (
                      <article
                        key={cardKey}
                        className="group relative flex flex-col rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-strong)] overflow-hidden transition-colors"
                      >
                        <button
                          type="button"
                          disabled={!canOpenDetails}
                          aria-label={`Open details for ${item.title}`}
                          onClick={() => {
                            if (item.id !== null) openTitleDetails(item.mediaType, item.id);
                          }}
                          className="text-left flex flex-col flex-1 w-full focus:outline-none cursor-pointer disabled:cursor-default"
                        >
                          <div className="relative aspect-[2/3] w-full bg-[var(--mb-bg-elevated)] overflow-hidden">
                            {item.imageUrl && !imgBroken ? (
                              <img
                                src={item.imageUrl}
                                alt={item.title}
                                loading="lazy"
                                onError={() =>
                                  setBrokenPosterKeys((prev) => ({ ...prev, [cardKey]: true }))
                                }
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                            ) : (
                              <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--mb-text-muted)] p-3">
                                <Film className="w-8 h-8 opacity-50" aria-hidden="true" />
                                <span className="text-[11px] text-center line-clamp-2">
                                  {item.title}
                                </span>
                              </div>
                            )}
                            <div className="absolute top-2 left-2">
                              <StatusBadge tone={item.mediaType === 'tv' ? 'info' : 'neutral'}>
                                {item.mediaType === 'tv' ? 'TV' : 'Movie'}
                              </StatusBadge>
                            </div>
                            {item.rating !== null && item.rating > 0 && (
                              <div className="absolute top-2 right-2">
                                <StatusBadge tone="brand">
                                  <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                                  <span>{item.rating.toFixed(1)}</span>
                                </StatusBadge>
                              </div>
                            )}
                          </div>
                          <div className="p-2.5 space-y-1">
                            <h3 className="text-xs sm:text-sm font-semibold text-[var(--mb-text-primary)] line-clamp-1">
                              {item.title}
                            </h3>
                            <p className="text-[11px] text-[var(--mb-text-muted)] truncate">
                              {item.year || 'Year N/A'}
                              {item.imdbId ? ` · ${item.imdbId}` : ''}
                            </p>
                          </div>
                        </button>
                      </article>
                    );
                  })}
                </div>
              )
            ) : gridData && Array.isArray(gridData.results) && gridData.results.length > 0 ? (
              <div className="space-y-6">
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
                  {gridData.results.map(renderPosterCard)}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--mb-border-subtle)]">
                  <span className="text-xs text-[var(--mb-text-muted)]">
                    Page {gridData.page ?? 1} of {gridData.totalPages ?? 1} (
                    {Number(gridData.totalResults ?? gridData.results.length ?? 0).toLocaleString()} results)
                  </span>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={page <= 1}
                      icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      Previous
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      disabled={!gridData.hasMore}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      <span>Next</span>
                      <ChevronRight className="w-4 h-4" aria-hidden="true" />
                    </Button>
                  </div>
                </div>
              </div>
            ) : (
              <EmptyState
                icon={<Film className="w-7 h-7" />}
                title="No Matching Titles Found"
                description="Try a different search query or switch between Server 1 (TMDB) and Server 2 (NetMirror)."
              />
            )}
          </div>
        ) : gridData && Array.isArray(gridData.results) && gridData.results.length > 0 ? (
          <div className="space-y-6">
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 xl:grid-cols-5 gap-3 sm:gap-4">
              {gridData.results.map(renderPosterCard)}
            </div>

            {/* Pagination Footer */}
            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[var(--mb-border-subtle)]">
              <span className="text-xs text-[var(--mb-text-muted)]">
                Page {gridData.page ?? 1} of {gridData.totalPages ?? 1} (
                {Number(gridData.totalResults ?? gridData.results.length ?? 0).toLocaleString()} results)
              </span>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  icon={<ChevronLeft className="w-4 h-4" aria-hidden="true" />}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  Previous
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  disabled={!gridData.hasMore}
                  onClick={() => setPage((p) => p + 1)}
                >
                  <span>Next</span>
                  <ChevronRight className="w-4 h-4" aria-hidden="true" />
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <EmptyState
            icon={<Film className="w-7 h-7" />}
            title="No Matching Titles Found"
            description="Try a different search query, clear genre filters, or switch categories."
          />
        )}
      </div>

      {/* TMDB & JustWatch Required Attribution Footer */}
      <footer className="px-4 py-2.5 border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[var(--mb-text-muted)]">
        <div className="flex flex-wrap items-center gap-2">
          <svg
            viewBox="0 0 64 16"
            className="h-3 w-auto text-[var(--mb-text-secondary)] shrink-0"
            role="img"
            aria-label="TMDB"
          >
            <rect x="0" y="1" width="28" height="14" rx="7" fill="currentColor" opacity="0.2" />
            <text x="14" y="11" textAnchor="middle" fontSize="8" fontWeight="700" fill="currentColor" fontFamily="sans-serif">
              TMDB
            </text>
          </svg>
          <span>
            {config?.attributionText ||
              'This product uses the TMDB API but is not endorsed or certified by TMDB.'}
          </span>
        </div>
        <span>Catalog metadata does not guarantee playback availability.</span>
      </footer>

      {/* Title Details & Episode Selection Modal */}
      <Dialog
        open={Boolean(detailTarget)}
        onClose={() => setDetailTarget(null)}
        title={activeDetails?.title || 'Title Details'}
        subtitle={
          detailTarget?.mediaType === 'tv'
            ? 'TV Series · Seasons, Episodes & Authorized Sources'
            : 'Movie · Metadata & Authorized Sources'
        }
        maxWidthClass="max-w-4xl"
      >
        {isLoadingDetails ? (
          <div className="space-y-4">
            <SkeletonBlock className="h-44 rounded-xl" />
            <SkeletonBlock className="h-24 rounded-xl" />
          </div>
        ) : detailsError && !activeDetails ? (
          <AlertBanner tone="error" title="Failed to Load Title Details">
            {detailsError}
          </AlertBanner>
        ) : activeDetails ? (
          <div className="space-y-6">
            {detailsError && (
              <AlertBanner tone="warning" title="Playback Action Notice">
                {detailsError}
              </AlertBanner>
            )}

            {/* Backdrop + Poster Header */}
            <div className="relative rounded-xl overflow-hidden border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-4 sm:p-5">
              {buildTmdbImageUrl(activeDetails.backdropPath, 'w1280', imageBase) && (
                <img
                  src={buildTmdbImageUrl(activeDetails.backdropPath, 'w1280', imageBase)!}
                  alt={activeDetails.title}
                  className="absolute inset-0 w-full h-full object-cover opacity-20"
                />
              )}
              <div className="relative z-10 flex flex-col sm:flex-row gap-4">
                {buildTmdbImageUrl(activeDetails.posterPath, 'w342', imageBase) && (
                  <img
                    src={buildTmdbImageUrl(activeDetails.posterPath, 'w342', imageBase)!}
                    alt={activeDetails.title}
                    className="w-28 sm:w-36 aspect-[2/3] object-cover rounded-lg border border-[var(--mb-border-subtle)] shrink-0"
                  />
                )}
                <div className="space-y-2.5 flex-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-lg font-bold text-[var(--mb-text-primary)]">
                      {activeDetails.title}
                    </h3>
                    {formatRatingScore(activeDetails.voteAverage) && (
                      <StatusBadge tone="success">
                        <Star className="w-3 h-3 fill-current" aria-hidden="true" />
                        <span>{formatRatingScore(activeDetails.voteAverage)}</span>
                      </StatusBadge>
                    )}
                  </div>
                  {activeDetails.tagline && (
                    <p className="text-xs italic text-[var(--mb-text-muted)]">
                      {activeDetails.tagline}
                    </p>
                  )}
                  <div className="flex flex-wrap items-center gap-3 text-xs text-[var(--mb-text-secondary)]">
                    {activeDetails.releaseDate && (
                      <span className="inline-flex items-center gap-1">
                        <Calendar className="w-3.5 h-3.5" aria-hidden="true" />
                        {activeDetails.releaseDate}
                      </span>
                    )}
                    {formatMovieRuntime(activeDetails.runtime) && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5" aria-hidden="true" />
                        {formatMovieRuntime(activeDetails.runtime)}
                      </span>
                    )}
                  </div>
                  {Array.isArray(activeDetails.genres) && activeDetails.genres.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {activeDetails.genres.map((g) => (
                        <StatusBadge key={g.id} tone="neutral">
                          {g.name}
                        </StatusBadge>
                      ))}
                    </div>
                  )}
                  <p className="text-xs sm:text-sm text-[var(--mb-text-secondary)] leading-relaxed">
                    {activeDetails.overview || 'No synopsis available from TMDB.'}
                  </p>
                </div>
              </div>
            </div>

            {/* Playback Providers (Strictly Separated from Metadata) */}
            {(isLoadingSources || sourcesError || sourcesBundle) && (
              <section className="rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Playback Providers &amp; Watch Options
                  </h4>
                  {!isLoadingSources && sourcesBundle && !sourcesBundle.hasAuthorizedFullSource && (
                    <StatusBadge tone="warning">
                      No Full-Movie Stream Licensed Here
                    </StatusBadge>
                  )}
                </div>

                {isLoadingSources ? (
                  <div className="space-y-2" data-testid="online-movie-sources-loading">
                    <SkeletonBlock className="h-14 rounded-lg" />
                    <SkeletonBlock className="h-14 rounded-lg" />
                  </div>
                ) : sourcesError ? (
                  <AlertBanner tone="warning" title="Playback Source Resolution Unavailable">
                    {sourcesError}
                  </AlertBanner>
                ) : sourcesBundle ? (
                  <>
                    {sourcesBundle.unavailableMessage && (
                      <AlertBanner tone="info" title="Metadata Only">
                        {sourcesBundle.unavailableMessage}
                      </AlertBanner>
                    )}

                    <div className="space-y-2">
                      {(Array.isArray(sourcesBundle.sources) ? sourcesBundle.sources : []).map((src: ResolvedMovieSource) => {
                        const badge = getPlaybackBadgeInfo(src);
                        return (
                          <div
                            key={src.providerId}
                            className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-3 flex flex-wrap items-center justify-between gap-3"
                          >
                            <div className="space-y-1 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-xs sm:text-sm font-medium text-[var(--mb-text-primary)]">
                                  {src.providerLabel}
                                </span>
                                <StatusBadge tone={badge.tone}>{badge.label}</StatusBadge>
                                {!src.syncSupported && (
                                  <StatusBadge tone="neutral">Sync Unavailable</StatusBadge>
                                )}
                              </div>
                              {src.unavailableReason && (
                                <p className="text-xs text-[var(--mb-text-muted)]">
                                  {src.unavailableReason}
                                </p>
                              )}
                              {src.attribution && (
                                <p className="text-[11px] text-[var(--mb-text-muted)]">
                                  {src.attribution}
                                </p>
                              )}
                            </div>

                            <div className="flex items-center gap-2 shrink-0">
                              {src.providerId === 'netmirror_hls' &&
                              src.playable &&
                              isRoomAdmin &&
                              Array.isArray(src.availableLanguages) &&
                              src.availableLanguages.length > 0 && (
                                <label className="flex items-center gap-2 text-xs text-[var(--mb-text-muted)]">
                                  Dub Language
                                  <select
                                    aria-label="NetMirror dub language"
                                    className="rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] px-2 py-1.5 text-xs text-[var(--mb-text-primary)]"
                                    value={netmirrorLanguage || src.selectedLanguage || src.availableLanguages[0]}
                                    onChange={(e) => setNetmirrorLanguage(e.target.value)}
                                  >
                                    {src.availableLanguages.map((lang) => (
                                      <option key={lang} value={lang}>
                                        {lang}
                                      </option>
                                    ))}
                                  </select>
                                </label>
                              )}

                            {['nexstream', 'vidsrc'].includes(src.providerId) && src.playable && isRoomAdmin && (
                                <label className="flex items-center gap-2 text-xs text-[var(--mb-text-muted)]">
                                  Language
                                  <select
                                    aria-label="Playback language"
                                    className="rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] px-2 py-1.5 text-xs text-[var(--mb-text-primary)]"
                                    value={nexstreamLanguage}
                                    onChange={(e) => setNexstreamLanguage(e.target.value)}
                                  >
                                    <option value="en">English</option>
                                    <option value="es">Español</option>
                                    <option value="fr">Français</option>
                                    <option value="de">Deutsch</option>
                                    <option value="it">Italiano</option>
                                    <option value="pt">Português</option>
                                    <option value="ja">日本語</option>
                                    <option value="ko">한국어</option>
                                    <option value="zh">中文</option>
                                    <option value="ar">العربية</option>
                                    <option value="hi">हिन्दी</option>
                                    <option value="ta">தமிழ் (Tamil)</option>
                                    <option value="te">తెలుగు (Telugu)</option>
                                    <option value="ml">മലയാളം (Malayalam)</option>
                                    <option value="bn">বাংলা (Bengali)</option>
                                    <option value="kn">ಕನ್ನಡ (Kannada)</option>
                                    <option value="pa">ਪੰਜਾਬੀ (Punjabi)</option>
                                  </select>
                                </label>
                              )}
                              {src.playable ? (
                                isRoomAdmin ? (
                                  <Button
                                    type="button"
                                    variant="primary"
                                    size="sm"
                                    loading={isSelectingPlayback}
                                    icon={<Play className="w-3.5 h-3.5" aria-hidden="true" />}
                                    onClick={() =>
                                      handleSelectForRoom({
                                        mediaType: activeDetails.mediaType,
                                        tmdbId: activeDetails.tmdbId,
                                        seasonNumber:
                                          activeDetails.mediaType === 'tv' ? selectedSeasonNum : null,
                                        episodeNumber:
                                          activeDetails.mediaType === 'tv' ? selectedEpisodeNum : null,
                                        providerId: src.providerId,
                                      })
                                    }
                                  >
                                    {src.fullTitlePlayback ? 'Watch Together' : 'Watch Trailer Together'}
                                  </Button>
                                ) : (
                                  <span className="text-xs text-[var(--mb-text-muted)]">
                                    Ask Room Admin to start
                                  </span>
                                )
                              ) : (
                                <StatusBadge tone="neutral">Disabled / Unavailable</StatusBadge>
                              )}
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Regional Legal Watch Providers (JustWatch via TMDB) */}
                    {sourcesBundle.hasExternalWatchProviders && sourcesBundle.watchProviders && (
                      <div className="pt-2 border-t border-[var(--mb-border-subtle)] space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mb-text-muted)]">
                          <span>
                            Where to Watch ({sourcesBundle.watchProviders.region}) —{' '}
                            {sourcesBundle.watchProviders.attribution}
                          </span>
                          {sourcesBundle.watchProviders.link && (
                            <Button
                              type="button"
                              variant="secondary"
                              size="sm"
                              icon={<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />}
                              onClick={() => openExternalWebsiteSafely(sourcesBundle.watchProviders.link)}
                            >
                              View Official Watch Links
                            </Button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1.5">
                          {[
                            ...(Array.isArray(sourcesBundle.watchProviders.flatrate)
                              ? sourcesBundle.watchProviders.flatrate
                              : []),
                            ...(Array.isArray(sourcesBundle.watchProviders.free)
                              ? sourcesBundle.watchProviders.free
                              : []),
                            ...(Array.isArray(sourcesBundle.watchProviders.rent)
                              ? sourcesBundle.watchProviders.rent
                              : []),
                            ...(Array.isArray(sourcesBundle.watchProviders.buy)
                              ? sourcesBundle.watchProviders.buy
                              : []),
                          ]
                            .slice(0, 10)
                            .map((wp, idx) => (
                              <StatusBadge key={`${wp.providerId}-${idx}`} tone="neutral">
                                {wp.providerName}
                              </StatusBadge>
                            ))}
                        </div>
                      </div>
                    )}
                  </>
                ) : null}
              </section>
            )}

            {/* TV Series Seasons & Episode Selection */}
            {detailTarget?.mediaType === 'tv' &&
              tvDetails &&
              Array.isArray(tvDetails.seasons) &&
              tvDetails.seasons.length > 0 && (
              <section className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h4 className="text-sm font-semibold text-[var(--mb-text-primary)]">
                    Seasons &amp; Episodes
                  </h4>
                  <div className="flex flex-wrap gap-1.5">
                    {tvDetails.seasons.map((s) => (
                      <Button
                        key={s.seasonNumber}
                        type="button"
                        size="sm"
                        variant={selectedSeasonNum === s.seasonNumber ? 'primary' : 'secondary'}
                        onClick={() => setSelectedSeasonNum(s.seasonNumber)}
                      >
                        {s.name}
                      </Button>
                    ))}
                  </div>
                </div>

                {isLoadingSeason ? (
                  <SkeletonBlock className="h-28 rounded-xl" />
                ) : seasonDetails &&
                  Array.isArray(seasonDetails.episodes) &&
                  seasonDetails.episodes.length > 0 ? (
                  <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                    {seasonDetails.episodes.map((ep) => {
                      const isChosen = selectedEpisodeNum === ep.episodeNumber;
                      const stillUrl = buildTmdbImageUrl(ep.stillPath, 'w342', imageBase);
                      return (
                        <button
                          key={ep.id}
                          type="button"
                          onClick={() => setSelectedEpisodeNum(ep.episodeNumber)}
                          className={`w-full text-left rounded-lg border p-2.5 flex items-start gap-3 transition-colors cursor-pointer ${
                            isChosen
                              ? 'border-[var(--mb-accent-primary)] bg-[var(--mb-brand-soft)]'
                              : 'border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)]'
                          }`}
                        >
                          {stillUrl && (
                            <img
                              src={stillUrl}
                              alt={ep.name}
                              loading="lazy"
                              className="w-24 aspect-video object-cover rounded shrink-0"
                            />
                          )}
                          <div className="min-w-0 flex-1 space-y-1">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[var(--mb-text-primary)]">
                                E{ep.episodeNumber} · {ep.name}
                              </span>
                              <span className="text-[11px] text-[var(--mb-text-muted)]">
                                {ep.runtime ? `${ep.runtime}m` : ep.airDate || ''}
                              </span>
                            </div>
                            {ep.overview && (
                              <p className="text-[11px] text-[var(--mb-text-muted)] line-clamp-2">
                                {ep.overview}
                              </p>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                ) : (
                  <p className="text-xs text-[var(--mb-text-muted)]">
                    Episode details unavailable for this season.
                  </p>
                )}
              </section>
            )}

            {/* Cast Strip */}
            {Array.isArray(activeDetails.cast) && activeDetails.cast.length > 0 && (
              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-[var(--mb-text-primary)]">Top Cast</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {activeDetails.cast.slice(0, 8).map((person) => (
                    <div
                      key={person.id}
                      className="rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-2 flex items-center gap-2 min-w-0"
                    >
                      <UserAvatar
                        username={person.name}
                        src={buildTmdbImageUrl(person.profilePath, 'w185', imageBase) || undefined}
                        size="sm"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-medium text-[var(--mb-text-primary)] truncate">
                          {person.name}
                        </p>
                        {person.character && (
                          <p className="text-[11px] text-[var(--mb-text-muted)] truncate">
                            {person.character}
                          </p>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* Similar Titles */}
            {Array.isArray(activeDetails.similar) && activeDetails.similar.length > 0 && (
              <section className="space-y-2">
                <h4 className="text-sm font-semibold text-[var(--mb-text-primary)]">Similar Titles</h4>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {activeDetails.similar.slice(0, 4).map(renderPosterCard)}
                </div>
              </section>
            )}
          </div>
        ) : null}
      </Dialog>
    </section>
  );
};

export default OnlineMoviesPanel;
