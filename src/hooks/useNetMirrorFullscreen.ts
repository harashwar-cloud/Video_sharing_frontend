import { useEffect, useState } from 'react';
import {
  getMovbeeDesktopBridge,
  isMovbeeDesktopApp,
  type DesktopNetMirrorState,
} from '../lib/desktopBridge';

/**
 * Tracks whether Movbee Desktop NetMirror playback or the host window is in fullscreen
 * so outer application shells (VidSrcShell, Room header/sidebar, NetMirror chrome) can
 * hide cleanly during fullscreen playback and restore immediately on exit.
 */
export function useNetMirrorFullscreen(): {
  isDesktop: boolean;
  isDesktopFullscreen: boolean;
  isDocumentFullscreen: boolean;
  isAnyFullscreen: boolean;
} {
  const isDesktop = isMovbeeDesktopApp();

  const [isDesktopFullscreen, setIsDesktopFullscreen] = useState<boolean>(() => {
    if (!isDesktop) {
      return false;
    }
    return false;
  });

  const [isDocumentFullscreen, setIsDocumentFullscreen] = useState<boolean>(() => {
    if (typeof document === 'undefined') {
      return false;
    }
    return Boolean(document.fullscreenElement);
  });

  useEffect(() => {
    const onFsChange = () => {
      setIsDocumentFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    const desktop = getMovbeeDesktopBridge();
    if (!desktop?.netmirror) {
      return;
    }
    let mounted = true;
    void desktop.netmirror
      .getState?.()
      ?.then((next: DesktopNetMirrorState | null) => {
        if (!mounted || !next) {
          return;
        }
        setIsDesktopFullscreen(Boolean(next.isHtmlFullscreen || next.isWindowFullscreen));
      })
      .catch(() => {
        // Keep last known state if IPC is not ready yet.
      });

    const unsub = desktop.netmirror.onStateChange((next: DesktopNetMirrorState) => {
      if (!mounted) {
        return;
      }
      setIsDesktopFullscreen(Boolean(next.isHtmlFullscreen || next.isWindowFullscreen));
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  return {
    isDesktop,
    isDesktopFullscreen,
    isDocumentFullscreen,
    isAnyFullscreen: isDocumentFullscreen || (isDesktop && isDesktopFullscreen),
  };
}
