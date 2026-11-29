/**
 * Business & legal configuration for SyncStream public pages.
 *
 * IMPORTANT: Replace every bracketed placeholder (`[...]`) below with your
 * verified operator, contact, and legal details before submitting to Google AdSense.
 */
export const siteInfo = {
  brandName: 'SyncStream',
  tagline: 'Synchronized streaming in real time.',
  operatorName: '[YOUR_LEGAL_NAME_OR_COMPANY_NAME]',
  supportEmail: '[YOUR_SUPPORT_EMAIL@yourdomain.com]',
  privacyEmail: '[YOUR_PRIVACY_EMAIL@yourdomain.com]',
  copyrightEmail: '[YOUR_COPYRIGHT_OR_DMCA_EMAIL@yourdomain.com]',
  jurisdiction: '[YOUR_COUNTRY_OR_STATE_JURISDICTION]',
  minimumAge: '[MINIMUM_AGE, e.g., 13 or 16]',
  responseTime: '[EXPECTED_RESPONSE_TIME, e.g., 2–3 business days]',
  lastUpdated: '[INSERT_EFFECTIVE_DATE, e.g., November 29, 2026]',
} as const;

/**
 * Returns true if a configured value still contains an unfilled `[...]` placeholder.
 */
export function isPlaceholderValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith('[') && trimmed.endsWith(']');
}
