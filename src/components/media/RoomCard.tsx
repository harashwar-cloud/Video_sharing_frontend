import React from 'react';
import { ArrowRight, Film, Lock, ShieldCheck, Trash2, Users } from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import type { RoomSummary } from '../../services/api';
import { Button, StatusBadge, UserAvatar } from '../ui';

interface RoomCardProps {
  room: RoomSummary;
  onJoin: (room: RoomSummary) => void;
  onEndRoom?: (room: RoomSummary) => void;
  canManage?: boolean;
  className?: string;
}

export const RoomCard: React.FC<RoomCardProps> = ({
  room,
  onJoin,
  onEndRoom,
  canManage = false,
  className = '',
}) => {
  const hostName = room.creator?.username || 'Host';
  const currentVideoPlayable =
    room.currentVideo && typeof room.currentVideo === 'object'
      ? room.currentVideo.isPlayableVideo !== false
      : true;
  const currentVideoTitle =
    room.currentVideo && typeof room.currentVideo === 'object'
      ? room.currentVideo.title
      : null;

  return (
    <article
      className={`group flex flex-col justify-between rounded-2xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:bg-[var(--mb-bg-elevated)] hover:border-[var(--mb-border-strong)] p-4 transition-all duration-200 ${className}`}
    >
      <div>
        {/* Top Row: Live Status + Lock Indicator + Code Pill */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 min-w-0">
            <StatusBadge tone="live" dot>
              Active Room
            </StatusBadge>
            {room.isPasswordProtected && (
              <span
                className="inline-flex items-center gap-1 rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[11px] font-medium text-amber-500"
                title="Password protected"
              >
                <Lock className="h-3 w-3" aria-hidden="true" />
                Protected
              </span>
            )}
          </div>

          <span className="shrink-0 rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2 py-0.5 text-xs font-mono font-semibold text-[var(--mb-accent-secondary)]">
            {room.code}
          </span>
        </div>

        {/* Room Title */}
        <h3 className="mt-3 text-base font-bold text-[var(--mb-text-primary)] line-clamp-1">
          {room.name}
        </h3>

        {/* Now Playing Metadata */}
        <div className="mt-2.5 flex items-center gap-2 rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)]/60 px-3 py-2">
          <Film className="h-4 w-4 text-[var(--mb-accent-secondary)] shrink-0" aria-hidden="true" />
          <span className="text-xs text-[var(--mb-text-muted)] truncate">
            {currentVideoTitle ? (
              currentVideoPlayable ? (
                <>
                  Playing: <strong className="font-medium text-[var(--mb-text-primary)]">{currentVideoTitle}</strong>
                </>
              ) : (
                <>
                  Unsupported file: <strong className="font-medium text-[var(--mb-text-muted)]">{currentVideoTitle}</strong>
                </>
              )
            ) : (
              'Ready for video or shared browser'
            )}
          </span>
        </div>
      </div>

      {/* Host Footer + Action */}
      <div className="mt-4 pt-3 border-t border-[var(--mb-border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <UserAvatar username={hostName} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--mb-text-primary)] truncate flex items-center gap-1">
              {hostName}
              <ShieldCheck className="h-3 w-3 text-[var(--mb-accent-secondary)] shrink-0" aria-hidden="true" />
            </p>
            <p className="text-[11px] text-[var(--mb-text-muted)]">Room Host</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canManage && onEndRoom && (
            <IconButton
              icon={<Trash2 className="h-3.5 w-3.5" aria-hidden="true" />}
              label={`End room ${room.name}`}
              tooltip="End session"
              variant="destructive"
              size="sm"
              onClick={() => onEndRoom(room)}
            />
          )}
          <Button variant="primary" size="sm" onClick={() => onJoin(room)}>
            <Users className="h-3.5 w-3.5" aria-hidden="true" />
            Join
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Button>
        </div>
      </div>
    </article>
  );
};
