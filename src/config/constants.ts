// Server 2 (NetMirror Multi-Audio HLS) resolver base URL.
// Reads VITE_NETMIRROR_API_BASE when configured at build/dev time; otherwise defaults to '/nm'.
const envNetMirrorApiBase = (
  import.meta as ImportMeta & { env?: Record<string, string | undefined> }
).env?.VITE_NETMIRROR_API_BASE;

export const NETMIRROR_API_BASE: string = (
  envNetMirrorApiBase?.trim() || '/nm'
).replace(/\/+$/, '');