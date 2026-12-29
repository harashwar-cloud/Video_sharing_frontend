import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import {
  NETMIRROR_ENTRY_URL,
  isAllowedAppNavigation,
  isAllowedNetMirrorHost,
  isAllowedNetMirrorUrl,
  isDynamicRotatedNetMirrorUrl,
  normalizeSafeNetMirrorTarget,
  parseDesktopDeepLinkUrl,
  resolveSafeDistFile,
  sanitizeExternalPopupUrl,
  sanitizeMediaCommand,
  sanitizeViewportBounds,
} from '../electron/security.ts';
import {
  DEFAULT_DESKTOP_DOWNLOAD_URL,
  DEFAULT_MOBILE_DOWNLOAD_URL,
  NETMIRROR_EXTERNAL_URL,
  buildDesktopHandoffTargetPath,
  buildDesktopProtocolUrl,
  consumePendingRoomHandoffGrant,
  detectClientPlatform,
  mergeNetMirrorSyncSignal,
  peekPendingRoomHandoffGrant,
  resolveInitialServerSelection,
  sanitizeDesktopDownloadUrl,
  sanitizeMobileDownloadUrl,
  sanitizeNetMirrorEmbedOrigin,
  sanitizeNetMirrorExternalHref,
  savePendingRoomHandoffGrant,
} from '../src/lib/desktopBridge.ts';

test('Electron NetMirror host and URL validation enforces HTTPS NetMirror origins only', () => {
  assert.equal(NETMIRROR_ENTRY_URL, 'https://netmirror.fast/');
  assert.equal(isAllowedNetMirrorHost('netmirror.fast'), true);
  assert.equal(isAllowedNetMirrorHost('netmirror.show'), true);
  assert.equal(isAllowedNetMirrorHost('netmirror.mov'), true);
  assert.equal(isAllowedNetMirrorHost('cdn.netmirror.mov'), true);
  assert.equal(isAllowedNetMirrorHost('netmirror.mov.evil.com'), false);
  assert.equal(isAllowedNetMirrorHost('evilnetmirror.mov'), false);

  assert.equal(isAllowedNetMirrorUrl('https://netmirror.show/home'), true);
  assert.equal(isAllowedNetMirrorUrl('https://netmirror.mov/home'), true);
  assert.equal(isAllowedNetMirrorUrl('https://netmirror.fast/'), true);
  assert.equal(isAllowedNetMirrorUrl('http://netmirror.mov/'), false);
  assert.equal(isAllowedNetMirrorUrl('https://user:pass@netmirror.mov/'), false);
  assert.equal(isAllowedNetMirrorUrl('javascript:alert(1)'), false);

  assert.equal(isDynamicRotatedNetMirrorUrl('https://netmirror.show/'), true);
  assert.equal(isDynamicRotatedNetMirrorUrl('https://netmirror.watch/'), true);
  assert.equal(isDynamicRotatedNetMirrorUrl('https://netmirror.mov.evil.com/'), false);
  assert.equal(isDynamicRotatedNetMirrorUrl('https://evilnetmirror.mov/'), false);
  assert.equal(isDynamicRotatedNetMirrorUrl('http://netmirror.show/'), false);

  assert.equal(normalizeSafeNetMirrorTarget('https://netmirror.show/search?q=test'), 'https://netmirror.show/search?q=test');
  assert.equal(normalizeSafeNetMirrorTarget('https://netmirror.mov/search?q=test'), 'https://netmirror.mov/search?q=test');
  assert.equal(normalizeSafeNetMirrorTarget('https://evil.example.com/'), NETMIRROR_ENTRY_URL);
});

test('Electron external popup and app navigation validators reject unsafe schemes and hosts', () => {
  assert.equal(sanitizeExternalPopupUrl('https://example.com/watch?id=1'), 'https://example.com/watch?id=1');
  assert.equal(sanitizeExternalPopupUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeExternalPopupUrl('file:///C:/Windows/win.ini'), null);
  assert.equal(sanitizeExternalPopupUrl('data:text/html,hi'), null);
  assert.equal(sanitizeExternalPopupUrl('about:blank'), null);
  assert.equal(sanitizeExternalPopupUrl('https://user:secret@example.com/'), null);

  assert.equal(isAllowedAppNavigation('http://127.0.0.1:5173/movies', 'http://127.0.0.1:5173'), true);
  assert.equal(isAllowedAppNavigation('https://accounts.google.com/o/oauth2/v2/auth', 'http://127.0.0.1:5173'), true);
  assert.equal(isAllowedAppNavigation('https://evil.example.com/phish', 'http://127.0.0.1:5173'), false);
});

