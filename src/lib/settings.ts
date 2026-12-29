import { getLocaleDirection, isSupportedLocale, type LocaleCode } from './i18n/index.ts';

export type SubtitleLanguageSetting = 'off' | LocaleCode;

export interface AppSettings {
  uiLanguage: LocaleCode;
  subtitleLanguages: LocaleCode[];
  customSubtitleUrl: string;
  customSubtitleLabel: string;
  netmirrorApiBase: string;
}

export const SETTINGS_STORAGE_KEY = 'settings';

export const DEFAULT_APP_SETTINGS: AppSettings = {
  uiLanguage: 'en',
  subtitleLanguages: [],
  customSubtitleUrl: '',
  customSubtitleLabel: '',
  netmirrorApiBase: '',
};

export function normalizeSubtitleLanguages(raw: unknown): LocaleCode[] {
  if (!Array.isArray(raw)) return [];
  const unique: LocaleCode[] = [];
  for (const item of raw) {
    if (typeof item === 'string') {
      const clean = item.trim().toLowerCase();
      if (isSupportedLocale(clean) && !unique.includes(clean)) {
        unique.push(clean);
      }
    }
    if (unique.length >= 3) break;
  }
  return unique;
}

export function sanitizeCustomSubtitleUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return '';
    return parsed.href;
  } catch {
    return '';
  }
}

export function sanitizeResolverBaseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  // Allow '/nm' as a special same-origin proxy path case
  if (trimmed.replace(/\/+$/, '') === '/nm') return '/nm';
  try {
    const parsed = new URL(trimmed);
    if (parsed.username || parsed.password) return '';
    const isHttps = parsed.protocol === 'https:';
    const isLoopbackHttp =
      parsed.protocol === 'http:' &&
      (parsed.hostname === '127.0.0.1' || parsed.hostname === 'localhost');
    if (!isHttps && !isLoopbackHttp) return '';
    const cleanPath = parsed.pathname.replace(/\/+$/, '');
    return `${parsed.origin}${cleanPath}`;
  } catch {
    return '';
  }
}

export function parseSettings(rawJson: string | null): AppSettings {
  if (!rawJson) return { ...DEFAULT_APP_SETTINGS, subtitleLanguages: [] };
  try {
    const parsed = JSON.parse(rawJson) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') {
      return { ...DEFAULT_APP_SETTINGS, subtitleLanguages: [] };
    }
    const uiRaw = typeof parsed.uiLanguage === 'string' ? parsed.uiLanguage.trim().toLowerCase() : 'en';
    const uiLanguage: LocaleCode = isSupportedLocale(uiRaw) ? uiRaw : 'en';
    const subtitleLanguages = normalizeSubtitleLanguages(parsed.subtitleLanguages);
    const customSubtitleUrl =
      typeof parsed.customSubtitleUrl === 'string' ? parsed.customSubtitleUrl.trim() : '';
    const customSubtitleLabel =
      typeof parsed.customSubtitleLabel === 'string' ? parsed.customSubtitleLabel.trim() : '';
    const netmirrorApiBase =
      typeof parsed.netmirrorApiBase === 'string'
        ? sanitizeResolverBaseUrl(parsed.netmirrorApiBase)
        : '';
    return {
      uiLanguage,
      subtitleLanguages,
      customSubtitleUrl,
      customSubtitleLabel,
      netmirrorApiBase,
    };
  } catch {
    return { ...DEFAULT_APP_SETTINGS, subtitleLanguages: [] };
  }
}

export function loadStoredSettings(): AppSettings {
  if (typeof window === 'undefined') {
    return { ...DEFAULT_APP_SETTINGS, subtitleLanguages: [] };
  }
  try {
    return parseSettings(window.localStorage.getItem(SETTINGS_STORAGE_KEY));
  } catch {
    return { ...DEFAULT_APP_SETTINGS, subtitleLanguages: [] };
  }
}

export function saveStoredSettings(next: AppSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage quota / privacy mode failures cleanly
  }
}

export function formatDsLangParam(subtitleLanguages: readonly LocaleCode[]): string | null {
  const clean = normalizeSubtitleLanguages(subtitleLanguages);
  return clean.length > 0 ? clean.join(',') : null;
}

export function applyDocumentLanguageAttributes(locale: LocaleCode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.lang = locale;
  root.dir = getLocaleDirection(locale);
}
