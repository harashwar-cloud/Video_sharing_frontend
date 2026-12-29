import fs from 'node:fs';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { app, BrowserWindow, ipcMain, session, shell } from 'electron';
import { ensureNetMirrorExtensionLoaded, NETMIRROR_EXTENSION_STORE_URL } from './netmirror-extension';
import { NetMirrorViewController, type NetMirrorViewState } from './netmirror-view';
import {
  NETMIRROR_FALLBACK_OPEN_URL,
  isAllowedAppNavigation,
  parseDesktopDeepLinkUrl,
  resolveSafeDistFile,
  sanitizeExternalPopupUrl,
  type DesktopDeepLinkPayload,
} from './security';

const MIME_TYPES: Readonly<Record<string, string>> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

let mainWindow: BrowserWindow | null = null;
let netMirrorController: NetMirrorViewController | null = null;
let localDistServer: http.Server | null = null;
let pendingDeepLink: DesktopDeepLinkPayload | null = null;
let mainWindowDidLoad = false;

function registerMovbeeProtocol(): void {
  if (!app.isPackaged) {
    // Only register movbee:// in dev builds when explicitly requested so local Electron dev
    // and automated E2E runs never make browsers show "Open Electron?" when Movbee Desktop
    // is not installed (or overwrite an installed Movbee Desktop protocol handler).
    if (
      process.env.MOVBEE_REGISTER_DEV_PROTOCOL === '1' &&
      process.defaultApp &&
      process.argv.length >= 2
    ) {
      app.setAsDefaultProtocolClient('movbee', process.execPath, [path.resolve(process.argv[1])]);
    }
    return;
  }
  app.setAsDefaultProtocolClient('movbee');
}

function handleIncomingDeepLinkArgv(argv: readonly string[]): void {
  const rawArg = argv.find((arg) => typeof arg === 'string' && arg.startsWith('movbee://'));
  if (!rawArg) {
    return;
  }
  const parsed = parseDesktopDeepLinkUrl(rawArg);
  if (!parsed) {
    return;
  }
  pendingDeepLink = parsed;

  if (mainWindow && !mainWindow.isDestroyed()) {
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
    if (mainWindowDidLoad && !mainWindow.webContents.isDestroyed()) {
      const payload = pendingDeepLink;
      pendingDeepLink = null;
      mainWindow.webContents.send('desktop:deep-link', payload);
    }
  }
}

const DEFAULT_PACKAGED_BACKEND_URL = 'https://video-sharing-backend-11ra.onrender.com';

function getExtraAllowedOrigins(): string[] {
  const configured = (process.env.VITE_API_URL || process.env.MOVBEE_BACKEND_URL || '').trim();
  if (!configured) {
    return app.isPackaged
      ? [DEFAULT_PACKAGED_BACKEND_URL]
      : ['http://127.0.0.1:8000', 'http://localhost:8000'];
  }
  return [configured];
}

function getLocalBackendProxyTarget(): string {
  const fallback = app.isPackaged ? DEFAULT_PACKAGED_BACKEND_URL : 'http://127.0.0.1:8000';
  const raw = (process.env.MOVBEE_BACKEND_URL || process.env.VITE_API_URL || fallback).trim();
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.origin;
    }
  } catch {
    // Fallback to configured backend target.
  }
  return fallback;
}

function shouldForwardToMovbeeBackend(pathname: string): boolean {
  return (
    pathname === '/health' ||
    pathname.startsWith('/api/') ||
    pathname.startsWith('/embed/') ||
    pathname.startsWith('/ws-sync') ||
    pathname.startsWith('/ws-browser')
  );
}

