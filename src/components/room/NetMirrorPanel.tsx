import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Clapperboard,
  ExternalLink,
  Info,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Users,
  WifiOff,
} from 'lucide-react';
import { api, type NetMirrorState, type RoomSummary } from '../../services/api';
import { AlertBanner, Button, EmptyState, InputField, StatusBadge } from '../ui';
import { openExternalWebsiteSafely, sanitizeSafeExternalHref } from '../../utils/externalWebsiteHelpers';

export interface NetMirrorPanelProps {
  roomCode: string;
  netmirror: NetMirrorState | null;
  isRoomAdmin: boolean;
  onRoomUpdated: (room: RoomSummary) => void;
}

const DEFAULT_NETMIRROR_URL = 'https://netmirror.gold/';
const SANDBOX_TOKENS =
  'allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-presentation';

export const NetMirrorPanel: React.FC<NetMirrorPanelProps> = ({
  roomCode,
  netmirror,
  isRoomAdmin,
  onRoomUpdated,
}) => {
  const [urlInput, setUrlInput] = useState(netmirror?.url || DEFAULT_NETMIRROR_URL);
  const [isChecking, setIsChecking] = useState(false);
  const [isClearing, setIsClearing] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [iframeLoaded, setIframeLoaded] = useState(false);
  const [reloadNonce, setReloadNonce] = useState(0);

  useEffect(() => {
    if (netmirror?.url) {
      setUrlInput(netmirror.url);
    }
    setIframeLoaded(false);
  }, [netmirror?.url, netmirror?.revision, netmirror?.status, reloadNonce]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isRoomAdmin || isChecking) return;
    setIsChecking(true);
    setActionError(null);
    try {
      const updated = await api.setRoomNetMirror(roomCode, urlInput.trim() || DEFAULT_NETMIRROR_URL);
      onRoomUpdated(updated);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Failed to verify NetMirror availability.';
      setActionError(msg);
    } finally {
      setIsChecking(false);
    }
  };

  const handleRecheck = async () => {
    if (!isRoomAdmin || isChecking) return;
    setIsChecking(true);
    setActionError(null);
    try {
      const updated = await api.recheckRoomNetMirror(roomCode);
      onRoomUpdated(updated);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Failed to re-check NetMirror status.';
      setActionError(msg);
    } finally {
      setIsChecking(false);
    }
  };

  const handleClear = async () => {
    if (!isRoomAdmin || isClearing) return;
    setIsClearing(true);
    setActionError(null);
    try {
      const updated = await api.clearRoomNetMirror(roomCode);
      setUrlInput(DEFAULT_NETMIRROR_URL);
      onRoomUpdated(updated);
    } catch (err: unknown) {
      const msg =
        err instanceof Error && err.message ? err.message : 'Failed to clear NetMirror state.';
      setActionError(msg);
    } finally {
      setIsClearing(false);
    }
  };

  const safeHref = sanitizeSafeExternalHref(netmirror?.url);
  const canEmbed =
    Boolean(netmirror?.url) &&
    netmirror?.status === 'available_embeddable' &&
    Boolean(netmirror?.embeddable) &&
    Boolean(safeHref);

  const statusTone =
    netmirror?.status === 'available_embeddable'
      ? 'success'
      : netmirror?.status === 'blocked_by_headers'
        ? 'warning'
        : netmirror?.status === 'unavailable'
          ? 'danger'
          : 'neutral';

  const statusLabel =
    netmirror?.status === 'available_embeddable'
      ? 'Embed Permitted · Synchronized'
      : netmirror?.status === 'blocked_by_headers'
        ? 'Embedding Restricted by Headers'
        : netmirror?.status === 'unavailable'
          ? 'Domain Unavailable'
          : 'Not Checked';

  return (
    <section
      aria-label="NetMirror Integration Workspace"
      data-testid="netmirror-panel"
      className="flex-1 flex flex-col min-h-[420px] rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden"
    >
      {/* Top Toolbar */}
      <div className="p-3 sm:p-4 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2 min-w-0 max-w-full">
            <Clapperboard className="w-4 h-4 text-[var(--mb-accent-red)] shrink-0" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
              NetMirror ({netmirror?.domain || 'netmirror.gold'})
            </h2>
            <StatusBadge tone={statusTone}>{statusLabel}</StatusBadge>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isRoomAdmin ? (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--mb-text-muted)]">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                Room Admin
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-xs text-[var(--mb-text-muted)]">
                <Users className="w-3.5 h-3.5" aria-hidden="true" />
                Room Viewer
              </span>
            )}
            {canEmbed && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => {
                  setIframeLoaded(false);
                  setReloadNonce((n) => n + 1);
                }}
              >
                Reload
              </Button>
            )}
            {netmirror?.httpsReachable && safeHref && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                icon={<ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />}
                onClick={() => openExternalWebsiteSafely(safeHref)}
              >
                Open Directly
              </Button>
            )}
          </div>
        </div>

        {isRoomAdmin ? (
          <form onSubmit={handleSubmit} className="space-y-2">
            <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-end">
              <div className="flex-1 min-w-0">
                <InputField
                  label="NetMirror Page URL (netmirror.gold only)"
                  placeholder={DEFAULT_NETMIRROR_URL}
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  disabled={isChecking}
                  aria-label="NetMirror URL"
                />
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <Button
                  type="submit"
                  variant="primary"
                  size="md"
                  loading={isChecking}
                  disabled={isChecking}
                >
                  Verify & Sync NetMirror
                </Button>
                {netmirror && (
                  <>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      loading={isChecking}
                      icon={<RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={handleRecheck}
                    >
                      Re-check
                    </Button>
                    <Button
                      type="button"
                      variant="secondary"
                      size="md"
                      loading={isClearing}
                      icon={<Trash2 className="w-3.5 h-3.5" aria-hidden="true" />}
                      onClick={handleClear}
                    >
                      Clear
                    </Button>
                  </>
                )}
              </div>
            </div>
            <p className="text-xs text-[var(--mb-text-muted)]">
              Checks live DNS, HTTPS availability, and iframe security headers before rendering. Unreachable or blocked domains are never bypassed.
            </p>
          </form>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--mb-text-muted)]">
            <span className="inline-flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              {netmirror
                ? `NetMirror URL synchronized by ${netmirror.updatedBy || 'Room Admin'}. Each viewer loads independently when permitted.`
                : 'Only a Room Admin can verify or share a NetMirror URL in this room.'}
            </span>
            {netmirror && <span>Rev #{netmirror.revision}</span>}
          </div>
        )}

        {actionError && (
          <AlertBanner
            tone="error"
            message={actionError}
            onDismiss={() => setActionError(null)}
          />
        )}
      </div>

      {/* Main Content */}
      <div className="relative flex-1 min-h-[340px] sm:min-h-[420px] flex flex-col bg-[var(--mb-bg-surface)]">
        {!netmirror ? (
          <div className="flex-1 flex items-center justify-center p-6">
            <EmptyState
              icon={<Clapperboard className="w-7 h-7" />}
              title="Dedicated NetMirror Adapter Ready"
              description={
                isRoomAdmin
                  ? 'Click Verify & Sync NetMirror above to run a live DNS, HTTPS, and iframe header check on https://netmirror.gold/ and share the result with room members.'
                  : 'Waiting for a Room Admin to run a live NetMirror availability check and share the page.'
              }
            />
          </div>
        ) : netmirror.status === 'unavailable' ? (
          <div
            className="flex-1 flex items-center justify-center p-6"
            data-testid="netmirror-unavailable"
          >
            <div className="max-w-lg w-full rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-500 flex items-center justify-center mx-auto">
                <WifiOff className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">
                  NetMirror Currently Unavailable
                </h3>
                <p className="text-sm text-[var(--mb-text-muted)]">{netmirror.reason}</p>
                <div className="flex flex-wrap items-center justify-center gap-2 pt-2 text-xs">
                  <StatusBadge tone={netmirror.dnsResolved ? 'success' : 'danger'}>
                    DNS: {netmirror.dnsResolved ? 'Resolved' : 'Failed (NXDOMAIN)'}
                  </StatusBadge>
                  <StatusBadge tone={netmirror.httpsReachable ? 'success' : 'danger'}>
                    HTTPS: {netmirror.httpsReachable ? 'Reachable' : 'Unreachable'}
                  </StatusBadge>
                  <StatusBadge tone="danger">
                    Embed: Not Permitted
                  </StatusBadge>
                </div>
                <p className="text-xs text-[var(--mb-text-muted)] pt-1">
                  Target URL synchronized cleanly ({netmirror.url}), but Movbee will not bypass DNS holds, proxy streams, or mount an unverified page.
                </p>
              </div>
              {isRoomAdmin && (
                <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={isChecking}
                    icon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleRecheck}
                  >
                    Re-check Availability
                  </Button>
                </div>
              )}
            </div>
          </div>
        ) : netmirror.status === 'blocked_by_headers' || !canEmbed ? (
          <div
            className="flex-1 flex items-center justify-center p-6"
            data-testid="netmirror-blocked"
          >
            <div className="max-w-lg w-full rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] p-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-500/10 border border-amber-500/20 text-amber-500 flex items-center justify-center mx-auto">
                {netmirror.httpsReachable ? (
                  <ShieldAlert className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <AlertTriangle className="w-6 h-6" aria-hidden="true" />
                )}
              </div>
              <div className="space-y-1.5">
                <h3 className="text-base font-semibold text-[var(--mb-text-primary)]">
                  NetMirror Embedding Not Permitted
                </h3>
                <p className="text-sm text-[var(--mb-text-muted)]">
                  {netmirror.blockReason || netmirror.reason}
                </p>
                <p className="text-xs text-[var(--mb-text-muted)]">
                  Movbee respects upstream X-Frame-Options and Content-Security-Policy rules without circumventing framing headers or capturing screens.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                {netmirror.httpsReachable && safeHref && (
                  <Button
                    type="button"
                    variant="primary"
                    size="md"
                    icon={<ExternalLink className="w-4 h-4" aria-hidden="true" />}
                    onClick={() => openExternalWebsiteSafely(safeHref)}
                  >
                    Open Safely in New Tab
                  </Button>
                )}
                {isRoomAdmin && (
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={isChecking}
                    icon={<RefreshCw className="w-4 h-4" aria-hidden="true" />}
                    onClick={handleRecheck}
                  >
                    Re-check Headers
                  </Button>
                )}
              </div>
            </div>
          </div>
        ) : (
          <>
            {!iframeLoaded && (
              <div
                className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-2.5 bg-[var(--mb-bg-surface)] p-6 text-center"
                data-testid="netmirror-loading"
              >
                <Loader2
                  className="w-7 h-7 animate-spin text-[var(--mb-accent-red)]"
                  aria-hidden="true"
                />
                <p className="text-sm font-medium text-[var(--mb-text-primary)]">
                  Loading {netmirror.domain} directly in your browser...
                </p>
              </div>
            )}

            <iframe
              key={`${safeHref}-${netmirror.revision}-${reloadNonce}`}
              src={safeHref || undefined}
              title={`NetMirror room session: ${netmirror.domain}`}
              data-testid="netmirror-iframe"
              sandbox={SANDBOX_TOKENS}
              allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              className="w-full flex-1 min-h-[340px] sm:min-h-[420px] border-0 bg-white"
              onLoad={() => setIframeLoaded(true)}
            />
          </>
        )}
      </div>
    </section>
  );
};

export default NetMirrorPanel;
