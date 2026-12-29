import { NETMIRROR_API_BASE } from '../../config/netmirror.ts';
import { sanitizeResolverBaseUrl } from '../settings.ts';

export interface NetMirrorVariantItem {
  language: string;
  subjectId?: string;
  detailPath?: string;
}

export interface NetMirrorVariantsResponse {
  defaultSubjectId?: string;
  variants: NetMirrorVariantItem[];
}

export interface NetMirrorDubItem {
  language?: string;
  name?: string;
  label?: string;
  subjectId?: string;
  url?: string;
}

export interface NetMirrorStreamEntry {
  url: string;
  quality?: string | number;
  label?: string;
}

export interface NetMirrorStreamPayload {
  ok?: boolean;
  reason?: string;
  language?: string;
  availableLanguages: string[];
  dubs: NetMirrorDubItem[];
  selected: number;
  streams: NetMirrorStreamEntry[];
  proxyUrl?: string;
  upstreamProxyUrl?: string;
}

export type NetMirrorStreamResult =
  | {
      ok: true;
      data: NetMirrorStreamPayload;
      candidates: NetMirrorPlaybackCandidate[];
    }
  | {
      ok: false;
      status: number;
      reason: string;
      availableLanguages: string[];
    };

export interface NetMirrorPlaybackCandidate {
  hop: 'selected' | 'proxy' | 'upstreamProxy';
  url: string;
}

const VARIANTS_CACHE_TTL_MS = 5 * 60 * 1000;
const variantsCache = new Map<string, { expiresAt: number; value: NetMirrorVariantsResponse }>();
const inflightVariants = new Map<string, Promise<NetMirrorVariantsResponse>>();

export function resolveEffectiveNetMirrorBase(overrideUrl?: string | null): string {
  const override = sanitizeResolverBaseUrl(overrideUrl || '');
  if (override) return override;
  return sanitizeResolverBaseUrl(NETMIRROR_API_BASE);
}

function getRelativeBaseOrigin(): string {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return window.location.origin.replace(/\/+$/, '');
  }
  return 'http://127.0.0.1';
}

function buildEndpointUrl(cleanBase: string, endpoint: '/variants' | '/stream'): URL {
  const normalized = cleanBase.replace(/\/+$/, '');
  if (normalized.startsWith('/')) {
    return new URL(`${normalized}${endpoint}`, `${getRelativeBaseOrigin()}/`);
  }
  return new URL(`${normalized}${endpoint}`);
}

function formatEndpointFetchTarget(url: URL, cleanBase: string): string {
  return cleanBase.trim().startsWith('/') ? `${url.pathname}${url.search}` : url.href;
}

function resolveCandidateUrl(raw: unknown, baseUrl: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    // Handle relative proxy paths like '/nm' - use current origin as base
    const normalizedBase = baseUrl.replace(/\/+$/, '');
    const baseUrlBase = normalizedBase.startsWith('/') ? getRelativeBaseOrigin() : normalizedBase;
    const resolved = trimmed.startsWith('/')
      ? new URL(trimmed, `${baseUrlBase}/`)
      : new URL(trimmed);
    const isHttps = resolved.protocol === 'https:';
    const isLoopbackHttp =
      resolved.protocol === 'http:' &&
      (resolved.hostname === '127.0.0.1' || resolved.hostname === 'localhost');
    if (!isHttps && !isLoopbackHttp) return null;
    if (resolved.username || resolved.password) return null;
    return resolved.href;
  } catch {
    return null;
  }
}

export function normalizeAvailableLanguages(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    let lang = '';
    if (typeof item === 'string') {
      lang = item.trim();
    } else if (item && typeof item === 'object') {
      const rec = item as Record<string, unknown>;
      const cand = rec.language ?? rec.name ?? rec.label;
      if (typeof cand === 'string') lang = cand.trim();
    }
    if (lang && !seen.has(lang)) {
      seen.add(lang);
      out.push(lang);
    }
  }
  return out;
}

export function mergeNetMirrorLanguages(
  variants: readonly NetMirrorVariantItem[],
  availableLanguages: readonly string[] = [],
  dubs: readonly NetMirrorDubItem[] = []
): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  const push = (raw: string | undefined) => {
    const clean = typeof raw === 'string' ? raw.trim() : '';
    if (clean && !seen.has(clean)) {
      seen.add(clean);
      out.push(clean);
    }
  };
  for (const v of variants) push(v.language);
  for (const lang of availableLanguages) push(lang);
  for (const d of dubs) push(d.language ?? d.name ?? d.label);
  return out;
}

