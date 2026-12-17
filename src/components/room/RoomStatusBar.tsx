import React from 'react';
import { Users, Wifi } from 'lucide-react';
import type { RoomStatusCounts } from '../../utils/authValidation';

interface RoomStatusBarProps {
  statusCounts: RoomStatusCounts;
  onOpenParticipantsList: () => void;
}

export const RoomStatusBar: React.FC<RoomStatusBarProps> = ({
  statusCounts,
  onOpenParticipantsList,
}) => {
  return (
    <div className="shrink-0 bg-[var(--mb-bg-nav)] border-b border-[var(--mb-border-subtle)] px-4 sm:px-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Live Room Status Counts */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5 text-xs">
          <div
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)]"
            title="Participants currently connected live to this room"
          >
            <span className="h-2 w-2 rounded-full bg-emerald-400 animate-pulse" aria-hidden="true" />
            <Wifi className="w-3.5 h-3.5 text-emerald-500 hidden sm:inline" aria-hidden="true" />
            <span className="text-[var(--mb-text-muted)] font-medium">Active Users</span>
            <span className="text-[var(--mb-text-primary)] font-bold tabular-nums">{statusCounts.activeUsers}</span>
          </div>

          <button
            type="button"
            onClick={onOpenParticipantsList}
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] transition-colors"
            title="Members currently part of this room"
          >
            <Users className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            <span className="text-[var(--mb-text-muted)] font-medium">Present in Room</span>
            <span className="text-[var(--mb-text-primary)] font-bold tabular-nums">{statusCounts.presentInRoom}</span>
          </button>

        </div>
      </div>
    </div>
  );
};
