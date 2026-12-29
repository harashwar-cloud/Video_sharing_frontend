import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  getDictionary,
  getLocaleDirection,
  type LocaleCode,
  type TranslationDictionary,
} from '../lib/i18n/index.ts';
import {
  applyDocumentLanguageAttributes,
  loadStoredSettings,
  normalizeSubtitleLanguages,
  sanitizeResolverBaseUrl,
  saveStoredSettings,
  type AppSettings,
} from '../lib/settings.ts';

interface SettingsContextValue {
  settings: AppSettings;
  t: TranslationDictionary;
  dir: 'ltr' | 'rtl';
  setUiLanguage: (locale: LocaleCode) => void;
  setSubtitleLanguages: (langs: readonly LocaleCode[]) => void;
  setCustomSubtitle: (url: string, label: string) => void;
  resetCustomSubtitle: () => void;
  setNetmirrorApiBase: (url: string) => void;
}

const SettingsContext = createContext<SettingsContextValue | null>(null);

export const SettingsProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [settings, setSettings] = useState<AppSettings>(() => {
    const initial = loadStoredSettings();
    applyDocumentLanguageAttributes(initial.uiLanguage);
    return initial;
  });

  useEffect(() => {
    applyDocumentLanguageAttributes(settings.uiLanguage);
    saveStoredSettings(settings);
  }, [settings]);

  const setUiLanguage = useCallback((uiLanguage: LocaleCode) => {
    setSettings((prev) => ({ ...prev, uiLanguage }));
  }, []);

  const setSubtitleLanguages = useCallback((langs: readonly LocaleCode[]) => {
    const normalized = normalizeSubtitleLanguages(langs);
    setSettings((prev) => ({ ...prev, subtitleLanguages: normalized }));
  }, []);

  const setCustomSubtitle = useCallback((customSubtitleUrl: string, customSubtitleLabel: string) => {
    setSettings((prev) => ({
      ...prev,
      customSubtitleUrl: customSubtitleUrl.trim(),
      customSubtitleLabel: customSubtitleLabel.trim(),
    }));
  }, []);

  const resetCustomSubtitle = useCallback(() => {
    setSettings((prev) => ({
      ...prev,
      customSubtitleUrl: '',
      customSubtitleLabel: '',
    }));
  }, []);

  const setNetmirrorApiBase = useCallback((netmirrorApiBase: string) => {
    setSettings((prev) => ({
      ...prev,
      netmirrorApiBase: sanitizeResolverBaseUrl(netmirrorApiBase),
    }));
  }, []);

  const value = useMemo<SettingsContextValue>(() => {
    const dir = getLocaleDirection(settings.uiLanguage);
    return {
      settings,
      t: getDictionary(settings.uiLanguage),
      dir,
      setUiLanguage,
      setSubtitleLanguages,
      setCustomSubtitle,
      resetCustomSubtitle,
      setNetmirrorApiBase,
    };
  }, [
    settings,
    setUiLanguage,
    setSubtitleLanguages,
    setCustomSubtitle,
    resetCustomSubtitle,
    setNetmirrorApiBase,
  ]);

  return <SettingsContext.Provider value={value}>{children}</SettingsContext.Provider>;
};

export function useAppSettings(): SettingsContextValue {
  const ctx = useContext(SettingsContext);
  if (!ctx) {
    throw new Error('useAppSettings must be used inside SettingsProvider');
  }
  return ctx;
}