export function resolveDefaultVariantLanguage(response: NetMirrorVariantsResponse): string {
  if (response.defaultSubjectId) {
    const matched = response.variants.find(
      (v) => v.subjectId && v.subjectId === response.defaultSubjectId
    );
    if (matched?.language) return matched.language;
  }
  return response.variants[0]?.language || '';
}

/**
 * Mandatory fallback order per spec:
 * selected.url -> proxyUrl -> upstreamProxyUrl
 */
export function buildNetMirrorPlaybackCandidates(
  payload: Pick<NetMirrorStreamPayload, 'streams' | 'selected' | 'proxyUrl' | 'upstreamProxyUrl'>,
  baseUrl: string
): NetMirrorPlaybackCandidate[] {
  const streams = Array.isArray(payload.streams) ? payload.streams : [];
  const idx =
    typeof payload.selected === 'number' &&
    Number.isInteger(payload.selected) &&
    payload.selected >= 0 &&
    payload.selected < streams.length
      ? payload.selected
      : 0;

  const rawEntries: Array<{ hop: NetMirrorPlaybackCandidate['hop']; raw: unknown }> = [
    { hop: 'selected', raw: streams[idx]?.url },
    { hop: 'proxy', raw: payload.proxyUrl },
    { hop: 'upstreamProxy', raw: payload.upstreamProxyUrl },
  ];

  const seenUrls = new Set<string>();
  const out: NetMirrorPlaybackCandidate[] = [];
  for (const entry of rawEntries) {
    const safeUrl = resolveCandidateUrl(entry.raw, baseUrl);
    if (safeUrl && !seenUrls.has(safeUrl)) {
      seenUrls.add(safeUrl);
      out.push({ hop: entry.hop, url: safeUrl });
    }
  }
  return out;
}

function raceWithSignal<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) {
    return Promise.reject(new DOMException('The operation was aborted.', 'AbortError'));
  }
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('The operation was aborted.', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(
      (value) => {
        signal.removeEventListener('abort', onAbort);
        resolve(value);
      },
      (err) => {
        signal.removeEventListener('abort', onAbort);
        reject(err);
      }
    );
  });
}

export async function fetchNetMirrorVariants(
  baseUrl: string,
  params: { tmdbId: string | number; type: 'movie' | 'tv'; signal?: AbortSignal }
): Promise<NetMirrorVariantsResponse> {
  const cleanBase = sanitizeResolverBaseUrl(baseUrl);
  if (!cleanBase) {
    return { variants: [] };
  }
  const cleanId = encodeURIComponent(String(params.tmdbId).trim());
  const cacheKey = `${cleanBase}:${params.type}:${cleanId}`;

  const cached = variantsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  let task = inflightVariants.get(cacheKey);
  if (!task) {
    const variantsUrl = buildEndpointUrl(cleanBase, '/variants');
    variantsUrl.searchParams.set('tmdbId', String(params.tmdbId).trim());
    variantsUrl.searchParams.set('type', params.type);
    const url = formatEndpointFetchTarget(variantsUrl, cleanBase);
    task = (async (): Promise<NetMirrorVariantsResponse> => {
      try {
        const response = await fetch(url, {
          method: 'GET',
          mode: 'cors',
        });
        if (response.status === 404) {
          const empty: NetMirrorVariantsResponse = { variants: [] };
          variantsCache.set(cacheKey, {
            expiresAt: Date.now() + VARIANTS_CACHE_TTL_MS,
            value: empty,
          });
          return empty;
        }
        if (!response.ok) {
          throw new Error(`Variants lookup failed (${response.status})`);
        }
        const raw = (await response.json()) as Record<string, unknown>;
        const rawVariants = Array.isArray(raw?.variants) ? raw.variants : [];
        const variants: NetMirrorVariantItem[] = [];
        for (const entry of rawVariants) {
          if (!entry || typeof entry !== 'object') continue;
          const rec = entry as Record<string, unknown>;
          const language = typeof rec.language === 'string' ? rec.language.trim() : '';
          if (!language) continue;
          variants.push({
            language,
            subjectId: typeof rec.subjectId === 'string' ? rec.subjectId : undefined,
            detailPath: typeof rec.detailPath === 'string' ? rec.detailPath : undefined,
          });
        }
        const result: NetMirrorVariantsResponse = {
          defaultSubjectId:
            typeof raw?.defaultSubjectId === 'string' ? raw.defaultSubjectId : undefined,
          variants,
        };
        variantsCache.set(cacheKey, {
          expiresAt: Date.now() + VARIANTS_CACHE_TTL_MS,
          value: result,
        });
        return result;
      } finally {
        if (inflightVariants.get(cacheKey) === task) {
          inflightVariants.delete(cacheKey);
        }
      }
    })();

    inflightVariants.set(cacheKey, task);
  }

  return raceWithSignal(task, params.signal);
}

