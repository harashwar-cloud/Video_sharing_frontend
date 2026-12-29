import { app, dialog, type BrowserWindow, type Session } from 'electron';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

export const NETMIRROR_EXTENSION_ID = 'imeeoinlogcehkhfjcopabijecfobcod';
export const NETMIRROR_EXTENSION_STORE_URL =
  'https://chromewebstore.google.com/detail/netmirror-extension/imeeoinlogcehkhfjcopabijecfobcod';

export type ExtensionDiscoverySource = 'custom' | 'appdata' | 'chrome' | 'edge' | 'brave' | 'none';

export interface DesktopExtensionStatus {
  loaded: boolean;
  id: string | null;
  name: string;
  version: string | null;
  source: ExtensionDiscoverySource;
  sourcePath: string | null;
  storeUrl: string;
  error?: string | null;
}

interface ExtensionDiscoveryCandidate {
  source: ExtensionDiscoverySource;
  dir: string;
  versionLabel: string;
}

const UNSUPPORTED_ELECTRON_MV3_PERMISSIONS = new Set(['browsingData', 'webNavigation']);
const EXTENSION_CONFIG_FILENAME = 'netmirror-extension-config.json';
const STAGED_EXTENSION_DIRNAME = 'staged-netmirror-extension';
const SHIM_BANNER =
  '// Movbee Desktop MV3 runtime compatibility guard (added only in Electron staging copy)\n' +
  'if (typeof globalThis.chrome !== "undefined" && !globalThis.chrome.webNavigation) {\n' +
  '  try {\n' +
  '    Object.defineProperty(globalThis.chrome, "webNavigation", {\n' +
  '      value: { onBeforeNavigate: { addListener: function () {} } },\n' +
  '      configurable: true,\n' +
  '    });\n' +
  '  } catch (_) {}\n' +
  '}\n';

let latestStatus: DesktopExtensionStatus = {
  loaded: false,
  id: null,
  name: 'Netmirror Extension',
  version: null,
  source: 'none',
  sourcePath: null,
  storeUrl: NETMIRROR_EXTENSION_STORE_URL,
  error: null,
};

let loadInFlight: Promise<DesktopExtensionStatus> | null = null;

function compareSemverDescending(a: string, b: string): number {
  const partsA = a.replace(/[^0-9.]/g, '').split('.').map((n) => Number(n || 0));
  const partsB = b.replace(/[^0-9.]/g, '').split('.').map((n) => Number(n || 0));
  const maxLen = Math.max(partsA.length, partsB.length);
  for (let i = 0; i < maxLen; i += 1) {
    const diff = (partsB[i] || 0) - (partsA[i] || 0);
    if (diff !== 0) return diff;
  }
  return b.localeCompare(a);
}

function readValidExtensionManifest(dir: string): Record<string, unknown> | null {
  try {
    const manifestPath = path.join(dir, 'manifest.json');
    if (!fs.existsSync(manifestPath)) {
      return null;
    }
    const raw = fs.readFileSync(manifestPath, 'utf8');
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== 'object') {
      return null;
    }
    const manifest = parsed as Record<string, unknown>;
    if (typeof manifest.name !== 'string' || typeof manifest.manifest_version !== 'number') {
      return null;
    }
    return manifest;
  } catch {
    return null;
  }
}

function readSavedCustomExtensionPath(userDataDir: string): string | null {
  try {
    const cfgPath = path.join(userDataDir, EXTENSION_CONFIG_FILENAME);
    if (!fs.existsSync(cfgPath)) return null;
    const raw = JSON.parse(fs.readFileSync(cfgPath, 'utf8')) as { customPath?: unknown };
    const candidate = typeof raw.customPath === 'string' ? raw.customPath.trim() : '';
    if (!candidate) return null;
    return readValidExtensionManifest(candidate) ? candidate : null;
  } catch {
    return null;
  }
}

function saveCustomExtensionPath(userDataDir: string, customPath: string): void {
  fs.mkdirSync(userDataDir, { recursive: true });
  const cfgPath = path.join(userDataDir, EXTENSION_CONFIG_FILENAME);
  fs.writeFileSync(cfgPath, JSON.stringify({ customPath }, null, 2), 'utf8');
}