async function proxyMovbeeBackendHttp(
  req: IncomingMessage,
  res: ServerResponse,
  requestUrl: string
): Promise<void> {
  const backendOrigin = getLocalBackendProxyTarget();
  const targetUrl = `${backendOrigin}${requestUrl}`;
  const headers: Record<string, string> = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value || key.toLowerCase() === 'host') {
      continue;
    }
    headers[key] = Array.isArray(value) ? value.join(', ') : value;
  }

  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  const method = req.method || 'GET';
  const body =
    method === 'GET' || method === 'HEAD' || chunks.length === 0
      ? undefined
      : Buffer.concat(chunks);

  try {
    const upstream = await fetch(targetUrl, {
      method,
      headers,
      body,
      redirect: 'manual',
    });
    const outHeaders: Record<string, string | string[]> = {};
    upstream.headers.forEach((value, key) => {
      if (key.toLowerCase() === 'transfer-encoding' || key.toLowerCase() === 'content-encoding') {
        return;
      }
      outHeaders[key] = value;
    });
    res.writeHead(upstream.status, outHeaders);
    const buf = Buffer.from(await upstream.arrayBuffer());
    res.end(buf);
  } catch {
    res.writeHead(502, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ detail: 'Movbee local backend unreachable.' }));
  }
}

async function startDistStaticServer(distDir: string): Promise<string> {
  const indexHtmlPath = path.join(distDir, 'index.html');
  if (!fs.existsSync(indexHtmlPath)) {
    throw new Error(`Built frontend bundle not found at ${indexHtmlPath}. Run "npm run build" first.`);
  }

  const server = http.createServer((req, res) => {
    const rawUrl = req.url || '/';
    const pathname = rawUrl.split('?')[0] || '/';

    if (shouldForwardToMovbeeBackend(pathname)) {
      void proxyMovbeeBackendHttp(req, res, rawUrl);
      return;
    }

    const candidate = resolveSafeDistFile(pathname, distDir);
    if (!candidate) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    let fileToServe = candidate;
    let isSpaFallback = false;
    if (!fs.existsSync(fileToServe) || fs.statSync(fileToServe).isDirectory()) {
      // Only fall back to index.html for document routes, not missing static asset extensions.
      const ext = path.extname(pathname);
      if (ext) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      fileToServe = indexHtmlPath;
      isSpaFallback = true;
    }

    const ext = path.extname(fileToServe).toLowerCase();
    const contentType = MIME_TYPES[ext] || 'application/octet-stream';
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isSpaFallback || ext === '.html' ? 'no-store' : 'public, max-age=31536000, immutable',
    });
    fs.createReadStream(fileToServe).pipe(res);
  });

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const address = server.address();
  if (!address || typeof address === 'string') {
    server.close();
    throw new Error('Failed to bind local loopback server for Movbee Desktop.');
  }

  localDistServer = server;
  return `http://127.0.0.1:${address.port}`;
}

function getAppBaseDir(): string {
  return app.getAppPath();
}

function resolveIconPath(): string | undefined {
  const baseDir = getAppBaseDir();
  const candidates =
    process.platform === 'win32'
      ? [
          path.join(baseDir, 'public', 'icon.ico'),
          path.join(baseDir, 'public', 'icon.png'),
          path.join(baseDir, 'public', 'favicon.svg'),
        ]
      : [
          path.join(baseDir, 'public', 'icon.png'),
          path.join(baseDir, 'public', 'favicon.svg'),
        ];
  return candidates.find((p) => fs.existsSync(p));
}