test('Electron viewport bounds and dist path resolvers sanitize inputs strictly', () => {
  assert.deepEqual(
    sanitizeViewportBounds({ x: 10.4, y: -20, width: 1500, height: 600 }, { width: 1200, height: 800 }),
    { x: 10, y: 0, width: 1190, height: 580 }
  );
  assert.equal(sanitizeViewportBounds({ x: Number.NaN, y: 0, width: 100, height: 100 }, { width: 1000, height: 800 }), null);
  assert.equal(sanitizeViewportBounds('bad', { width: 1000, height: 800 }), null);

  const distRoot = path.resolve(process.cwd(), 'dist');
  const safeAsset = resolveSafeDistFile('/assets/index.js', distRoot);
  assert.ok(safeAsset && safeAsset.startsWith(distRoot));
  assert.equal(resolveSafeDistFile('/../../Windows/System32/drivers/etc/hosts', distRoot), null);
});

test('Frontend desktopBridge sanitizers validate VITE_NETMIRROR_EMBED_ORIGIN and external links', () => {
  assert.equal(sanitizeNetMirrorEmbedOrigin(''), null);
  assert.equal(sanitizeNetMirrorEmbedOrigin('https://nm.example.com/path'), 'https://nm.example.com/');
  assert.equal(sanitizeNetMirrorEmbedOrigin('http://127.0.0.1:8787'), 'http://127.0.0.1:8787/');
  assert.equal(sanitizeNetMirrorEmbedOrigin('http://evil.example.com'), null);
  assert.equal(sanitizeNetMirrorEmbedOrigin('javascript:alert(1)'), null);
  assert.equal(sanitizeNetMirrorEmbedOrigin('https://user:pass@nm.example.com'), null);

  assert.equal(sanitizeNetMirrorExternalHref(''), NETMIRROR_EXTERNAL_URL);
  assert.equal(sanitizeNetMirrorExternalHref('javascript:alert(1)'), NETMIRROR_EXTERNAL_URL);
  assert.equal(sanitizeNetMirrorExternalHref('https://netmirror.mov/tv'), 'https://netmirror.mov/tv');
  assert.equal(sanitizeDesktopDownloadUrl(''), DEFAULT_DESKTOP_DOWNLOAD_URL);
  assert.equal(sanitizeDesktopDownloadUrl('javascript:alert(1)'), DEFAULT_DESKTOP_DOWNLOAD_URL);
  assert.equal(sanitizeDesktopDownloadUrl('http://insecure.example.com/setup.exe'), DEFAULT_DESKTOP_DOWNLOAD_URL);
  assert.equal(
    sanitizeDesktopDownloadUrl('https://github.com/movbeeofficial/movbee/releases/latest'),
    'https://github.com/movbeeofficial/movbee/releases/latest'
  );

  assert.equal(
    buildDesktopHandoffTargetPath({ roomCode: 'abc123', pathname: '/room/abc123' }),
    '/room/ABC123?mode=movies&server=2'
  );
  assert.equal(
    buildDesktopHandoffTargetPath({ pathname: '/watch/movie/157336' }),
    '/watch/movie/157336?server=2'
  );
  assert.equal(buildDesktopHandoffTargetPath({ pathname: '/movies' }), '/movies?server=2');

  const proto = buildDesktopProtocolUrl({ code: 'oneTimeCode123456', nextPath: '/room/ABC123?mode=movies&server=2' });
  assert.ok(proto.startsWith('movbee://open?'));
  assert.ok(!proto.includes('Bearer'));

  const parsedRoomLink = parseDesktopDeepLinkUrl(proto);
  assert.deepEqual(parsedRoomLink, {
    url: proto,
    nextPath: '/room/ABC123?mode=movies&server=2',
    code: 'oneTimeCode123456',
  });
  const parsedUnsafeNext = parseDesktopDeepLinkUrl('movbee://open?next=//evil.com/steal&code=validTicketToken_12345');
  assert.deepEqual(parsedUnsafeNext, {
    url: 'movbee://open?next=//evil.com/steal&code=validTicketToken_12345',
    nextPath: '/movies?server=2',
    code: 'validTicketToken_12345',
  });
  assert.equal(parseDesktopDeepLinkUrl('https://netmirror.mov/'), null);
  assert.equal(resolveInitialServerSelection('?mode=movies&server=2'), 'server2');
  assert.equal(resolveInitialServerSelection('?mode=movies'), 'server1');
});

