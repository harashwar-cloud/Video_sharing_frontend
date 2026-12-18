import React from 'react';
import { ArrowRight, Film, Lock, Trash2, Users } from 'lucide-react';
import { IconButton } from '@astryxdesign/core/IconButton';
import type { RoomSummary } from '../../services/api';
import { Button, UserAvatar } from '../ui';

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
      className={`group flex flex-col justify-between rounded-xl border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-surface)] hover:border-[var(--mb-border-default)] p-4 transition-colors ${className}`}
    >
      <div>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--mb-status-success)]">
              <span className="h-1.5 w-1.5 rounded-full bg-[var(--mb-status-success)]" aria-hidden="true" />
              Active
            </span>
            {room.isPasswordProtected && (
              <span
                className="inline-flex items-center gap-1 rounded-md border border-[var(--mb-status-warning-border)] bg-[var(--mb-status-warning-bg)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--mb-status-warning)]"
                title="Password protected"
              >
                <Lock className="h-3 w-3" strokeWidth={1.75} aria-hidden="true" />
                Locked
              </span>
            )}
          </div>

          <span className="shrink-0 rounded-md border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2 py-0.5 text-xs font-mono font-medium text-[var(--mb-text-secondary)] tabular-nums">
            {room.code}
          </span>
        </div>

        <h3 className="mt-3 text-base font-semibold text-[var(--mb-text-primary)] line-clamp-1">
          {room.name}
        </h3>

        <div className="mt-2.5 flex items-center gap-2 rounded-lg border border-[var(--mb-border-subtle)] bg-[var(--mb-bg-muted)] px-2.5 py-2">
          <Film className="h-3.5 w-3.5 text-[var(--mb-text-muted)] shrink-0" strokeWidth={1.75} aria-hidden="true" />
          <span className="text-xs text-[var(--mb-text-muted)] truncate">
            {currentVideoTitle ? (
              currentVideoPlayable ? (
                <>
                  Now playing:{' '}
                  <strong className="font-medium text-[var(--mb-text-primary)]">
                    {currentVideoTitle}
                  </strong>
                </>
              ) : (
                <>
                  Unsupported file:{' '}
                  <strong className="font-medium text-[var(--mb-text-muted)]">
                    {currentVideoTitle}
                  </strong>
                </>
              )
            ) : (
              'Ready for media or Shared Browser'
            )}
          </span>
        </div>
      </div>

      <div className="mt-4 pt-3 border-t border-[var(--mb-border-subtle)] flex items-center justify-between gap-3">
        <div className="flex items-center gap-2 min-w-0">
          <UserAvatar username={hostName} size="sm" />
          <div className="min-w-0">
            <p className="text-xs font-medium text-[var(--mb-text-primary)] truncate">
              {hostName}
            </p>
            <p className="text-[11px] text-[var(--mb-text-muted)]">Host</p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          {canManage && onEndRoom && (
            <IconButton
              icon={<Trash2 className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />}
              label={`End room ${room.name}`}
              tooltip="End session"
              variant="destructive"
              size="sm"
              onClick={() => onEndRoom(room)}
            />
          )}
          <Button variant="primary" size="sm" onClick={() => onJoin(room)}>
            <Users className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
            Join
            <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          </Button>
        </div>
      </div>
    </article>
  );
};
