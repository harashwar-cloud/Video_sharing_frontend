import React from 'react';
import { Globe, Info, Subtitles } from 'lucide-react';
import { useAppSettings } from '../../context/SettingsContext';
import { SUPPORTED_LOCALES, type LocaleCode } from '../../lib/i18n/index';
import { vidsrcProvider } from '../../lib/providers/vidsrc';
import { formatDsLangParam } from '../../lib/settings';
import { VidSrcShell } from '../../components/vidsrc/VidSrcShell';

export const SettingsPage: React.FC = () => {
  const {
    settings,
    t,
    setUiLanguage,
    setSubtitleLanguages,
    setCustomSubtitle,
    resetCustomSubtitle,
    setNetmirrorApiBase,
  } = useAppSettings();

  const primarySub: 'off' | LocaleCode =
    settings.subtitleLanguages.length > 0 ? settings.subtitleLanguages[0] : 'off';
  const secondSub: '' | LocaleCode =
    settings.subtitleLanguages.length > 1 ? settings.subtitleLanguages[1] : '';
  const thirdSub: '' | LocaleCode =
    settings.subtitleLanguages.length > 2 ? settings.subtitleLanguages[2] : '';

  const updatePrioritySlots = (
    first: 'off' | LocaleCode,
    second: '' | LocaleCode,
    third: '' | LocaleCode
  ) => {
    if (first === 'off') {
      setSubtitleLanguages([]);
      return;
    }
    const next: LocaleCode[] = [first];
    if (second) next.push(second);
    if (third) next.push(third);
    setSubtitleLanguages(next);
  };

  const previewUrl = vidsrcProvider.buildMovieEmbedUrl('671', {
    subtitleLanguages: settings.subtitleLanguages,
    customSubtitleUrl: settings.customSubtitleUrl,
    customSubtitleLabel: settings.customSubtitleLabel,
  });

  return (
    <VidSrcShell>
      <div className="max-w-3xl space-y-6" data-testid="settings-page">
        <header className="space-y-1.5">
          <h1 className="text-xl sm:text-2xl font-bold text-[var(--mb-text-primary)]">
            {t.settings.title}
          </h1>
          <p className="text-sm text-[var(--mb-text-secondary)]">{t.settings.subtitle}</p>
        </header>

        {/* 1. Interface Language */}
        <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-3">
          <div className="flex items-center gap-2 text-[var(--mb-text-primary)]">
            <Globe className="w-4 h-4 text-[var(--mb-accent-control)]" aria-hidden="true" />
            <label htmlFor="ui-language-select" className="text-sm font-semibold">
              {t.settings.uiLanguageLabel}
            </label>
          </div>
          <p className="text-xs text-[var(--mb-text-muted)]">{t.settings.uiLanguageHint}</p>

          <select
            id="ui-language-select"
            value={settings.uiLanguage}
            onChange={(e) => setUiLanguage(e.target.value as LocaleCode)}
            className="w-full sm:w-72 rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3.5 py-2.5 text-sm font-medium text-[var(--mb-text-primary)]"
          >
            {SUPPORTED_LOCALES.map((loc) => (
              <option key={loc.code} value={loc.code}>
                {loc.label}
              </option>
            ))}
          </select>
        </section>

        {/* 2. Default Subtitle Language (ds_lang up to 3) + Custom Subtitle */}
        <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] p-5 space-y-4">
          <div className="flex items-center gap-2 text-[var(--mb-text-primary)]">
            <Subtitles className="w-4 h-4 text-[var(--mb-accent-primary)]" aria-hidden="true" />
            <label htmlFor="subtitle-language-select" className="text-sm font-semibold">
              {t.settings.subtitleLanguageLabel}
            </label>
          </div>
          <p className="text-xs text-[var(--mb-text-muted)]">{t.settings.subtitleLanguageHint}</p>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="space-y-1.5">
              <select
                id="subtitle-language-select"
                aria-label={t.settings.subtitleLanguageLabel}
                value={primarySub}
                onChange={(e) => {
                  const val = e.target.value as 'off' | LocaleCode;
                  updatePrioritySlots(val, secondSub, thirdSub);
                }}
                className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
              >
                <option value="off">{t.settings.subtitleOffOption}</option>
                {SUPPORTED_LOCALES.map((loc) => (
                  <option key={loc.code} value={loc.code}>
                    {loc.label}
                  </option>
                ))}
              </select>
            </div>

            {primarySub !== 'off' && (
              <>
                <div className="space-y-1.5">
                  <select
                    aria-label={t.settings.subtitlePriorityTwo}
                    value={secondSub}
                    onChange={(e) =>
                      updatePrioritySlots(primarySub, e.target.value as '' | LocaleCode, thirdSub)
                    }
                    className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
                  >
                    <option value="">{t.settings.subtitleNoneOption}</option>
                    {SUPPORTED_LOCALES.filter((l) => l.code !== primarySub).map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <select
                    aria-label={t.settings.subtitlePriorityThree}
                    value={thirdSub}
                    onChange={(e) =>
                      updatePrioritySlots(primarySub, secondSub, e.target.value as '' | LocaleCode)
                    }
                    className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
                  >
                    <option value="">{t.settings.subtitleNoneOption}</option>
                    {SUPPORTED_LOCALES.filter(
                      (l) => l.code !== primarySub && l.code !== secondSub
                    ).map((loc) => (
                      <option key={loc.code} value={loc.code}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          <div className="pt-4 border-t border-[var(--mb-border-subtle)] space-y-3">
            <h2 className="text-sm font-semibold text-[var(--mb-text-primary)]">
              {t.settings.customSubSectionTitle}
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1 block text-xs font-medium text-[var(--mb-text-secondary)]">
                <span>{t.settings.customSubUrlLabel}</span>
                <input
                  type="url"
                  value={settings.customSubtitleUrl}
                  onChange={(e) => setCustomSubtitle(e.target.value, settings.customSubtitleLabel)}
                  placeholder={t.settings.customSubUrlPlaceholder}
                  className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
                />
              </label>

              <label className="space-y-1 block text-xs font-medium text-[var(--mb-text-secondary)]">
                <span>{t.settings.customSubLabelLabel}</span>
                <input
                  type="text"
                  value={settings.customSubtitleLabel}
                  onChange={(e) => setCustomSubtitle(settings.customSubtitleUrl, e.target.value)}
                  placeholder={t.settings.customSubLabelPlaceholder}
                  className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
                />
              </label>
            </div>

            {(settings.customSubtitleUrl || settings.customSubtitleLabel) && (
              <button
                type="button"
                onClick={resetCustomSubtitle}
                className="px-3 py-1.5 rounded-lg border border-[var(--mb-border-default)] text-xs font-semibold text-[var(--mb-text-secondary)] hover:text-[var(--mb-text-primary)]"
              >
                {t.settings.clearCustomSub}
              </button>
            )}

            <div className="rounded-xl border border-[var(--mb-status-warning-border)] bg-[var(--mb-status-warning-bg)] p-3 flex items-start gap-2.5 text-xs text-[var(--mb-status-warning)]">
              <Info className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <p>{t.settings.customSubCorsNote}</p>
            </div>
          </div>

          <div className="pt-4 border-t border-[var(--mb-border-subtle)] space-y-2">
            <h2 className="text-sm font-semibold text-[var(--mb-text-primary)]">
              {t.settings.netmirrorSectionTitle}
            </h2>
            <label className="space-y-1 block text-xs font-medium text-[var(--mb-text-secondary)]">
              <span>{t.settings.netmirrorUrlLabel}</span>
              <input
                type="url"
                id="netmirror-base-input"
                value={settings.netmirrorApiBase}
                onChange={(e) => setNetmirrorApiBase(e.target.value)}
                placeholder={t.settings.netmirrorUrlPlaceholder}
                className="w-full rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-input)] px-3 py-2 text-sm text-[var(--mb-text-primary)]"
              />
            </label>
            <p className="text-xs text-[var(--mb-text-muted)]">{t.settings.netmirrorUrlHint}</p>
          </div>
        </section>

        {/* Preview & Persistence Note */}
        <section className="rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-4 space-y-2 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <strong className="text-[var(--mb-text-primary)]">{t.settings.previewTitle}</strong>
            <span className="text-[var(--mb-status-success)] font-medium">{t.settings.savedBanner}</span>
          </div>
          <p className="font-mono text-[var(--mb-text-secondary)] break-all">
            ds_lang={formatDsLangParam(settings.subtitleLanguages) ?? t.settings.subtitleOffOption}
            {previewUrl.includes('sub_url=') ? ` · ${previewUrl.slice(previewUrl.indexOf('?'))}` : ''}
          </p>
        </section>
      </div>
    </VidSrcShell>
  );
};
