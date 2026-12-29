// Server 2 (NetMirror Multi-Audio HLS) base URL.
// Override via VITE_NETMIRROR_API_BASE at build time, or configure in Settings (/settings).
const configuredNetMirrorApiBase = (
  import.meta as ImportMeta & { env?: Record<string, string | undefined> }
).env?.VITE_NETMIRROR_API_BASE;

export const NETMIRROR_API_BASE: string = (
  configuredNetMirrorApiBase?.trim() || ''
).replace(/\/+$/, '');