/**
 * Signed stream URLs expire — NEVER cache /stream responses.
 * Language is case-sensitive (e.g. "Tamil") and must be passed verbatim.
 */
export async function resolveNetMirrorStream(
  baseUrl: string,
  params: {
    tmdbId: string | number;
    type: 'movie' | 'tv';
    season?: number;
    episode?: number;
    lang?: string;
    quality?: number;
    signal?: AbortSignal;
  }
): Promise<NetMirrorStreamResult> {
  const cleanBase = sanitizeResolverBaseUrl(baseUrl);
  if (!cleanBase) {
    return {
      ok: false,
      status: 0,
      reason: 'Server 2 resolver base URL is not configured.',
      availableLanguages: [],
    };
  }

  const url = buildEndpointUrl(cleanBase, '/stream');
  url.searchParams.set('tmdbId', String(params.tmdbId).trim());
  url.searchParams.set('type', params.type);
  if (params.type === 'tv') {
    if (params.season !== undefined) url.searchParams.set('season', String(params.season));
    if (params.episode !== undefined) url.searchParams.set('episode', String(params.episode));
  }
  if (params.lang && params.lang.trim()) {
    url.searchParams.set('lang', params.lang.trim());
  }
  if (params.quality) {
    url.searchParams.set('quality', String(params.quality));
  }

  const response = await fetch(formatEndpointFetchTarget(url, cleanBase), {
    method: 'GET',
    mode: 'cors',
    cache: 'no-store',
    signal: params.signal,
  });

  let raw: Record<string, unknown> = {};
  try {
    raw = (await response.json()) as Record<string, unknown>;
  } catch {
    raw = {};
  }

  const availableLanguages = normalizeAvailableLanguages(raw.availableLanguages);

  if (!response.ok || raw.ok === false) {
    return {
      ok: false,
      status: response.status,
      reason:
        typeof raw.reason === 'string' && raw.reason.trim()
          ? raw.reason.trim()
          : `Stream unavailable (${response.status})`,
      availableLanguages,
    };
  }

  const rawDubs = Array.isArray(raw.dubs) ? raw.dubs : [];
  const dubs: NetMirrorDubItem[] = rawDubs
    .filter((d): d is Record<string, unknown> => Boolean(d && typeof d === 'object'))
    .map((d) => ({
      language: typeof d.language === 'string' ? d.language : undefined,
      name: typeof d.name === 'string' ? d.name : undefined,
      label: typeof d.label === 'string' ? d.label : undefined,
      subjectId: typeof d.subjectId === 'string' ? d.subjectId : undefined,
      url: typeof d.url === 'string' ? d.url : undefined,
    }));

  const rawStreams = Array.isArray(raw.streams) ? raw.streams : [];
  const streams: NetMirrorStreamEntry[] = rawStreams
    .filter((s): s is Record<string, unknown> => Boolean(s && typeof s === 'object' && typeof s.url === 'string'))
    .map((s) => ({
      url: String(s.url),
      quality:
        typeof s.quality === 'string' || typeof s.quality === 'number' ? s.quality : undefined,
      label: typeof s.label === 'string' ? s.label : undefined,
    }));

  const payload: NetMirrorStreamPayload = {
    ok: true,
    language: typeof raw.language === 'string' ? raw.language : params.lang,
    availableLanguages:
      availableLanguages.length > 0
        ? availableLanguages
        : normalizeAvailableLanguages(dubs),
    dubs,
    selected: typeof raw.selected === 'number' ? raw.selected : 0,
    streams,
    proxyUrl: typeof raw.proxyUrl === 'string' ? raw.proxyUrl : undefined,
    upstreamProxyUrl:
      typeof raw.upstreamProxyUrl === 'string' ? raw.upstreamProxyUrl : undefined,
  };

  const candidates = buildNetMirrorPlaybackCandidates(payload, cleanBase);
  if (candidates.length === 0) {
    return {
      ok: false,
      status: 502,
      reason: 'Resolver returned no playable stream URLs.',
      availableLanguages: payload.availableLanguages,
    };
  }

  return {
    ok: true,
    data: payload,
    candidates,
  };
}

export function clearNetMirrorVariantsCache(): void {
  variantsCache.clear();
  inflightVariants.clear();
}
