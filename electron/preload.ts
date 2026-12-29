import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron';

export interface DesktopViewportBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface DesktopNetMirrorState {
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

export interface DesktopMediaStatus {
  found: boolean;
  playing: boolean;
  currentTime: number;
  duration: number;
  playbackRate: number;
  buffering: boolean;
  readyState: number;
}

export interface DesktopMediaCommand {
  action: 'play' | 'pause' | 'seek' | 'rate';
  currentTime?: number;
  playbackRate?: number;
}

export interface DesktopExtensionStatus {
  loaded: boolean;
  id: string | null;
  name: string;
  version: string | null;
  source: 'custom' | 'appdata' | 'chrome' | 'edge' | 'brave' | 'none';
  sourcePath: string | null;
  storeUrl: string;
  error?: string | null;
}

export interface DesktopDeepLinkPayload {
  url: string;
  nextPath: string;
  code: string | null;
}

const CHANNELS = {
  MOUNT: 'netmirror:mount',
  UPDATE_BOUNDS: 'netmirror:update-bounds',
  HIDE: 'netmirror:hide',
  RELOAD: 'netmirror:reload',
  HOME: 'netmirror:home',
  BACK: 'netmirror:back',
  FORWARD: 'netmirror:forward',
  UNMOUNT: 'netmirror:unmount',
  LOAD_URL: 'netmirror:load-url',
  MEDIA_STATUS: 'netmirror:media-status',
  MEDIA_COMMAND: 'netmirror:media-command',
  GET_EXTENSION_STATUS: 'netmirror:get-extension-status',
  RESCAN_EXTENSION: 'netmirror:rescan-extension',
  SELECT_EXTENSION_FOLDER: 'netmirror:select-extension-folder',
  TOGGLE_FULLSCREEN: 'netmirror:toggle-fullscreen',
  GET_STATE: 'netmirror:get-state',
  CLEAR_POPUP_ADS: 'netmirror:clear-popup-ads',
  OPEN_EXTERNAL: 'netmirror:open-external',
  STATE_CHANGED: 'netmirror:state-changed',
  CONSUME_DEEP_LINK: 'desktop:consume-deep-link',
  DEEP_LINK: 'desktop:deep-link',
} as const;

contextBridge.exposeInMainWorld('movbeeDesktop', {
  isDesktop: true,
  platform: process.platform,
  netmirror: {
    mount: (bounds: DesktopViewportBounds): Promise<DesktopNetMirrorState> =>
      ipcRenderer.invoke(CHANNELS.MOUNT, bounds),
    updateBounds: (bounds: DesktopViewportBounds, visible: boolean): Promise<void> =>
      ipcRenderer.invoke(CHANNELS.UPDATE_BOUNDS, bounds, visible),
    hide: (): Promise<void> => ipcRenderer.invoke(CHANNELS.HIDE),
    reload: (): Promise<DesktopNetMirrorState> => ipcRenderer.invoke(CHANNELS.RELOAD),
    navigateHome: (): Promise<DesktopNetMirrorState> => ipcRenderer.invoke(CHANNELS.HOME),
    goBack: (): Promise<void> => ipcRenderer.invoke(CHANNELS.BACK),
    goForward: (): Promise<void> => ipcRenderer.invoke(CHANNELS.FORWARD),
    unmount: (): Promise<void> => ipcRenderer.invoke(CHANNELS.UNMOUNT),
    loadUrl: (url: string): Promise<DesktopNetMirrorState> =>
      ipcRenderer.invoke(CHANNELS.LOAD_URL, url),
    getMediaStatus: (): Promise<DesktopMediaStatus> =>
      ipcRenderer.invoke(CHANNELS.MEDIA_STATUS),
    applyMediaCommand: (command: DesktopMediaCommand): Promise<boolean> =>
      ipcRenderer.invoke(CHANNELS.MEDIA_COMMAND, command),
    getExtensionStatus: (): Promise<DesktopExtensionStatus> =>
      ipcRenderer.invoke(CHANNELS.GET_EXTENSION_STATUS),
    rescanExtension: (): Promise<DesktopExtensionStatus> =>
      ipcRenderer.invoke(CHANNELS.RESCAN_EXTENSION),
    selectExtensionFolder: (): Promise<DesktopExtensionStatus> =>
      ipcRenderer.invoke(CHANNELS.SELECT_EXTENSION_FOLDER),
    getState: (): Promise<DesktopNetMirrorState | null> =>
      ipcRenderer.invoke(CHANNELS.GET_STATE),
    clearPopupAds: (): Promise<number> =>
      ipcRenderer.invoke(CHANNELS.CLEAR_POPUP_ADS),
    toggleFullscreen: (): Promise<boolean> =>
      ipcRenderer.invoke(CHANNELS.TOGGLE_FULLSCREEN),
    openExternal: (url?: string): Promise<boolean> =>
      ipcRenderer.invoke(CHANNELS.OPEN_EXTERNAL, url),
    onStateChange: (listener: (state: DesktopNetMirrorState) => void): (() => void) => {
      const wrapped = (_event: IpcRendererEvent, state: DesktopNetMirrorState) => {
        listener(state);
      };
      ipcRenderer.on(CHANNELS.STATE_CHANGED, wrapped);
      return () => {
        ipcRenderer.removeListener(CHANNELS.STATE_CHANGED, wrapped);
      };
    },
  },
  consumePendingDeepLink: (): Promise<DesktopDeepLinkPayload | null> =>
    ipcRenderer.invoke(CHANNELS.CONSUME_DEEP_LINK),
  onDeepLink: (listener: (payload: DesktopDeepLinkPayload) => void): (() => void) => {
    const wrapped = (_event: IpcRendererEvent, payload: DesktopDeepLinkPayload) => {
      listener(payload);
    };
    ipcRenderer.on(CHANNELS.DEEP_LINK, wrapped);
    return () => {
      ipcRenderer.removeListener(CHANNELS.DEEP_LINK, wrapped);
    };
  },
});
