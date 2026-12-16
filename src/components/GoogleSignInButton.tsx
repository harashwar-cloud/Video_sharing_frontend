import React, { useEffect, useRef, useState } from 'react';
import {
  buildGoogleOriginDiagnosticHint,
  getCurrentBrowserOrigin,
  isValidGoogleClientIdFormat,
} from '../utils/authValidation.ts';

interface GoogleCredentialResponse {
  credential?: string;
}

interface GoogleIdApi {
  initialize: (config: {
    client_id: string;
    callback: (response: GoogleCredentialResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
    ux_mode?: 'popup' | 'redirect';
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      width?: number;
      logo_alignment?: 'left' | 'center';
    }
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleIdApi;
      };
    };
  }
}

interface GoogleSignInButtonProps {
  onCredential: (credential: string) => void | Promise<void>;
  onError?: (message: string) => void;
  disabled?: boolean;
}

let initializedGsiClientId: string | null = null;
let activeCredentialCallback: ((credential: string) => void | Promise<void>) | null = null;
let activeErrorCallback: ((message: string) => void) | undefined;

export const GoogleSignInButton: React.FC<GoogleSignInButtonProps> = ({
  onCredential,
  onError,
  disabled = false,
}) => {
  const rawClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const hasValidClientId = isValidGoogleClientIdFormat(rawClientId);
  const clientId = hasValidClientId ? rawClientId : '';
  const browserOrigin = getCurrentBrowserOrigin();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const callbackRef = useRef(onCredential);
  const errorRef = useRef(onError);
  const [sdkReady, setSdkReady] = useState<boolean>(false);
  const [loadFailed, setLoadFailed] = useState<boolean>(false);

  callbackRef.current = onCredential;
  errorRef.current = onError;
  activeCredentialCallback = onCredential;
  activeErrorCallback = onError;

  useEffect(() => {
    if (!clientId) {
      if (import.meta.env.DEV) {
        console.warn(
          rawClientId
            ? '[Movbee Google Auth] VITE_GOOGLE_CLIENT_ID does not match the expected *.apps.googleusercontent.com Web Client ID format.'
            : '[Movbee Google Auth] VITE_GOOGLE_CLIENT_ID is missing. Set it in Video_sharing_frontend_git/.env to match backend GOOGLE_CLIENT_ID.'
        );
      }
      return;
    }

    let cancelled = false;
    let attempts = 0;

    const tryRender = () => {
      if (cancelled) return true;
      const gsi = window.google?.accounts?.id;
      const el = containerRef.current;
      if (!gsi || !el) {
        return false;
      }

      try {
        activeCredentialCallback = (cred: string) => callbackRef.current(cred);
        activeErrorCallback = (msg: string) => errorRef.current?.(msg);

        if (initializedGsiClientId !== clientId) {
          gsi.initialize({
            client_id: clientId,
            ux_mode: 'popup',
            callback: (resp: GoogleCredentialResponse) => {
              if (resp?.credential) {
                void activeCredentialCallback?.(resp.credential);
              } else {
                activeErrorCallback?.('Google Sign-In did not return a credential.');
              }
            },
            error_callback: (err: { type?: string; message?: string }) => {
              const errType = err?.type || 'unknown';
              if (errType === 'popup_closed') {
                return;
              }
              const hint = buildGoogleOriginDiagnosticHint(getCurrentBrowserOrigin());
              if (import.meta.env.DEV) {
                console.warn(`[Movbee Google Auth] Google Identity error (${errType}). ${hint}`);
              }
              activeErrorCallback?.(
                `Google Sign-In could not open from this origin (${errType}). ${hint}`
              );
            },
          });
          initializedGsiClientId = clientId;
        }
        el.innerHTML = '';
        gsi.renderButton(el, {
          type: 'standard',
          theme: 'filled_black',
          size: 'large',
          text: 'continue_with',
          shape: 'rectangular',
          width: Math.min(360, Math.max(240, el.clientWidth || 340)),
          logo_alignment: 'left',
        });
        setSdkReady(true);
        setLoadFailed(false);
      } catch (err) {
        if (import.meta.env.DEV) {
          console.warn(
            `[Movbee Google Auth] Initialization failed. ${buildGoogleOriginDiagnosticHint(getCurrentBrowserOrigin())}`,
            err instanceof Error ? err.message : ''
          );
        }
        setLoadFailed(true);
      }
      return true;
    };

    if (tryRender()) {
      return () => {
        cancelled = true;
      };
    }

    const timer = window.setInterval(() => {
      attempts += 1;
      if (tryRender()) {
        window.clearInterval(timer);
      } else if (attempts >= 30) {
        window.clearInterval(timer);
        if (!cancelled) {
          if (import.meta.env.DEV) {
            console.warn(
              `[Movbee Google Auth] Google Identity script did not become ready from ${getCurrentBrowserOrigin()}.`
            );
          }
          setLoadFailed(true);
        }
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [clientId, rawClientId]);

  if (!clientId) {
    return (
      <div className="space-y-2">
        <button
          type="button"
          disabled
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-[#263044] bg-[#161b29] text-[#94a3b8] font-medium text-sm flex items-center justify-center gap-3 cursor-not-allowed opacity-75"
          title="Configure a valid VITE_GOOGLE_CLIENT_ID to enable Google Sign-In"
        >
          <GoogleLogo />
          <span>Continue with Google</span>
        </button>
        <p className="text-xs text-center text-[#94a3b8]">
          {rawClientId
            ? 'VITE_GOOGLE_CLIENT_ID format appears invalid. Check frontend .env configuration.'
            : 'Google Sign-In requires VITE_GOOGLE_CLIENT_ID configuration.'}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      <div
        ref={containerRef}
        className={`flex justify-center min-h-[44px] ${disabled ? 'pointer-events-none opacity-60' : ''}`}
      />
      {!sdkReady && !loadFailed && (
        <button
          type="button"
          disabled
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-[#263044] bg-[#161b29] text-[#cbd5e1] text-sm font-medium flex items-center justify-center gap-3"
        >
          <GoogleLogo />
          <span>Continue with Google</span>
        </button>
      )}
      {loadFailed && (
        <button
          type="button"
          onClick={() =>
            onError?.(
              `Google Sign-In failed to initialize. Check your connection or ensure ${browserOrigin || 'this origin'} is allowed.`
            )
          }
          className="w-full min-h-[44px] py-2.5 px-4 rounded-xl border border-[#263044] bg-[#161b29] hover:border-[#3b4b6b] hover:bg-[#1b2234] text-[#f8fafc] text-sm font-medium flex items-center justify-center gap-3 transition-colors"
        >
          <GoogleLogo />
          <span>Continue with Google</span>
        </button>
      )}
    </div>
  );
};

const GoogleLogo: React.FC = () => (
  <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#EA4335"
      d="M12 5.04c1.94 0 3.51.68 4.6 1.72l3.42-3.42C17.95 1.4 15.24.36 12 .36 7.31.36 3.26 3.05 1.29 6.96l3.99 3.1C6.24 7.12 8.89 5.04 12 5.04z"
    />
    <path
      fill="#4285F4"
      d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.95 3.71-8.7z"
    />
    <path
      fill="#FBBC05"
      d="M5.28 14.94A7.19 7.19 0 0 1 4.9 12c0-1.02.18-2.01.38-2.94L1.29 5.96A11.96 11.96 0 0 0 0 12c0 1.94.46 3.77 1.29 5.4l3.99-2.46z"
    />
    <path
      fill="#34A853"
      d="M12 23.64c3.24 0 5.95-1.07 7.94-2.91l-3.71-2.88c-1.07.72-2.44 1.15-4.23 1.15-3.11 0-5.76-2.08-6.72-4.96l-3.99 3.04C3.26 20.95 7.31 23.64 12 23.64z"
    />
  </svg>
);
