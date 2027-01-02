import { BrowserWindow, WebContentsView, session, type WebFrameMain } from 'electron';
import {
  ensureNetMirrorExtensionLoaded,
  selectNetMirrorExtensionFolder,
  type DesktopExtensionStatus,
} from './netmirror-extension';
import {
  NETMIRROR_ENTRY_URL,
  isAllowedNetMirrorUrl,
  isDynamicRotatedNetMirrorUrl,
  normalizeSafeNetMirrorTarget,
  sanitizeExternalPopupUrl,
  sanitizeMediaCommand,
  sanitizeViewportBounds,
  type ViewportBounds,
} from './security';

export interface DesktopMediaStatus {
  found: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  buffering: boolean;
  readyState: number;
}

export interface NetMirrorViewState {
  status: 'idle' | 'loading' | 'ready' | 'error';
  navigating?: boolean;
  visible: boolean;
  currentUrl: string;
  title: string;
  canGoBack: boolean;
  canGoForward: boolean;
  isHtmlFullscreen: boolean;
  isWindowFullscreen: boolean;
  errorCode?: number;
  errorDescription?: string;
  lastPopupUrl?: string;
  popupCount?: number;
}

const NETMIRROR_PARTITION = 'persist:netmirror';
const ERR_ABORTED = -3;
const MAX_POPUP_WINDOWS = 15;

let permissionsConfigured = false;

function configureNetMirrorSessionPermissions(): void {
  if (permissionsConfigured) {
    return;
  }
  permissionsConfigured = true;
  const nmSession = session.fromPartition(NETMIRROR_PARTITION);

  nmSession.setPermissionRequestHandler((webContents, permission, callback) => {
    const url = webContents.getURL();
    const allowed =
      permission === 'fullscreen' && (isAllowedNetMirrorUrl(url) || isDynamicRotatedNetMirrorUrl(url));
    callback(allowed);
  });

  nmSession.setPermissionCheckHandler((_webContents, permission, requestingOrigin) => {
    return (
      permission === 'fullscreen' &&
      (isAllowedNetMirrorUrl(requestingOrigin) || isDynamicRotatedNetMirrorUrl(requestingOrigin))
    );
  });
}

export class NetMirrorViewController {
  private readonly hostWindow: BrowserWindow;
  private readonly onStateEmit: (state: NetMirrorViewState) => void;
  private view: WebContentsView | null = null;
  private readonly popupWindows = new Set<BrowserWindow>();
  private readonly redirectedSessionHosts = new Set<string>();
  private attached = false;
  private hasLoadedOnce = false;
  private hasInitialRender = false;
  private mainFrameFailed = false;
  private windowFullscreenByHtml = false;
  private currentBounds: ViewportBounds = { x: 0, y: 0, width: 0, height: 0 };
  private lastAppliedVisible: boolean | null = null;
  private lastAppliedBounds: ViewportBounds | null = null;
  private state: NetMirrorViewState = {
    status: 'idle',
    navigating: false,
    visible: false,
    currentUrl: NETMIRROR_ENTRY_URL,
    title: 'NetMirror',
    canGoBack: false,
    canGoForward: false,
    isHtmlFullscreen: false,
    isWindowFullscreen: false,
    popupCount: 0,
  };

  constructor(hostWindow: BrowserWindow, onStateEmit: (state: NetMirrorViewState) => void) {
    this.hostWindow = hostWindow;
    this.onStateEmit = onStateEmit;
  }

  getState(): NetMirrorViewState {
    return { ...this.state };
  }

  private emitState(patch: Partial<NetMirrorViewState>): NetMirrorViewState {
    const wc = this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
    const winFs = !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen();
    this.state = {
      ...this.state,
      ...patch,
      isWindowFullscreen:
        typeof patch.isWindowFullscreen === 'boolean'
          ? patch.isWindowFullscreen
          : winFs || this.windowFullscreenByHtml,
      canGoBack: wc ? wc.navigationHistory.canGoBack() : false,
      canGoForward: wc ? wc.navigationHistory.canGoForward() : false,
    };
    this.onStateEmit({ ...this.state });
    return { ...this.state };
  }