test('Electron shell and NetMirrorEmbedView preserve security posture and inline-style hygiene', () => {
  const root = process.cwd();
  const mainSrc = fs.readFileSync(path.join(root, 'electron/main.ts'), 'utf8');
  const viewSrc = fs.readFileSync(path.join(root, 'electron/netmirror-view.ts'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(root, 'electron/preload.ts'), 'utf8');
  const componentSrc = fs.readFileSync(path.join(root, 'src/components/vidsrc/NetMirrorEmbedView.tsx'), 'utf8');
  const handoffSrc = fs.readFileSync(path.join(root, 'src/components/vidsrc/DesktopDeepLinkHandler.tsx'), 'utf8');

  assert.equal(/\sstyle=\{\{/.test(componentSrc), false, 'NetMirrorEmbedView must not use inline styles');
  assert.equal(/\sstyle=\{\{/.test(handoffSrc), false, 'DesktopDeepLinkHandler must not use inline styles');
  assert.equal(/nodeIntegration:\s*true/i.test(mainSrc + viewSrc), false);
  assert.equal(/contextIsolation:\s*false/i.test(mainSrc + viewSrc), false);
  assert.equal(/webSecurity:\s*false/i.test(mainSrc + viewSrc), false);
  assert.equal(/onHeadersReceived/i.test(mainSrc + viewSrc), false, 'Must not strip upstream security headers');
  assert.equal(/ipcRenderer\s*[,}]/.test(preloadSrc.split('exposeInMainWorld')[1] || ''), false);
  assert.ok(componentSrc.includes('Server 2 (full site)'));
  assert.ok(componentSrc.includes('Movbee Desktop App'));
  assert.equal(componentSrc.includes('Desktop WebContentsView / External Tab'), false, 'End-user UI must not expose internal WebContentsView jargon');
  assert.ok(componentSrc.includes('Open application in your PC to continue'));
  assert.ok(componentSrc.includes('Open in new tab'));
  assert.ok(componentSrc.includes('Download Movbee Desktop'));
  assert.ok(componentSrc.includes('netmirror-download-desktop-app'));
  assert.equal(
    DEFAULT_MOBILE_DOWNLOAD_URL,
    'https://github.com/movbeeofficial/movbee/releases/latest/download/Movbee-Mobile.apk'
  );
  assert.equal(sanitizeMobileDownloadUrl(''), DEFAULT_MOBILE_DOWNLOAD_URL);
  assert.equal(sanitizeMobileDownloadUrl('http://evil.com/app.apk'), DEFAULT_MOBILE_DOWNLOAD_URL);
  assert.equal(sanitizeMobileDownloadUrl('https://github.com/movbeeofficial/movbee/releases/latest/download/Movbee-Mobile.apk'), DEFAULT_MOBILE_DOWNLOAD_URL);

  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 Mobile Safari/537.36', 5),
    'android'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15', 5),
    'ios'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15', 5),
    'ios'
  );
  assert.equal(
    detectClientPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36', 0),
    'desktop'
  );
  assert.ok(componentSrc.includes('Download Movbee Mobile (.apk)'));
  assert.ok(componentSrc.includes('Movbee-Mobile.apk'));
  assert.ok(componentSrc.includes('Movbee Mobile is not installed on this device'));
  assert.ok(componentSrc.includes("desktop?.platform === 'android'"));
  assert.equal(
    DEFAULT_DESKTOP_DOWNLOAD_URL,
    'https://github.com/movbeeofficial/movbee/releases/latest/download/Movbee-Desktop-Setup.exe'
  );
  assert.equal(componentSrc.includes('npm run electron:dev'), false, 'End-user UI must not show developer CLI commands');
  assert.ok(mainSrc.includes('https://video-sharing-backend-11ra.onrender.com'));
  assert.ok(fs.existsSync(path.join(root, 'public/icon.png')));
  assert.ok(fs.existsSync(path.join(root, 'public/icon.ico')));
  assert.ok(fs.existsSync(path.join(root, 'build/icon.ico')));
  assert.ok(fs.existsSync(path.join(root, 'build/icon.png')));
  const pkgJson = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  assert.equal(pkgJson?.build?.win?.icon, 'build/icon.ico');
  assert.equal(pkgJson?.build?.nsis?.installerIcon, 'build/icon.ico');
  assert.equal(pkgJson?.build?.nsis?.artifactName, 'Movbee-Desktop-Setup.exe');
  assert.equal(pkgJson?.build?.portable?.artifactName, 'Movbee-Desktop-Portable.exe');
  assert.equal(pkgJson?.build?.protocols?.[0]?.name, 'Movbee Desktop');
  assert.ok(
    mainSrc.includes('if (!app.isPackaged)') && mainSrc.includes("app.setAsDefaultProtocolClient('movbee')"),
    'Unpackaged dev/test Electron must not hijack movbee:// protocol into showing Open Electron?'
  );
  assert.ok(componentSrc.includes('Movbee Desktop is not installed on this PC'));
  assert.ok(
    componentSrc.includes('{!anyFullscreen &&') && componentSrc.includes('fixed inset-0 z-50 w-screen h-screen'),
    'Fullscreen mode must hide toolbars/disclaimers and fill viewport cleanly'
  );

  const extSrc = fs.readFileSync(path.join(root, 'electron/netmirror-extension.ts'), 'utf8');
  const appSrc = fs.readFileSync(path.join(root, 'src/App.tsx'), 'utf8');
  const shellSrc = fs.readFileSync(path.join(root, 'src/components/vidsrc/VidSrcShell.tsx'), 'utf8');
  const roomSrc = fs.readFileSync(path.join(root, 'src/views/Room.tsx'), 'utf8');
  const fsHookSrc = fs.readFileSync(path.join(root, 'src/hooks/useNetMirrorFullscreen.ts'), 'utf8');
  assert.equal(/allowFileAccess:\s*true/i.test(extSrc), false, 'Extension must not enable file:// access');
  assert.ok(appSrc.includes('isDesktop ? ('), 'Desktop mode must restrict routes to Server 2 and Room Server 2');
  assert.ok(shellSrc.includes('if (isDesktop)'), 'VidSrcShell must omit AppShell sidebar in Desktop mode');
  assert.ok(
    shellSrc.includes('useNetMirrorFullscreen') && shellSrc.includes('{!isAnyFullscreen && ('),
    'VidSrcShell must hide header when NetMirror/Desktop enters fullscreen'
  );
  assert.ok(
    roomSrc.includes('hideRoomChromeForFullscreen') && roomSrc.includes('{!hideRoomChromeForFullscreen && ('),
    'Room must hide header, status bar, and chat sidebar during Desktop fullscreen'
  );
  assert.ok(
    fsHookSrc.includes('isWindowFullscreen') && fsHookSrc.includes('fullscreenchange'),
    'Fullscreen hook must track both HTML5 fullscreen and Desktop window fullscreen'
  );
  assert.ok(
    viewSrc.includes('isWindowFullscreen') &&
      viewSrc.includes('exitHtmlFullscreenInFrames') &&
      viewSrc.includes("input.key === 'Escape'") &&
      mainSrc.includes('handleWindowFullscreenChange'),
    'Electron controller must keep HTML5 and window fullscreen synchronized on enter and exit'
  );
});

test('mergeNetMirrorSyncSignal handles monotonic revisions, navigation, playback, and clear cleanly', () => {
  assert.equal(mergeNetMirrorSyncSignal(null, { action: 'NETMIRROR_PLAY' }), null);

  const initial = mergeNetMirrorSyncSignal(null, {
    action: 'NETMIRROR_NAVIGATE',
    url: 'https://netmirror.mov/movie/101',
    title: 'Sample Movie',
    revision: 1,
    syncSeq: 1,
    playing: false,
    currentTime: 0,
    updatedBy: 'host',
  });
  assert.ok(initial);
  assert.equal(initial.url, 'https://netmirror.mov/movie/101');
  assert.equal(initial.revision, 1);
  assert.equal(initial.playing, false);

  const played = mergeNetMirrorSyncSignal(initial, {
    action: 'NETMIRROR_PLAY',
    revision: 1,
    syncSeq: 2,
    playing: true,
    currentTime: 42.5,
    playbackRate: 1.25,
    duration: 7200,
    updatedBy: 'host',
  });
  assert.ok(played);
  assert.equal(played.playing, true);
  assert.equal(played.currentTime, 42.5);
  assert.equal(played.playbackRate, 1.25);

  // Stale lower revision must be ignored
  const staleRev = mergeNetMirrorSyncSignal(
    { ...played, revision: 2, syncSeq: 3 },
    { action: 'NETMIRROR_PAUSE', revision: 1, syncSeq: 9, playing: false, currentTime: 10 }
  );
  assert.equal(staleRev?.revision, 2);
  assert.equal(staleRev?.playing, true);

  // Stale lower syncSeq within same revision and URL must be ignored
  const staleSeq = mergeNetMirrorSyncSignal(played, {
    action: 'NETMIRROR_PAUSE',
    url: 'https://netmirror.mov/movie/101',
    revision: 1,
    syncSeq: 1,
    playing: false,
    currentTime: 5,
  });
  assert.equal(staleSeq?.playing, true);
  assert.equal(staleSeq?.currentTime, 42.5);

  // Higher revision navigation resets playback URL and title
  const nextEpisode = mergeNetMirrorSyncSignal(played, {
    action: 'NETMIRROR_NAVIGATE',
    url: 'https://netmirror.mov/tv/202',
    title: 'Series Episode 2',
    revision: 2,
    syncSeq: 1,
    playing: false,
    currentTime: 0,
  });
  assert.equal(nextEpisode?.revision, 2);
  assert.equal(nextEpisode?.url, 'https://netmirror.mov/tv/202');
  assert.equal(nextEpisode?.playing, false);

  // Clear removes sync state completely
  assert.equal(mergeNetMirrorSyncSignal(nextEpisode, { action: 'NETMIRROR_CLEAR' }), null);
});

test('sanitizeMediaCommand and one-shot session room grants validate strictly', () => {
  assert.deepEqual(sanitizeMediaCommand({ action: 'play' }), { action: 'play' });
  assert.deepEqual(sanitizeMediaCommand({ action: 'pause' }), { action: 'pause' });
  assert.deepEqual(sanitizeMediaCommand({ action: 'seek', currentTime: 120.5 }), {
    action: 'seek',
    currentTime: 120.5,
  });
  assert.deepEqual(sanitizeMediaCommand({ action: 'seek', currentTime: -10 }), {
    action: 'seek',
    currentTime: 0,
  });
  assert.equal(sanitizeMediaCommand({ action: 'seek', currentTime: Number.NaN }), null);
  assert.deepEqual(sanitizeMediaCommand({ action: 'rate', playbackRate: 5 }), {
    action: 'rate',
    playbackRate: 2,
  });
  assert.equal(sanitizeMediaCommand({ action: 'eval' }), null);

  const store = new Map<string, string>();
  const prevWindow = (globalThis as { window?: unknown }).window;
  (globalThis as { window: unknown }).window = {
    sessionStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => {
        store.set(k, String(v));
      },
      removeItem: (k: string) => {
        store.delete(k);
      },
    },
  };
  try {
    savePendingRoomHandoffGrant('room99', 'signed-grant-token');
    assert.equal(peekPendingRoomHandoffGrant('ROOM99'), 'signed-grant-token');
    assert.equal(consumePendingRoomHandoffGrant('room99'), 'signed-grant-token');
    assert.equal(consumePendingRoomHandoffGrant('ROOM99'), null);
  } finally {
    if (prevWindow === undefined) {
      delete (globalThis as { window?: unknown }).window;
    } else {
      (globalThis as { window?: unknown }).window = prevWindow;
    }
  }
});

test('Desktop and Mobile NetMirror integrations isolate popup ads silently and support Clear Popup Ads', () => {
  const root = process.cwd();
  const viewSrc = fs.readFileSync(path.join(root, 'electron/netmirror-view.ts'), 'utf8');
  const mainSrc = fs.readFileSync(path.join(root, 'electron/main.ts'), 'utf8');
  const preloadSrc = fs.readFileSync(path.join(root, 'electron/preload.ts'), 'utf8');
  const bridgeSrc = fs.readFileSync(path.join(root, 'src/lib/desktopBridge.ts'), 'utf8');
  const embedSrc = fs.readFileSync(path.join(root, 'src/components/vidsrc/NetMirrorEmbedView.tsx'), 'utf8');

  assert.ok(viewSrc.includes('popupWindows') && viewSrc.includes('clearPopupAds'));
  assert.ok(viewSrc.includes("wc.on('did-start-navigation'"), 'NetMirrorViewController must track main-frame navigations without flapping on subframes');
  assert.ok(viewSrc.includes('show: false') && viewSrc.includes('skipTaskbar: true') && viewSrc.includes('setAudioMuted(true)'));
  assert.equal(viewSrc.includes('shell.openExternal'), false, 'NetMirror popup handler must keep popup ads hidden inside app rather than launching external browser');
  assert.ok(mainSrc.includes("ipcMain.handle('netmirror:clear-popup-ads'"));
  assert.ok(preloadSrc.includes("CLEAR_POPUP_ADS: 'netmirror:clear-popup-ads'"));
  assert.ok(bridgeSrc.includes('clearPopupAds?: () => Promise<number>'));
  assert.ok(embedSrc.includes('data-testid="netmirror-clear-popup-ads"') && embedSrc.includes('Clear Popup Ads'));
  assert.ok(embedSrc.includes('media.readyState >= 1'), 'Duration seek must wait until video metadata reaches readyState >= 1');
  assert.ok(embedSrc.includes('autoLaunchedSyncKeyRef'), 'Website room viewers must auto-trigger app handoff when Admin opens/plays Server 2');
});
