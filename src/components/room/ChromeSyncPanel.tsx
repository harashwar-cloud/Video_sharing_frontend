import React from 'react';
import { Globe, ShieldCheck, Users } from 'lucide-react';
import { EmptyState, StatusBadge } from '../ui';

export interface ChromeSyncPanelProps {
  roomCode: string;
  isRoomAdmin: boolean;
}

export const ChromeSyncPanel: React.FC<ChromeSyncPanelProps> = ({
  roomCode,
  isRoomAdmin,
}) => {
  return (
    <section
      aria-label="Chrome Sync Workspace"
      data-testid="chrome-sync-panel"
      className="flex-1 flex flex-col min-h-[420px] rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] overflow-hidden"
    >
      <div className="p-3 sm:p-4 border-b border-[var(--mb-border-subtle)] bg-[var(--mb-bg-elevated)] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Globe className="w-4 h-4 text-[var(--mb-accent-control)] shrink-0" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-[var(--mb-text-primary)] truncate">
            Chrome Browsing Sync
          </h2>
          <StatusBadge tone="success">Extension · Independent Rendering</StatusBadge>
        </div>
        <div className="flex items-center gap-1.5 text-xs text-[var(--mb-text-muted)]">
          {isRoomAdmin ? (
            <>
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
              <span>Room Admin Navigator · Room {roomCode}</span>
            </>
          ) : (
            <>
              <Users className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Room Viewer · Room {roomCode}</span>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 flex items-center justify-center p-6">
        <EmptyState
          icon={<Globe className="w-7 h-7" />}
          title="Chrome Extension Sync Ready"
          description={
            isRoomAdmin
              ? 'Synchronizes URLs, history, scroll position, and non-sensitive actions through Movbee WebSockets and the Chrome extension — never transmitting screenshots, passwords, or form inputs. Full WebSocket wiring arrives in Phase 5.'
              : 'Follows Room Admin Chrome navigation locally on your own browser without screen sharing or remote credential access.'
          }
        />
      </div>
    </section>
  );
};

export default ChromeSyncPanel;
