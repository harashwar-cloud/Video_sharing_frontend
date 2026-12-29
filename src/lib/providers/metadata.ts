import { normalizeMediaApiOrigin } from '../../utils/mediaStreamHelpers.ts';

export type MetadataMediaType = 'movie' | 'tv';
export type MetadataProviderId = 'netmirror' | 'tmdb' | 'vidsrc';

export interface MetadataSearchItem {
  id: number | null;
  imdbId: string | null;
  title: string;
  year: number | null;
  mediaType: MetadataMediaType;
  rawType: string;
  rating: number | null;
  imageUrl: string | null;
  providerId: MetadataProviderId;
}

export interface MetadataSearchParams {
  query: string;
  mediaType?: 'all' | MetadataMediaType;
  limit?: number;
  signal?: AbortSignal;
}

export interface MetadataSearchResultBundle {
  providerId: MetadataProviderId;
  providerLabel: string;
  query: string;
  mediaType: 'all' | MetadataMediaType;
  count: number;
  cached: boolean;
  results: MetadataSearchItem[];
}

export interface MetadataSearchProvider {
  id: MetadataProviderId;
  serverNumber: number;
  label: string;
  search: (params: MetadataSearchParams) => Promise<MetadataSearchResultBundle>;
}

const VALID_IMDB_RE = /^tt\d{4,12}$/i;
const YEAR_RE = /\b((?:19|20)\d{2})\b/;

export function sanitizeMetadataImageUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' || !parsed.hostname) return null;
    if (parsed.username || parsed.password) return null;
    return parsed.href;
  } catch {
    return null;
  }
}

function resolveApiOrigin(): string {
  const viteApiUrl = (
    import.meta as ImportMeta & { env?: Record<string, string | undefined> }
  ).env?.VITE_API_URL;
  return normalizeMediaApiOrigin(viteApiUrl);
}

function normalizeYear(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 1880 && raw <= 2100) {
    return raw;
  }
  if (typeof raw === 'string') {
    const match = YEAR_RE.exec(raw.trim());
    if (match) {
      const parsed = Number(match[1]);
      if (parsed >= 1880 && parsed <= 2100) return parsed;
    }
  }
  return null;
}

function normalizeMediaType(rawMediaType: unknown, rawType: unknown): MetadataMediaType {
  const mt = String(rawMediaType ?? '').trim().toLowerCase();
  if (mt === 'tv' || mt === 'series' || mt === 'tv_series' || mt === 'show') {
    return 'tv';
  }
  if (mt === 'movie' || mt === 'film' || mt === 'feature') {
    return 'movie';
  }
  const rt = String(rawType ?? '').trim().toLowerCase();
  if (rt.includes('series') || rt.includes('show') || rt.includes('minisode') || rt.includes('episode')) {
    return 'tv';
  }
  return 'movie';
}

export function normalizeNetMirrorItem(raw: unknown): MetadataSearchItem | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const rec = raw as Record<string, unknown>;

  const title = typeof rec.title === 'string' ? rec.title.trim() : '';
  if (!title) return null;

  let tmdbId: number | null = null;
  if (rec.id !== null && rec.id !== undefined && typeof rec.id !== 'boolean') {
    const num = Number(String(rec.id).trim());
    if (Number.isInteger(num) && num > 0) tmdbId = num;
  }

  const rawImdb = typeof rec.imdb_id === 'string' ? rec.imdb_id.trim() : '';
  const imdbId = VALID_IMDB_RE.test(rawImdb) ? rawImdb : null;

  if (tmdbId === null && imdbId === null) return null;

  const mediaType = normalizeMediaType(rec.media_type, rec.type);
  const rawType =
    typeof rec.type === 'string' && rec.type.trim()
      ? rec.type.trim()
      : mediaType === 'tv'
        ? 'TV series'
        : 'feature';

  let rating: number | null = null;
  if (rec.vote_average !== null && rec.vote_average !== undefined && typeof rec.vote_average !== 'boolean') {
    const score = Number(rec.vote_average);
    if (Number.isFinite(score) && score >= 0 && score <= 10) {
      rating = Math.round(score * 1000) / 1000;
    }
  }

  return {
    id: tmdbId,
    imdbId,
    title,
    year: normalizeYear(rec.release_date),
    mediaType,
    rawType,
    rating,
    imageUrl: sanitizeMetadataImageUrl(
      typeof rec.backdrop_path === 'string' ? rec.backdrop_path : null
    ),
    providerId: 'netmirror',
  };
}

export function deduplicateMetadataItems(
  items: readonly MetadataSearchItem[]
): MetadataSearchItem[] {
  const seen = new Set<string>();
  const out: MetadataSearchItem[] = [];
  for (const item of items) {
    const primary = item.id !== null ? `id:${item.id}` : item.imdbId ? `imdb:${item.imdbId}` : `t:${item.title.toLowerCase()}:${item.year ?? ''}`;
    const key = `${item.mediaType}:${primary}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
  }
  return out;
}

export async function searchNetMirrorMetadata(
  params: MetadataSearchParams
): Promise<MetadataSearchResultBundle> {
  const cleanQuery = params.query.replace(/\s+/g, ' ').trim();
  const mt = params.mediaType ?? 'all';
  if (!cleanQuery) {
    return {
      providerId: 'netmirror',
      providerLabel: 'Server 2: NetMirror',
      query: '',
      mediaType: mt,
      count: 0,
      cached: false,
      results: [],
    };
  }

  const origin = resolveApiOrigin();
  const qs = new URLSearchParams({
    q: cleanQuery,
    mediaType: mt,
    limit: String(Math.max(1, Math.min(30, params.limit ?? 12))),
  });
  const endpoint = `${origin}/api/netmirror/search?${qs.toString()}`;

  const response = await fetch(endpoint, {
    method: 'GET',
    headers: { Accept: 'application/json' },
    signal: params.signal,
  });

  if (!response.ok) {
    let detail = `NetMirror metadata search failed (${response.status}).`;
    try {
      const errBody = (await response.json()) as Record<string, unknown>;
      if (typeof errBody?.detail === 'string' && errBody.detail.trim()) {
        detail = errBody.detail.trim();
      }
    } catch {
      // Ignore unparseable error payloads cleanly
    }
    throw new Error(detail);
  }

  const payload = (await response.json()) as Record<string, unknown>;
  const rawList = Array.isArray(payload?.results) ? payload.results : [];
  const normalized = rawList
    .map(normalizeNetMirrorItem)
    .filter((item): item is MetadataSearchItem => item !== null)
    .filter((item) => mt === 'all' || item.mediaType === mt);
  const deduped = deduplicateMetadataItems(normalized);

  return {
    providerId: 'netmirror',
    providerLabel: 'Server 2: NetMirror',
    query: cleanQuery,
    mediaType: mt,
    count: deduped.length,
    cached: Boolean(payload?.cached),
    results: deduped,
  };
}

export const netmirrorMetadataProvider: MetadataSearchProvider = {
  id: 'netmirror',
  serverNumber: 2,
  label: 'Server 2: NetMirror',
  search: searchNetMirrorMetadata,
};