function scanBrowserUserDataRoot(
  userDataRoot: string,
  source: ExtensionDiscoverySource
): ExtensionDiscoveryCandidate[] {
  const candidates: ExtensionDiscoveryCandidate[] = [];
  if (!userDataRoot || !fs.existsSync(userDataRoot)) {
    return candidates;
  }
  let profileEntries: fs.Dirent[] = [];
  try {
    profileEntries = fs.readdirSync(userDataRoot, { withFileTypes: true });
  } catch {
    return candidates;
  }
  for (const profile of profileEntries) {
    if (!profile.isDirectory()) continue;
    const extRoot = path.join(userDataRoot, profile.name, 'Extensions', NETMIRROR_EXTENSION_ID);
    if (!fs.existsSync(extRoot)) continue;
    let versions: fs.Dirent[] = [];
    try {
      versions = fs.readdirSync(extRoot, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const ver of versions) {
      if (!ver.isDirectory()) continue;
      const candidateDir = path.join(extRoot, ver.name);
      if (readValidExtensionManifest(candidateDir)) {
        candidates.push({
          source,
          dir: candidateDir,
          versionLabel: ver.name,
        });
      }
    }
  }
  candidates.sort((a, b) => compareSemverDescending(a.versionLabel, b.versionLabel));
  return candidates;
}

export function discoverLocalNetMirrorExtension(userDataDir: string): ExtensionDiscoveryCandidate | null {
  const customDir = readSavedCustomExtensionPath(userDataDir);
  if (customDir) {
    const manifest = readValidExtensionManifest(customDir);
    return {
      source: 'custom',
      dir: customDir,
      versionLabel: typeof manifest?.version === 'string' ? manifest.version : 'custom',
    };
  }

  const appDataExtensionDir = path.join(userDataDir, 'netmirror-extension');
  const appDataManifest = readValidExtensionManifest(appDataExtensionDir);
  if (appDataManifest) {
    return {
      source: 'appdata',
      dir: appDataExtensionDir,
      versionLabel: typeof appDataManifest.version === 'string' ? appDataManifest.version : 'local',
    };
  }

  const localAppData = process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local');
  const roots: Array<{ source: ExtensionDiscoverySource; dir: string }> =
    process.platform === 'win32'
      ? [
          { source: 'chrome', dir: path.join(localAppData, 'Google', 'Chrome', 'User Data') },
          { source: 'edge', dir: path.join(localAppData, 'Microsoft', 'Edge', 'User Data') },
          { source: 'brave', dir: path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data') },
        ]
      : process.platform === 'darwin'
        ? [
            {
              source: 'chrome',
              dir: path.join(os.homedir(), 'Library', 'Application Support', 'Google', 'Chrome'),
            },
            {
              source: 'edge',
              dir: path.join(os.homedir(), 'Library', 'Application Support', 'Microsoft Edge'),
            },
            {
              source: 'brave',
              dir: path.join(os.homedir(), 'Library', 'Application Support', 'BraveSoftware', 'Brave-Browser'),
            },
          ]
        : [
            { source: 'chrome', dir: path.join(os.homedir(), '.config', 'google-chrome') },
            { source: 'edge', dir: path.join(os.homedir(), '.config', 'microsoft-edge') },
            { source: 'brave', dir: path.join(os.homedir(), '.config', 'BraveSoftware', 'Brave-Browser') },
          ];

  for (const root of roots) {
    const found = scanBrowserUserDataRoot(root.dir, root.source);
    if (found.length > 0) {
      return found[0];
    }
  }
  return null;
}

function stageElectronCompatibleExtension(sourceDir: string, stagingDir: string): void {
  const resolvedSource = path.resolve(sourceDir);
  const resolvedStage = path.resolve(stagingDir);
  if (resolvedSource === resolvedStage) {
    throw new Error('Staging path must remain separate from source extension path.');
  }

  fs.rmSync(resolvedStage, { recursive: true, force: true });
  fs.cpSync(resolvedSource, resolvedStage, { recursive: true });

  const manifestPath = path.join(resolvedStage, 'manifest.json');
  const manifest = readValidExtensionManifest(resolvedStage);
  if (!manifest) {
    throw new Error('Selected extension folder does not contain a valid manifest.json.');
  }

  if (Array.isArray(manifest.permissions)) {
    manifest.permissions = manifest.permissions.filter(
      (perm) => typeof perm === 'string' && !UNSUPPORTED_ELECTRON_MV3_PERMISSIONS.has(perm)
    );
  }
  if (Array.isArray(manifest.optional_permissions)) {
    manifest.optional_permissions = manifest.optional_permissions.filter(
      (perm) => typeof perm === 'string' && !UNSUPPORTED_ELECTRON_MV3_PERMISSIONS.has(perm)
    );
  }
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');

  const bg = manifest.background as { service_worker?: unknown } | undefined;
  if (bg && typeof bg.service_worker === 'string') {
    const swRel = bg.service_worker.replace(/^[/\\]+/, '');
    const swPath = path.resolve(resolvedStage, swRel);
    if (swPath.startsWith(resolvedStage + path.sep) && fs.existsSync(swPath)) {
      const original = fs.readFileSync(swPath, 'utf8');
      if (!original.includes('Movbee Desktop MV3 runtime compatibility guard')) {
        fs.writeFileSync(swPath, `${SHIM_BANNER}${original}`, 'utf8');
      }
    }
  }
}

export function getCachedNetMirrorExtensionStatus(): DesktopExtensionStatus {
  return latestStatus;
}

export async function ensureNetMirrorExtensionLoaded(
  ses: Session,
  userDataDir: string = app.getPath('userData'),
  forceReload = false
): Promise<DesktopExtensionStatus> {
  if (!forceReload && loadInFlight) {
    return loadInFlight;
  }

  const runLoad = async (): Promise<DesktopExtensionStatus> => {
    const existing = ses.extensions.getAllExtensions();
    const alreadyLoaded = existing.find(
      (ext) =>
        ext.id === NETMIRROR_EXTENSION_ID ||
        ext.name.toLowerCase().includes('netmirror')
    );

    if (alreadyLoaded && !forceReload) {
      latestStatus = {
        loaded: true,
        id: alreadyLoaded.id,
        name: alreadyLoaded.name,
        version: alreadyLoaded.manifest?.version ?? latestStatus.version,
        source: latestStatus.source === 'none' ? 'custom' : latestStatus.source,
        sourcePath: latestStatus.sourcePath ?? alreadyLoaded.path,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
        error: null,
      };
      return latestStatus;
    }

    const candidate = discoverLocalNetMirrorExtension(userDataDir);
    if (!candidate) {
      latestStatus = {
        loaded: false,
        id: null,
        name: 'Netmirror Extension',
        version: null,
        source: 'none',
        sourcePath: null,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
        error:
          'Netmirror Extension was not found in Chrome, Edge, or Brave on this PC. Install it in Chrome/Edge or select its unpacked folder.',
      };
      return latestStatus;
    }

    if (alreadyLoaded && forceReload) {
      try {
        await ses.extensions.removeExtension(alreadyLoaded.id);
      } catch {
        // Ignore removal failure before loading refreshed copy.
      }
    }

    try {
      const stagingDir = path.join(userDataDir, STAGED_EXTENSION_DIRNAME);
      stageElectronCompatibleExtension(candidate.dir, stagingDir);
      const ext = await ses.extensions.loadExtension(stagingDir, { allowFileAccess: false });
      latestStatus = {
        loaded: true,
        id: ext.id,
        name: ext.name || 'Netmirror Extension',
        version: ext.manifest?.version ?? candidate.versionLabel,
        source: candidate.source,
        sourcePath: candidate.dir,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
        error: null,
      };
      return latestStatus;
    } catch (err) {
      latestStatus = {
        loaded: false,
        id: null,
        name: 'Netmirror Extension',
        version: candidate.versionLabel,
        source: candidate.source,
        sourcePath: candidate.dir,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
        error:
          err instanceof Error && err.message
            ? err.message
            : 'Could not load Netmirror Extension into Desktop session.',
      };
      return latestStatus;
    }
  };

  loadInFlight = runLoad().finally(() => {
    loadInFlight = null;
  });
  return loadInFlight;
}

export async function selectNetMirrorExtensionFolder(
  parentWindow: BrowserWindow,
  ses: Session,
  userDataDir: string = app.getPath('userData')
): Promise<DesktopExtensionStatus> {
  const selection = await dialog.showOpenDialog(parentWindow, {
    title: 'Select Unpacked Netmirror Extension Folder',
    properties: ['openDirectory'],
  });
  if (selection.canceled || !selection.filePaths[0]) {
    return latestStatus;
  }
  const chosenDir = selection.filePaths[0];
  if (!readValidExtensionManifest(chosenDir)) {
    latestStatus = {
      ...latestStatus,
      loaded: false,
      error: 'Selected folder does not contain a valid extension manifest.json.',
    };
    return latestStatus;
  }
  saveCustomExtensionPath(userDataDir, chosenDir);
  return ensureNetMirrorExtensionLoaded(ses, userDataDir, true);
}