  private isPermittedNetMirrorUrl(rawUrl: string): boolean {
    if (isAllowedNetMirrorUrl(rawUrl)) {
      return true;
    }
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol !== 'https:' || parsed.username || parsed.password) {
        return false;
      }
      const host = parsed.hostname.trim().toLowerCase().replace(/\.+$/, '');
      return this.redirectedSessionHosts.has(host);
    } catch {
      return false;
    }
  }

  private recordNetMirrorRedirectIfPermitted(targetUrl: string): void {
    if (isAllowedNetMirrorUrl(targetUrl)) {
      return;
    }
    if (isDynamicRotatedNetMirrorUrl(targetUrl)) {
      try {
        const host = new URL(targetUrl).hostname.trim().toLowerCase().replace(/\.+$/, '');
        if (host) {
          this.redirectedSessionHosts.add(host);
        }
      } catch {
        // Ignore invalid redirect URL.
      }
    }
  }

  private emitToRendererSafeError(url: string, description: string): void {
    this.mainFrameFailed = true;
    this.hasInitialRender = false;
    this.emitState({
      status: 'error',
      navigating: false,
      currentUrl: url || this.state.currentUrl,
      errorDescription: description,
    });
    this.syncAttachmentAndBounds();
  }

  private exitingHtmlFullscreen = false;

  private async runWithTimeout<T>(promise: Promise<T>, ms: number, fallback: T): Promise<T> {
    let timer: ReturnType<typeof setTimeout> | null = null;
    try {
      return await Promise.race([
        promise,
        new Promise<T>((resolve) => {
          timer = setTimeout(() => resolve(fallback), ms);
        }),
      ]);
    } finally {
      if (timer !== null) {
        clearTimeout(timer);
      }
    }
  }

  private async probeFramesFirstMatch(
    frames: WebFrameMain[],
    script: string,
    timeoutMs: number
  ): Promise<boolean> {
    const valid = frames.filter((frame) => !frame.isDestroyed());
    if (valid.length === 0) {
      return false;
    }
    return await new Promise<boolean>((resolve) => {
      let settled = false;
      let pending = valid.length;
      const timer = setTimeout(() => {
        if (!settled) {
          settled = true;
          resolve(false);
        }
      }, timeoutMs);
      const finish = (matched: boolean) => {
        if (settled) {
          return;
        }
        if (matched) {
          settled = true;
          clearTimeout(timer);
          resolve(true);
          return;
        }
        pending -= 1;
        if (pending <= 0) {
          settled = true;
          clearTimeout(timer);
          resolve(false);
        }
      };
      for (const frame of valid) {
        void frame
          .executeJavaScript(script, true)
          .then((res) => finish(Boolean(res)))
          .catch(() => finish(false));
      }
    });
  }

  private async exitHtmlFullscreenInFrames(): Promise<void> {
    if (this.exitingHtmlFullscreen) {
      return;
    }
    this.exitingHtmlFullscreen = true;
    // Synchronous trigger (not awaiting exitFullscreen() inside OOPIF frames) avoids a Chromium
    // OOPIF deadlock where the returned Promise can stall while tearing down cross-origin fullscreen.
    const exitScript = `(() => {
      try {
        const w = window;
        if (w.art && w.art.fullscreen) {
          w.art.fullscreen = false;
        }
      } catch {}
      if (!document.fullscreenElement || typeof document.exitFullscreen !== 'function') {
        return false;
      }
      try {
        void document.exitFullscreen().catch(() => {});
        return true;
      } catch {
        return false;
      }
    })()`;
    try {
      const tasks: Array<Promise<unknown>> = [];
      if (this.view && !this.view.webContents.isDestroyed()) {
        // Exit innermost frames first (OOPIF child -> parent mainFrame) so Chromium clears
        // document.fullscreenElement cleanly inside the child player as well as the embed host.
        let frames: WebFrameMain[] = [];
        try {
          frames = this.view.webContents.mainFrame.framesInSubtree.slice().reverse();
        } catch {
          frames = [];
        }
        for (const frame of frames) {
          if (frame.isDestroyed()) continue;
          tasks.push(
            this.runWithTimeout(
              frame.executeJavaScript(exitScript, true).catch(() => false),
              120,
              false
            )
          );
        }
      }
      if (!this.hostWindow.isDestroyed() && !this.hostWindow.webContents.isDestroyed()) {
        tasks.push(
          this.runWithTimeout(
            this.hostWindow.webContents.executeJavaScript(exitScript, true).catch(() => false),
            120,
            false
          )
        );
      }
      if (tasks.length > 0) {
        await Promise.all(tasks);
      }
    } finally {
      this.exitingHtmlFullscreen = false;
    }
  }

  private trackPopupWindow(popupWin: BrowserWindow, initialUrl?: string): void {
    while (this.popupWindows.size >= MAX_POPUP_WINDOWS) {
      const oldest = this.popupWindows.values().next().value;
      if (!oldest) break;
      this.popupWindows.delete(oldest);
      if (!oldest.isDestroyed()) {
        oldest.destroy();
      }
    }
    if (!popupWin.isDestroyed()) {
      popupWin.setSkipTaskbar(true);
      popupWin.hide();
      popupWin.webContents.setAudioMuted(true);
      popupWin.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
      popupWin.webContents.on('will-navigate', (event, targetUrl) => {
        if (!sanitizeExternalPopupUrl(targetUrl)) {
          event.preventDefault();
        }
      });
    }
    this.popupWindows.add(popupWin);
    popupWin.once('closed', () => {
      this.popupWindows.delete(popupWin);
      this.emitState({ popupCount: this.popupWindows.size });
    });
    const safeUrl = sanitizeExternalPopupUrl(initialUrl ?? '');
    this.emitState({
      popupCount: this.popupWindows.size,
      ...(safeUrl ? { lastPopupUrl: safeUrl } : {}),
    });
  }

  private openHiddenPopupUrl(safeUrl: string): void {
    if (this.hostWindow.isDestroyed()) {
      return;
    }
    const popupWin = new BrowserWindow({
      show: false,
      width: 320,
      height: 240,
      skipTaskbar: true,
      focusable: false,
      webPreferences: {
        partition: NETMIRROR_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
      },
    });
    this.trackPopupWindow(popupWin, safeUrl);
    void popupWin.loadURL(safeUrl).catch(() => {});
  }

  clearPopupAds(): number {
    const count = this.popupWindows.size;
    if (count > 0) {
      const snapshot = Array.from(this.popupWindows);
      this.popupWindows.clear();
      for (const popupWin of snapshot) {
        if (!popupWin.isDestroyed()) {
          popupWin.destroy();
        }
      }
    }
    this.emitState({ popupCount: 0, lastPopupUrl: undefined });
    return count;
  }

  private ensureView(): WebContentsView {
    if (this.view && !this.view.webContents.isDestroyed()) {
      return this.view;
    }

    configureNetMirrorSessionPermissions();

    const view = new WebContentsView({
      webPreferences: {
        partition: NETMIRROR_PARTITION,
        contextIsolation: true,
        nodeIntegration: false,
        sandbox: true,
        webSecurity: true,
        allowRunningInsecureContent: false,
        javascript: true,
        autoplayPolicy: 'no-user-gesture-required',
      },
    });
    view.setBackgroundColor('#090b10');

    const wc = view.webContents;

    wc.setWindowOpenHandler((details) => {
      const safeExternal = sanitizeExternalPopupUrl(details.url);
      if (safeExternal || details.url === 'about:blank') {
        return {
          action: 'allow',
          overrideBrowserWindowOptions: {
            show: false,
            width: 320,
            height: 240,
            skipTaskbar: true,
            focusable: false,
            webPreferences: {
              partition: NETMIRROR_PARTITION,
              contextIsolation: true,
              nodeIntegration: false,
              sandbox: true,
              webSecurity: true,
              allowRunningInsecureContent: false,
            },
          },
        };
      }
      return { action: 'deny' };
    });

    wc.on('did-create-window', (popupWin, details) => {
      this.trackPopupWindow(popupWin, details.url);
    });

    wc.on('will-redirect', (details) => {
      if (details.isMainFrame) {
        this.recordNetMirrorRedirectIfPermitted(details.url);
      }
    });

    wc.on('will-navigate', (event, targetUrl) => {
      if (!event.isMainFrame) {
        return;
      }
      if (this.isPermittedNetMirrorUrl(targetUrl)) {
        return;
      }
      event.preventDefault();
      const safeExternal = sanitizeExternalPopupUrl(targetUrl);
      if (safeExternal) {
        this.openHiddenPopupUrl(safeExternal);
      }
    });

    wc.on('did-start-navigation', (details) => {
      if (!details.isMainFrame || details.isSameDocument) {
        return;
      }
      this.mainFrameFailed = false;
      this.emitState({
        status: this.hasInitialRender ? 'ready' : 'loading',
        navigating: true,
        errorCode: undefined,
        errorDescription: undefined,
      });
    });

    wc.on('did-start-loading', () => {
      if (!this.hasInitialRender) {
        this.mainFrameFailed = false;
        this.emitState({
          status: 'loading',
          navigating: true,
          errorCode: undefined,
          errorDescription: undefined,
        });
      }
    });

    const markReadyIfPermitted = () => {
      const loadedUrl = wc.getURL() || this.state.currentUrl;
      if (this.mainFrameFailed || !this.isPermittedNetMirrorUrl(loadedUrl)) {
        return;
      }
      this.hasInitialRender = true;
      this.emitState({
        status: 'ready',
        navigating: false,
        currentUrl: loadedUrl,
        errorCode: undefined,
        errorDescription: undefined,
      });
      this.syncAttachmentAndBounds();
    };

    wc.on('dom-ready', markReadyIfPermitted);
    wc.on('did-finish-load', markReadyIfPermitted);

    wc.on('did-stop-loading', () => {
      const loadedUrl = wc.getURL() || this.state.currentUrl;
      if (!this.mainFrameFailed && this.state.status === 'loading') {
        if (this.isPermittedNetMirrorUrl(loadedUrl)) {
          markReadyIfPermitted();
          return;
        }
        this.emitToRendererSafeError(
          loadedUrl,
          'NetMirror redirected to an unrecognized domain. Use Open in new tab or try again.'
        );
        return;
      }
      if (this.state.navigating) {
        this.emitState({ navigating: false });
      }
    });

    wc.on('did-fail-load', (_event, errorCode, errorDescription, validatedURL, isMainFrame) => {
      if (!isMainFrame || errorCode === ERR_ABORTED) {
        return;
      }
      this.mainFrameFailed = true;
      this.hasInitialRender = false;
      this.emitState({
        status: 'error',
        navigating: false,
        currentUrl: validatedURL || this.state.currentUrl,
        errorCode,
        errorDescription: errorDescription || 'Failed to load NetMirror.',
      });
      // Hide the native surface on main-frame error so the in-app React error overlay is clickable.
      this.syncAttachmentAndBounds();
    });

    wc.on('did-navigate', (_event, url) => {
      this.emitState({ currentUrl: url });
    });

    wc.on('did-navigate-in-page', (_event, url, isMainFrame) => {
      if (isMainFrame) {
        this.emitState({ currentUrl: url });
      }
    });

    wc.on('did-redirect-navigation', (details) => {
      if (details.isMainFrame) {
        this.recordNetMirrorRedirectIfPermitted(details.url);
        this.emitState({ currentUrl: details.url });
      }
    });

    wc.on('page-title-updated', (_event, title) => {
      if (title) {
        this.emitState({ title });
      }
    });

    wc.on('enter-html-full-screen', () => {
      if (!this.hostWindow.isDestroyed() && !this.hostWindow.isFullScreen()) {
        this.windowFullscreenByHtml = true;
        this.hostWindow.setFullScreen(true);
      }
      this.emitState({
        isHtmlFullscreen: true,
        isWindowFullscreen: !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen(),
      });
      this.syncAttachmentAndBounds();
    });

    wc.on('leave-html-full-screen', () => {
      this.windowFullscreenByHtml = false;
      this.emitState({ isHtmlFullscreen: false, isWindowFullscreen: false });
      if (!this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen()) {
        this.hostWindow.setFullScreen(false);
      }
      this.syncAttachmentAndBounds();
    });

    wc.on('before-input-event', (event, input) => {
      if (
        input.type === 'keyDown' &&
        input.key === 'Escape' &&
        !input.alt &&
        !input.control &&
        !input.meta &&
        !input.shift &&
        (this.state.isHtmlFullscreen ||
          this.state.isWindowFullscreen ||
          (!this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen()))
      ) {
        event.preventDefault();
        void this.exitFullscreen();
      }
    });

    this.view = view;
    return view;
  }

  private getWindowContentSize(): { width: number; height: number } {
    const [width = 0, height = 0] = this.hostWindow.getContentSize();
    return { width, height };
  }

  private syncAttachmentAndBounds(): void {
    if (!this.view || this.view.webContents.isDestroyed() || this.hostWindow.isDestroyed()) {
      return;
    }
    const content = this.getWindowContentSize();
    const isWindowFs = !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen();
    const effectiveBounds =
      this.state.isHtmlFullscreen ||
      this.state.isWindowFullscreen ||
      this.windowFullscreenByHtml ||
      isWindowFs
        ? { x: 0, y: 0, width: Math.max(0, content.width), height: Math.max(0, content.height) }
        : this.currentBounds;

    const shouldShow =
      this.state.visible &&
      this.state.status === 'ready' &&
      effectiveBounds.width > 0 &&
      effectiveBounds.height > 0;

    if (shouldShow) {
      if (!this.attached) {
        this.hostWindow.contentView.addChildView(this.view);
        this.attached = true;
      }
      if (this.lastAppliedVisible !== true) {
        this.view.setVisible(true);
        this.lastAppliedVisible = true;
      }
      if (
        !this.lastAppliedBounds ||
        this.lastAppliedBounds.x !== effectiveBounds.x ||
        this.lastAppliedBounds.y !== effectiveBounds.y ||
        this.lastAppliedBounds.width !== effectiveBounds.width ||
        this.lastAppliedBounds.height !== effectiveBounds.height
      ) {
        this.view.setBounds(effectiveBounds);
        this.lastAppliedBounds = { ...effectiveBounds };
      }
    } else {
      if (this.lastAppliedVisible !== false) {
        this.view.setVisible(false);
        this.lastAppliedVisible = false;
      }
      if (
        !this.lastAppliedBounds ||
        this.lastAppliedBounds.x !== 0 ||
        this.lastAppliedBounds.y !== 0 ||
        this.lastAppliedBounds.width !== 0 ||
        this.lastAppliedBounds.height !== 0
      ) {
        this.view.setBounds({ x: 0, y: 0, width: 0, height: 0 });
        this.lastAppliedBounds = { x: 0, y: 0, width: 0, height: 0 };
      }
    }
  }

  mount(rawBounds: unknown): NetMirrorViewState {
    const view = this.ensureView();
    const bounds = sanitizeViewportBounds(rawBounds, this.getWindowContentSize());
    if (bounds) {
      this.currentBounds = bounds;
    }
    this.emitState({ visible: true });
    if (!this.hasLoadedOnce) {
      this.hasLoadedOnce = true;
      this.emitState({
        status: 'loading',
        currentUrl: NETMIRROR_ENTRY_URL,
        errorCode: undefined,
        errorDescription: undefined,
      });
      void ensureNetMirrorExtensionLoaded(session.fromPartition(NETMIRROR_PARTITION))
        .catch(() => null)
        .finally(() => {
          if (!view.webContents.isDestroyed()) {
            void view.webContents.loadURL(NETMIRROR_ENTRY_URL).catch(() => {
              // Error state is delivered cleanly via did-fail-load.
            });
          }
        });
    }
    this.syncAttachmentAndBounds();
    return this.getState();
  }

  async getExtensionStatus(): Promise<DesktopExtensionStatus> {
    return ensureNetMirrorExtensionLoaded(session.fromPartition(NETMIRROR_PARTITION), undefined, false);
  }

  async rescanExtension(): Promise<DesktopExtensionStatus> {
    const status = await ensureNetMirrorExtensionLoaded(
      session.fromPartition(NETMIRROR_PARTITION),
      undefined,
      true
    );
    if (status.loaded && this.view && !this.view.webContents.isDestroyed()) {
      this.reload();
    }
    return status;
  }

  async selectExtensionFolder(): Promise<DesktopExtensionStatus> {
    const status = await selectNetMirrorExtensionFolder(
      this.hostWindow,
      session.fromPartition(NETMIRROR_PARTITION)
    );
    if (status.loaded && this.view && !this.view.webContents.isDestroyed()) {
      this.reload();
    }
    return status;
  }

  updateBounds(rawBounds: unknown, visible: boolean): void {
    const bounds = sanitizeViewportBounds(rawBounds, this.getWindowContentSize());
    if (bounds) {
      this.currentBounds = bounds;
    }
    if (this.state.visible !== visible) {
      this.emitState({ visible });
    } else {
      this.syncAttachmentAndBounds();
      return;
    }
    this.syncAttachmentAndBounds();
  }

  syncLayout(): void {
    this.syncAttachmentAndBounds();
  }

  handleWindowFullscreenChange(isWindowFullscreen: boolean): void {
    const actualWinFs = !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen();
    if (isWindowFullscreen) {
      this.emitState({ isWindowFullscreen: true });
      this.syncAttachmentAndBounds();
      return;
    }
    if (actualWinFs) {
      // Ignore a delayed leave-full-screen event if the host window has already re-entered fullscreen.
      return;
    }
    const hadHtmlFs = this.state.isHtmlFullscreen;
    this.windowFullscreenByHtml = false;
    this.emitState({ isHtmlFullscreen: false, isWindowFullscreen: false });
    void this.exitHtmlFullscreenInFrames();
    if (hadHtmlFs) {
      // Ensure bounds restore promptly even while player exits DOM fullscreen.
      this.syncAttachmentAndBounds();
      return;
    }
    this.syncAttachmentAndBounds();
  }

  hide(): void {
    const wasHtmlFs = this.state.isHtmlFullscreen;
    if (!this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen() && (this.windowFullscreenByHtml || wasHtmlFs)) {
      this.windowFullscreenByHtml = false;
      this.hostWindow.setFullScreen(false);
    }
    if (wasHtmlFs) {
      void this.exitHtmlFullscreenInFrames();
    }
    this.emitState({
      visible: false,
      isHtmlFullscreen: false,
      isWindowFullscreen: !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen(),
    });
    this.syncAttachmentAndBounds();
  }

  reload(): NetMirrorViewState {
    const view = this.ensureView();
    this.emitState({
      status: 'loading',
      visible: true,
      errorCode: undefined,
      errorDescription: undefined,
    });
    const current = view.webContents.getURL();
    if (current && this.isPermittedNetMirrorUrl(current)) {
      view.webContents.reload();
    } else {
      this.hasLoadedOnce = true;
      void view.webContents.loadURL(NETMIRROR_ENTRY_URL).catch(() => {
        // Handled by did-fail-load.
      });
    }
    this.syncAttachmentAndBounds();
    return this.getState();
  }

  navigateHome(): NetMirrorViewState {
    const view = this.ensureView();
    this.hasLoadedOnce = true;
    this.emitState({
      status: 'loading',
      visible: true,
      currentUrl: NETMIRROR_ENTRY_URL,
      errorCode: undefined,
      errorDescription: undefined,
    });
    void view.webContents.loadURL(NETMIRROR_ENTRY_URL).catch(() => {
      // Handled by did-fail-load.
    });
    this.syncAttachmentAndBounds();
    return this.getState();
  }

  goBack(): void {
    if (this.view && !this.view.webContents.isDestroyed() && this.view.webContents.navigationHistory.canGoBack()) {
      this.view.webContents.navigationHistory.goBack();
    }
  }

  goForward(): void {
    if (this.view && !this.view.webContents.isDestroyed() && this.view.webContents.navigationHistory.canGoForward()) {
      this.view.webContents.navigationHistory.goForward();
    }
  }

  unmount(): void {
    if (!this.view) {
      return;
    }
    if (this.windowFullscreenByHtml && !this.hostWindow.isDestroyed()) {
      this.windowFullscreenByHtml = false;
      this.hostWindow.setFullScreen(false);
    }
    if (this.attached && !this.hostWindow.isDestroyed()) {
      try {
        this.hostWindow.contentView.removeChildView(this.view);
      } catch {
        // Already detached during window teardown.
      }
      this.attached = false;
    }
    this.lastAppliedVisible = null;
    this.lastAppliedBounds = null;
    this.emitState({ visible: false, isHtmlFullscreen: false, isWindowFullscreen: false });
  }

  loadUrl(rawUrl: unknown): NetMirrorViewState {
    if (typeof rawUrl !== 'string' || !this.isPermittedNetMirrorUrl(rawUrl)) {
      return this.getState();
    }
    const safeUrl = isAllowedNetMirrorUrl(rawUrl)
      ? normalizeSafeNetMirrorTarget(rawUrl)
      : new URL(rawUrl).toString();
    const view = this.ensureView();
    const current = view.webContents.getURL();
    if (current === safeUrl) {
      return this.getState();
    }
    this.hasLoadedOnce = true;
    this.mainFrameFailed = false;
    this.emitState({
      navigating: true,
      currentUrl: safeUrl,
      errorCode: undefined,
      errorDescription: undefined,
    });
    void view.webContents.loadURL(safeUrl).catch(() => {
      // Handled by did-fail-load.
    });
    this.syncAttachmentAndBounds();
    return this.getState();
  }

  async getMediaStatus(): Promise<DesktopMediaStatus> {
    const empty: DesktopMediaStatus = {
      found: false,
      playing: false,
      currentTime: 0,
      duration: 0,
      playbackRate: 1,
      buffering: false,
      readyState: 0,
    };
    if (!this.view || this.view.webContents.isDestroyed()) {
      return empty;
    }
    const probeScript = `(() => {
      const videos = Array.from(document.querySelectorAll('video'));
      if (!videos.length) return null;
      videos.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return (rb.width * rb.height) - (ra.width * ra.height);
      });
      const v = videos[0];
      const hasMedia = Boolean(v.currentSrc || v.src || v.readyState >= 1 || Number.isFinite(v.duration));
      if (!hasMedia) return null;
      const dur = Number.isFinite(v.duration) && v.duration > 0 ? v.duration : 0;
      const ct = Number.isFinite(v.currentTime) && v.currentTime >= 0 ? v.currentTime : 0;
      return {
        area: Math.round(v.getBoundingClientRect().width * v.getBoundingClientRect().height),
        playing: !v.paused && !v.ended && v.readyState >= 2,
        currentTime: ct,
        duration: dur,
        playbackRate: Number.isFinite(v.playbackRate) && v.playbackRate > 0 ? v.playbackRate : 1,
        buffering: !v.paused && v.readyState < 3,
        readyState: v.readyState || 0
      };
    })()`;

    let frames: WebFrameMain[] = [];
    try {
      frames = this.view.webContents.mainFrame.framesInSubtree;
    } catch {
      return empty;
    }

    const validFrames = frames.filter((frame) => !frame.isDestroyed());
    const frameResults = await Promise.all(
      validFrames.map((frame) =>
        this.runWithTimeout(
          frame
            .executeJavaScript(probeScript, true)
            .catch(() => null),
          220,
          null
        )
      )
    );

    let best: (DesktopMediaStatus & { area: number }) | null = null;
    for (const raw of frameResults) {
      const res = raw as
        | {
            area: number;
            playing: boolean;
            currentTime: number;
            duration: number;
            playbackRate: number;
            buffering: boolean;
            readyState: number;
          }
        | null;
      if (res && (!best || res.area > best.area)) {
        best = {
          found: true,
          playing: Boolean(res.playing),
          currentTime: Number(res.currentTime || 0),
          duration: Number(res.duration || 0),
          playbackRate: Number(res.playbackRate || 1),
          buffering: Boolean(res.buffering),
          readyState: Number(res.readyState || 0),
          area: Number(res.area || 0),
        };
      }
    }

    if (!best) {
      return empty;
    }
    return {
      found: true,
      playing: best.playing,
      currentTime: best.currentTime,
      duration: best.duration,
      playbackRate: best.playbackRate,
      buffering: best.buffering,
      readyState: best.readyState,
    };
  }

  async applyMediaCommand(rawCommand: unknown): Promise<boolean> {
    const cmd = sanitizeMediaCommand(rawCommand);
    if (!cmd || !this.view || this.view.webContents.isDestroyed()) {
      return false;
    }
    let frames: WebFrameMain[] = [];
    try {
      frames = this.view.webContents.mainFrame.framesInSubtree;
    } catch {
      return false;
    }

    const serializedCmd = JSON.stringify(cmd);
    const execScript = `(() => {
      const cmd = ${serializedCmd};
      const videos = Array.from(document.querySelectorAll('video'));
      if (!videos.length) return false;
      videos.sort((a, b) => {
        const ra = a.getBoundingClientRect();
        const rb = b.getBoundingClientRect();
        return (rb.width * rb.height) - (ra.width * ra.height);
      });
      const v = videos[0];
      if (!v) return false;
      if (typeof cmd.playbackRate === 'number') {
        v.playbackRate = cmd.playbackRate;
      }
      if (typeof cmd.currentTime === 'number' && Math.abs((v.currentTime || 0) - cmd.currentTime) > 0.15) {
        try { v.currentTime = cmd.currentTime; } catch {}
      }
      if (cmd.action === 'play') {
        const p = v.play();
        if (p && typeof p.catch === 'function') p.catch(() => {});
      } else if (cmd.action === 'pause') {
        v.pause();
      }
      return true;
    })()`;

    let applied = false;
    for (const frame of frames) {
      if (frame.isDestroyed()) {
        continue;
      }
      try {
        const ok = await frame.executeJavaScript(execScript, true);
        if (ok) {
          applied = true;
          break;
        }
      } catch {
        // Ignore transient frame detachments.
      }
    }
    return applied;
  }

  private waitForHtmlFullscreenState(expected: boolean, timeoutMs = 250): Promise<boolean> {
    if (this.state.isHtmlFullscreen === expected) {
      return Promise.resolve(true);
    }
    const wc = this.view && !this.view.webContents.isDestroyed() ? this.view.webContents : null;
    if (!wc) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        if (expected) {
          wc.removeListener('enter-html-full-screen', onEvent);
        } else {
          wc.removeListener('leave-html-full-screen', onEvent);
        }
        clearTimeout(timer);
        resolve(ok);
      };
      const onEvent = () => finish(true);
      const timer = setTimeout(() => finish(this.state.isHtmlFullscreen === expected), timeoutMs);
      if (expected) {
        wc.once('enter-html-full-screen', onEvent);
      } else {
        wc.once('leave-html-full-screen', onEvent);
      }
    });
  }

  async exitFullscreen(): Promise<void> {
    const wasHtmlFs = this.state.isHtmlFullscreen;
    const wasWinFs = !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen();

    // Update UI state, layout bounds, and host window immediately so Escape / Exit Fullscreen
    // responds without blocking behind nested OOPIF teardown timers.
    this.windowFullscreenByHtml = false;
    this.emitState({ isHtmlFullscreen: false, isWindowFullscreen: false });
    if (!this.hostWindow.isDestroyed() && wasWinFs) {
      this.hostWindow.setFullScreen(false);
    }
    this.syncAttachmentAndBounds();

    const exitFramesPromise = this.runWithTimeout(this.exitHtmlFullscreenInFrames(), 140, undefined);
    if (wasHtmlFs) {
      await Promise.all([
        exitFramesPromise,
        this.waitForHtmlFullscreenState(false, 160),
      ]);
    } else {
      await exitFramesPromise;
    }
    this.syncAttachmentAndBounds();
  }

  async toggleFullscreen(): Promise<boolean> {
    const isWindowFs = !this.hostWindow.isDestroyed() && this.hostWindow.isFullScreen();
    if (this.state.isHtmlFullscreen || this.state.isWindowFullscreen || isWindowFs) {
      await this.exitFullscreen();
      return false;
    }

    if (this.view && !this.view.webContents.isDestroyed()) {
      let frames: WebFrameMain[] = [];
      try {
        frames = this.view.webContents.mainFrame.framesInSubtree;
      } catch {
        frames = [];
      }

      // Focus the WebContentsView before requesting HTML5 fullscreen so Chromium
      // grants transient user activation cleanly, preferring native player fullscreen.
      this.view.webContents.focus();
      const enterScript = `(async () => {
        const videos = Array.from(document.querySelectorAll('video'));
        if (!videos.length) return false;
        videos.sort((a, b) => {
          const ra = a.getBoundingClientRect();
          const rb = b.getBoundingClientRect();
          return (rb.width * rb.height) - (ra.width * ra.height);
        });
        const v = videos[0];
        if (!v) return false;
        const hasMedia = Boolean(v.currentSrc || v.src || v.readyState >= 1 || Number.isFinite(v.duration));
        if (!hasMedia) return false;
        const playerRoot =
          v.closest('.art-video-player') ||
          v.closest('.video-js') ||
          v.closest('.plyr') ||
          v.parentElement ||
          v;
        const target = playerRoot && typeof playerRoot.requestFullscreen === 'function' ? playerRoot : v;
        if (target && typeof target.requestFullscreen === 'function') {
          try {
            await target.requestFullscreen();
            if (document.fullscreenElement) {
              return true;
            }
          } catch {}
        }
        const fsBtn = playerRoot?.querySelector?.('.art-control-fullscreen, [data-plyr="fullscreen"], .vjs-fullscreen-control');
        if (fsBtn && typeof fsBtn.click === 'function') {
          try {
            fsBtn.click();
            return Boolean(document.fullscreenElement);
          } catch {}
        }
        return false;
      })()`;

      // Race all active frames so an active video player enters immediately (~10ms)
      // instead of waiting on hung third-party ad subframes.
      const frameEntered = await this.probeFramesFirstMatch(frames, enterScript, 140);
      if (this.state.isHtmlFullscreen || (frameEntered && (await this.waitForHtmlFullscreenState(true, 180)))) {
        return true;
      }

      // Fallback: if the player <iframe> is mounted on the NetMirror watch page while media
      // is still loading, fullscreen the player <iframe> directly so NetMirror's header/chrome hide cleanly.
      try {
        const mainFrame = this.view.webContents.mainFrame;
        if (mainFrame && !mainFrame.isDestroyed()) {
          const iframeEntered = await this.runWithTimeout(
            mainFrame
              .executeJavaScript(
                `(async () => {
                  const iframes = Array.from(document.querySelectorAll('iframe')).filter((el) => {
                    const rect = el.getBoundingClientRect();
                    const src = (el.getAttribute('src') || '').toLowerCase();
                    return (
                      rect.width >= 200 &&
                      rect.height >= 150 &&
                      (el.allowFullscreen || /watch|embed|player|play/.test(src))
                    );
                  });
                  iframes.sort((a, b) => {
                    const ra = a.getBoundingClientRect();
                    const rb = b.getBoundingClientRect();
                    return (rb.width * rb.height) - (ra.width * ra.height);
                  });
                  const targetIframe = iframes[0];
                  if (!targetIframe || typeof targetIframe.requestFullscreen !== 'function') {
                    return false;
                  }
                  try {
                    await targetIframe.requestFullscreen();
                    return Boolean(document.fullscreenElement);
                  } catch {
                    return false;
                  }
                })()`,
                true
              )
              .catch(() => false),
            140,
            false
          );
          if (
            this.state.isHtmlFullscreen ||
            (iframeEntered && (await this.waitForHtmlFullscreenState(true, 180)))
          ) {
            return true;
          }
        }
      } catch {
        // Ignore main frame navigation transitions.
      }
    }

    // Fallback when neither a video player nor embed iframe promoted the view to HTML5
    // fullscreen: expand the Desktop window + WebContentsView immediately so chrome hides.
    if (!this.hostWindow.isDestroyed()) {
      this.windowFullscreenByHtml = true;
      this.emitState({ isWindowFullscreen: true });
      this.syncAttachmentAndBounds();
      this.hostWindow.setFullScreen(true);
      return true;
    }
    return false;
  }

  destroy(): void {
    this.clearPopupAds();
    this.unmount();
    if (this.view && !this.view.webContents.isDestroyed()) {
      this.view.webContents.close();
    }
    this.view = null;
    this.hasLoadedOnce = false;
    this.hasInitialRender = false;
  }
}
