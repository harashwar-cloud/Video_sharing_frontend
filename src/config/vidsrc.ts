// Override via VITE_VIDSRC_BASE (or edit this default) to point at a custom domain later
// (for example a Cloudflare CNAME pointing to vidsrc-ip.com with SSL mode Flexible).
const configuredVidSrcBase = (
  import.meta as ImportMeta & { env?: Record<string, string | undefined> }
).env?.VITE_VIDSRC_BASE;

export const VIDSRC_BASE: string = (
  configuredVidSrcBase?.trim() || 'https://vidsrc.sh'
).replace(/\/+$/, '');
