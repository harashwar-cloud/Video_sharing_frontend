import { api } from '../services/api';
import { isValidGoogleClientIdFormat } from './authValidation.ts';
import type { DriveOAuthStatus } from './googleDriveHelpers';

interface GoogleOAuth2TokenResponse {
  access_token?: string;
  expires_in?: number;
  scope?: string;
  error?: string;
  error_description?: string;
}

interface GoogleOAuth2TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string }) => void;
}

interface GoogleOAuth2Namespace {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    prompt?: string;
    callback: (response: GoogleOAuth2TokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => GoogleOAuth2TokenClient;
}

const DRIVE_READONLY_SCOPES = 'https://www.googleapis.com/auth/drive.readonly openid email';

export async function connectGoogleDriveWithAccountChooser(options: {
  driveStatus?: DriveOAuthStatus | null;
  redirectPath: string;
  onSuccess?: (connection: any) => Promise<void> | void;
}): Promise<{ startedRedirect: boolean }> {
  const { driveStatus, redirectPath, onSuccess } = options;

  // Prefer server-side PKCE OAuth when both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET are configured.
  if (driveStatus?.configured?.oauth) {
    const res = await api.connectGoogleDrive(redirectPath);
    window.location.assign(res.authorizationUrl);
    return { startedRedirect: true };
  }

  // Fallback / default browser flow: Google Identity Services Token Client (asks which Google account in popup!)
  const clientId = (import.meta.env?.VITE_GOOGLE_CLIENT_ID || '').trim();
  if (!isValidGoogleClientIdFormat(clientId)) {
    throw new Error(
      'Google Drive sign-in is not configured yet (set VITE_GOOGLE_CLIENT_ID on frontend or GOOGLE_CLIENT_SECRET on backend).'
    );
  }

  const gOauth2 = (
    window as unknown as { google?: { accounts?: { oauth2?: GoogleOAuth2Namespace } } }
  ).google?.accounts?.oauth2;

  if (!gOauth2?.initTokenClient) {
    throw new Error(
      'Google OAuth script is still loading or blocked by an extension. Refresh the page and try again.'
    );
  }

  await new Promise<void>((resolve, reject) => {
    let settled = false;
    const tokenClient = gOauth2.initTokenClient({
      client_id: clientId,
      scope: DRIVE_READONLY_SCOPES,
      callback: async (tokenResp: GoogleOAuth2TokenResponse) => {
        if (settled) return;
        settled = true;
        if (tokenResp.error || !tokenResp.access_token) {
          reject(
            new Error(
              tokenResp.error_description ||
                tokenResp.error ||
                'Google Drive access was cancelled.'
            )
          );
          return;
        }
        try {
          const saved = await api.completeGoogleDriveGisConnect(
            tokenResp.access_token,
            tokenResp.expires_in
          );
          await onSuccess?.(saved.connection);
          resolve();
        } catch (err) {
          reject(err);
        }
      },
      error_callback: (err: { type?: string; message?: string }) => {
        if (settled) return;
        settled = true;
        if (err.type === 'popup_closed') {
          reject(new Error('Google account selection popup was closed before finishing.'));
          return;
        }
        if (err.type === 'popup_failed_to_open') {
          reject(new Error('Popup was blocked by your browser. Allow popups for Movbee and try again.'));
          return;
        }
        reject(new Error(err.message || 'Unable to open Google account selector.'));
      },
    });

    tokenClient.requestAccessToken({ prompt: 'select_account consent' });
  });

  return { startedRedirect: false };
}