function registerIpcHandlers(): void {
  const assertAuthorizedSender = (sender: Electron.WebContents): NetMirrorViewController | null => {
    if (!mainWindow || mainWindow.isDestroyed() || sender !== mainWindow.webContents) {
      return null;
    }
    return netMirrorController;
  };

  ipcMain.handle('netmirror:mount', (event, rawBounds: unknown) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return null;
    }
    return controller.mount(rawBounds);
  });

  ipcMain.handle('netmirror:update-bounds', (event, rawBounds: unknown, visible: unknown) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller || typeof visible !== 'boolean') {
      return;
    }
    controller.updateBounds(rawBounds, visible);
  });

  ipcMain.handle('netmirror:hide', (event) => {
    assertAuthorizedSender(event.sender)?.hide();
  });

  ipcMain.handle('netmirror:reload', (event) => {
    return assertAuthorizedSender(event.sender)?.reload() ?? null;
  });

  ipcMain.handle('netmirror:home', (event) => {
    return assertAuthorizedSender(event.sender)?.navigateHome() ?? null;
  });

  ipcMain.handle('netmirror:back', (event) => {
    assertAuthorizedSender(event.sender)?.goBack();
  });

  ipcMain.handle('netmirror:forward', (event) => {
    assertAuthorizedSender(event.sender)?.goForward();
  });

  ipcMain.handle('netmirror:unmount', (event) => {
    assertAuthorizedSender(event.sender)?.unmount();
  });

  ipcMain.handle('netmirror:load-url', (event, rawUrl: unknown) => {
    return assertAuthorizedSender(event.sender)?.loadUrl(rawUrl) ?? null;
  });

  ipcMain.handle('netmirror:media-status', async (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return {
        found: false,
        playing: false,
        currentTime: 0,
        duration: 0,
        playbackRate: 1,
        buffering: false,
        readyState: 0,
      };
    }
    return controller.getMediaStatus();
  });

  ipcMain.handle('netmirror:media-command', async (event, rawCommand: unknown) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return false;
    }
    return controller.applyMediaCommand(rawCommand);
  });

  ipcMain.handle('netmirror:get-extension-status', async (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return {
        loaded: false,
        id: null,
        name: 'Netmirror Extension',
        version: null,
        source: 'none',
        sourcePath: null,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
      };
    }
    return controller.getExtensionStatus();
  });

  ipcMain.handle('netmirror:rescan-extension', async (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return {
        loaded: false,
        id: null,
        name: 'Netmirror Extension',
        version: null,
        source: 'none',
        sourcePath: null,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
      };
    }
    return controller.rescanExtension();
  });

  ipcMain.handle('netmirror:select-extension-folder', async (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return {
        loaded: false,
        id: null,
        name: 'Netmirror Extension',
        version: null,
        source: 'none',
        sourcePath: null,
        storeUrl: NETMIRROR_EXTENSION_STORE_URL,
      };
    }
    return controller.selectExtensionFolder();
  });

  ipcMain.handle('netmirror:get-state', (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return null;
    }
    return controller.getState();
  });

  ipcMain.handle('netmirror:clear-popup-ads', (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return 0;
    }
    return controller.clearPopupAds();
  });

  ipcMain.handle('netmirror:toggle-fullscreen', async (event) => {
    const controller = assertAuthorizedSender(event.sender);
    if (!controller) {
      return false;
    }
    return controller.toggleFullscreen();
  });

  ipcMain.handle('netmirror:open-external', async (event, rawUrl: unknown) => {
    if (!assertAuthorizedSender(event.sender)) {
      return false;
    }
    const candidate = typeof rawUrl === 'string' && rawUrl.trim() ? rawUrl : NETMIRROR_FALLBACK_OPEN_URL;
    const safeUrl = sanitizeExternalPopupUrl(candidate);
    if (!safeUrl) {
      return false;
    }
    await shell.openExternal(safeUrl);
    return true;
  });

  ipcMain.handle('desktop:consume-deep-link', (event) => {
    if (!mainWindow || mainWindow.isDestroyed() || event.sender !== mainWindow.webContents) {
      return null;
    }
    const payload = pendingDeepLink;
    pendingDeepLink = null;
    return payload;
  });
}

function resolveDevUrlFromEnvironmentOrArgs(): string {
  const argMatch = process.argv.find((arg) => arg.startsWith('--dev-url='));
  const raw = (argMatch ? argMatch.slice('--dev-url='.length) : process.env.ELECTRON_START_URL || '').trim();
  if (!raw) {
    return '';
  }
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    if (
      (parsed.protocol === 'http:' || parsed.protocol === 'https:') &&
      (host === '127.0.0.1' || host === 'localhost')
    ) {
      return parsed.toString();
    }
  } catch {
    // Ignore invalid dev URL argument.
  }
  return '';
}

