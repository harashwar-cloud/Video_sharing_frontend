import { ar } from './ar.ts';
import { de } from './de.ts';
import { en } from './en.ts';
import { es } from './es.ts';
import { fr } from './fr.ts';
import { hi } from './hi.ts';
import { pt } from './pt.ts';
import { tr } from './tr.ts';
import type { LocaleCode, TranslationDictionary } from './types.ts';

export type { LocaleCode, TranslationDictionary } from './types.ts';

export interface LocaleOption {
  code: LocaleCode;
  label: string;
  dir: 'ltr' | 'rtl';
}

export const SUPPORTED_LOCALES: readonly LocaleOption[] = [
  { code: 'en', label: 'EN — English', dir: 'ltr' },
  { code: 'ar', label: 'AR — العربية', dir: 'rtl' },
  { code: 'fr', label: 'FR — Français', dir: 'ltr' },
  { code: 'es', label: 'ES — Español', dir: 'ltr' },
  { code: 'hi', label: 'HI — हिन्दी', dir: 'ltr' },
  { code: 'de', label: 'DE — Deutsch', dir: 'ltr' },
  { code: 'pt', label: 'PT — Português', dir: 'ltr' },
  { code: 'tr', label: 'TR — Türkçe', dir: 'ltr' },
] as const;

export const DICTIONARIES: Record<LocaleCode, TranslationDictionary> = {
  en,
  ar,
  fr,
  es,
  hi,
  de,
  pt,
  tr,
};

export function isSupportedLocale(raw: string): raw is LocaleCode {
  return Object.prototype.hasOwnProperty.call(DICTIONARIES, raw);
}

export function getDictionary(locale: LocaleCode): TranslationDictionary {
  return DICTIONARIES[locale] ?? DICTIONARIES.en;
}

export function getLocaleDirection(locale: LocaleCode): 'ltr' | 'rtl' {
  return locale === 'ar' ? 'rtl' : 'ltr';
}
