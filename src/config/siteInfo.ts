/**
 * Business & legal configuration for Movbee public pages.
 * Defaults can be overridden per environment using VITE_OPERATOR_* / VITE_* variables.
 */
export const siteInfo = {
  brandName: 'Movbee',
  tagline: 'Watch. Share. Connect.',
  operatorName: import.meta.env?.VITE_OPERATOR_NAME || 'Movbee Project Team',
  supportEmail: import.meta.env?.VITE_SUPPORT_EMAIL || 'support@movbee.app',
  privacyEmail: import.meta.env?.VITE_PRIVACY_EMAIL || 'privacy@movbee.app',
  copyrightEmail: import.meta.env?.VITE_COPYRIGHT_EMAIL || 'copyright@movbee.app',
  jurisdiction: import.meta.env?.VITE_LEGAL_JURISDICTION || 'Applicable Local Jurisdiction',
  minimumAge: '13',
  responseTime: '2–3 business days',
  lastUpdated: 'December 17, 2026',
} as const;

/**
 * Returns true if a configured value still contains an unfilled `[...]` placeholder.
 */
export function isPlaceholderValue(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith('[') && trimmed.endsWith(']');
}