async function createMainWindow(): Promise<void> {
  const devUrlRaw = resolveDevUrlFromEnvironmentOrArgs();
  const baseDir = getAppBaseDir();
  const appUrl = devUrlRaw || (await startDistStaticServer(path.join(baseDir, 'dist')));
  const appOrigin = new URL(appUrl).origin;
  const extraAllowedOrigins = getExtraAllowedOrigins();

  const preloadPath = path.join(__dirname, 'preload.js');
  const iconPath = resolveIconPath();

  const win = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 960,
    minHeight: 640,
    show: false,
    backgroundColor: '#090b10',
    autoHideMenuBar: true,
    title: 'Movbee Desktop',
    ...(iconPath ? { icon: iconPath } : {}),
    webPreferences: {
      preload: preloadPath,
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false,
    },
  });

  const emitToRenderer = (state: NetMirrorViewState) => {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      win.webContents.send('netmirror:state-changed', state);
    }
  };

  netMirrorController = new NetMirrorViewController(win, emitToRenderer);
  mainWindow = win;

  win.webContents.on('will-navigate', (event, targetUrl) => {
    if (!isAllowedAppNavigation(targetUrl, appOrigin, extraAllowedOrigins)) {
      event.preventDefault();
    }
  });

  win.webContents.setWindowOpenHandler((details) => {
    try {
      const parsed = new URL(details.url);
      if (
        parsed.protocol === 'https:' &&
        (parsed.hostname === 'accounts.google.com' ||
          parsed.hostname.endsWith('.accounts.google.com'))
      ) {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            contextIsolation: true,
            nodeIntegration: false,
            sandbox: true,
            webSecurity: true,
            autoHideMenuBar: true,
          },
        };
      }
      if (parsed.origin === appOrigin) {
        return { action: 'allow' };
      }
    } catch {
      // Fall through to external check.
    }
    const safeExternal = sanitizeExternalPopupUrl(details.url);
    if (safeExternal) {
      void shell.openExternal(safeExternal);
    }
    return { action: 'deny' };
  });

  win.once('ready-to-show', () => {
    if (!win.isDestroyed()) {
      win.show();
    }
  });

  win.on('resize', () => {
    netMirrorController?.syncLayout();
  });

  win.on('maximize', () => {
    netMirrorController?.syncLayout();
  });

  win.on('unmaximize', () => {
    netMirrorController?.syncLayout();
  });

  win.on('restore', () => {
    netMirrorController?.syncLayout();
  });

  win.on('enter-full-screen', () => {
    netMirrorController?.handleWindowFullscreenChange(true);
  });

  win.on('leave-full-screen', () => {
    netMirrorController?.handleWindowFullscreenChange(false);
  });

  win.webContents.on('before-input-event', (event, input) => {
    const controllerState = netMirrorController?.getState();
    if (
      input.type === 'keyDown' &&
      input.key === 'Escape' &&
      !input.alt &&
      !input.control &&
      !input.meta &&
      !input.shift &&
      !win.isDestroyed() &&
      (win.isFullScreen() ||
        Boolean(controllerState?.isHtmlFullscreen) ||
        Boolean(controllerState?.isWindowFullscreen))
    ) {
      event.preventDefault();
      if (netMirrorController) {
        void netMirrorController.exitFullscreen();
      } else {
        win.setFullScreen(false);
      }
    }
  });

  win.webContents.on('did-finish-load', () => {
    mainWindowDidLoad = true;
  });

  win.on('closed', () => {
    mainWindowDidLoad = false;
    netMirrorController?.destroy();
    netMirrorController = null;
    if (mainWindow === win) {
      mainWindow = null;
    }
  });

  await win.loadURL(appUrl);
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  handleIncomingDeepLinkArgv(process.argv);

  app.on('second-instance', (_event, argv) => {
    handleIncomingDeepLinkArgv(argv);
    if (mainWindow) {
      if (mainWindow.isMinimized()) {
        mainWindow.restore();
      }
      mainWindow.focus();
    }
  });

  app.on('open-url', (event, url) => {
    event.preventDefault();
    handleIncomingDeepLinkArgv([url]);
  });

  void app.whenReady().then(async () => {
    if (process.platform === 'win32') {
      app.setAppUserModelId('com.movbee.desktop');
    }
    registerMovbeeProtocol();
    registerIpcHandlers();
    void ensureNetMirrorExtensionLoaded(session.fromPartition('persist:netmirror')).catch(() => null);
    await createMainWindow();

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        void createMainWindow();
      }
    });
  });

  app.on('window-all-closed', () => {
    netMirrorController?.destroy();
    netMirrorController = null;
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });

  app.on('will-quit', () => {
    netMirrorController?.destroy();
    netMirrorController = null;
    if (localDistServer) {
      localDistServer.close();
      localDistServer = null;
    }
  });
}
