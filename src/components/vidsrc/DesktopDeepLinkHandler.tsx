import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { api, getToken, setAuthData } from '../../services/api';
import {
  getMovbeeDesktopBridge,
  savePendingRoomHandoffGrant,
  type DesktopDeepLinkPayload,
} from '../../lib/desktopBridge';

// Module-level deduplication prevents React.StrictMode double-mount cleanup from
// dropping a single-use initial IPC deep-link payload before it resolves.
let initialConsumePromise: Promise<DesktopDeepLinkPayload | null> | null = null;
const handledDeepLinkKeys = new Set<string>();

function getDeepLinkKey(payload: DesktopDeepLinkPayload): string {
  return `${payload.url}|${payload.code || ''}`;
}

export const DesktopDeepLinkHandler: React.FC = () => {
  const navigate = useNavigate();
  const navigateRef = useRef(navigate);
  navigateRef.current = navigate;

  const [exchangingNotice, setExchangingNotice] = useState<string | null>(null);
  const [errorBanner, setErrorBanner] = useState<string | null>(null);

  const handlePayload = useCallback(async (payload: DesktopDeepLinkPayload | null) => {
    if (!payload || !payload.nextPath) {
      return;
    }
    const key = getDeepLinkKey(payload);
    if (handledDeepLinkKeys.has(key)) {
      return;
    }
    handledDeepLinkKeys.add(key);

    if (!payload.code) {
      if (payload.nextPath.startsWith('/room/') && !getToken()) {
        navigateRef.current(`/login?redirect=${encodeURIComponent(payload.nextPath)}`, {
          replace: true,
        });
        return;
      }
      navigateRef.current(payload.nextPath, { replace: true });
      return;
    }

    setExchangingNotice('Signing you into Movbee Desktop...');
    setErrorBanner(null);

    try {
      const res = await api.exchangeDesktopHandoff(payload.code);
      setAuthData(res.token, res.username, res.role, res.isTeamMember);
      if (res.verifiedRoomCode && res.roomEntryGrant) {
        savePendingRoomHandoffGrant(res.verifiedRoomCode, res.roomEntryGrant);
      }
      navigateRef.current(res.redirectPath || payload.nextPath, { replace: true });
    } catch {
      setErrorBanner(
        'Your quick desktop sign-in ticket expired or was already used. Sign in below to continue.'
      );
      if (!getToken()) {
        navigateRef.current(`/login?redirect=${encodeURIComponent(payload.nextPath)}`, {
          replace: true,
        });
      } else {
        navigateRef.current(payload.nextPath, { replace: true });
      }
    } finally {
      setExchangingNotice(null);
    }
  }, []);

  useEffect(() => {
    const desktop = getMovbeeDesktopBridge();
    if (!desktop) {
      return;
    }

    if (!initialConsumePromise && desktop.consumePendingDeepLink) {
      initialConsumePromise = desktop.consumePendingDeepLink().catch(() => null);
    }
    if (initialConsumePromise) {
      void initialConsumePromise.then((pending) => {
        if (pending) {
          void handlePayload(pending);
        }
      });
    }

    const unsubscribe = desktop.onDeepLink?.((payload) => {
      void handlePayload(payload);
    });

    return () => {
      unsubscribe?.();
    };
  }, [handlePayload]);

  if (!exchangingNotice && !errorBanner) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 right-4 z-50 max-w-sm rounded-xl border border-[var(--mb-border-default)] bg-[var(--mb-bg-elevated)] px-4 py-3 shadow-lg text-xs text-[var(--mb-text-primary)] flex items-center gap-2.5"
    >
      {exchangingNotice ? (
        <>
          <Loader2 className="w-4 h-4 animate-spin text-[var(--mb-accent-primary)] shrink-0" aria-hidden="true" />
          <span>{exchangingNotice}</span>
        </>
      ) : (
        <div className="flex items-center justify-between gap-3 w-full">
          <span>{errorBanner}</span>
          <button
            type="button"
            onClick={() => setErrorBanner(null)}
            className="text-[var(--mb-text-muted)] hover:text-[var(--mb-text-primary)] font-semibold shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}
    </div>
  );
};
