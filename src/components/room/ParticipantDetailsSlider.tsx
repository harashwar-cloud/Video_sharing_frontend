import React, { useEffect, useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Clock,
  MapPin,
  MapPinOff,
  Navigation,
  ShieldCheck,
  ShieldX,
  UserMinus,
  Volume2,
  VolumeX,
  Wifi,
  X,
} from 'lucide-react';
import { Button, ConfirmDialog, StatusBadge, UserAvatar } from '../ui';
import { IconButton } from '@astryxdesign/core/IconButton';
import type { RoomMemberItem } from '../../utils/authValidation';
import {
  canChangeMemberRoomPermission,
  canRemoveRoomMember,
  formatLastActivity,
  formatRoomRoleBadge,
  getParticipantDisplayName,
} from '../../utils/roomMapHelpers';

interface ParticipantDetailsSliderProps {
  member: RoomMemberItem | null;
  currentUsername: string;
  canManageRoomPermissions: boolean;
  isUpdatingPermission: boolean;
  isRemovingMember: boolean;
  onClose: () => void;
  onLocateOnMap?: (username: string) => void;
  onGrantFullAccess: (member: RoomMemberItem) => void;
  onRevokeFullAccess: (member: RoomMemberItem) => void;
  onToggleChatMute?: (member: RoomMemberItem) => void;
  onConfirmRemoveMember: (member: RoomMemberItem) => Promise<void> | void;
}

export const ParticipantDetailsSlider: React.FC<ParticipantDetailsSliderProps> = ({
  member,
  currentUsername,
  canManageRoomPermissions,
  isUpdatingPermission,
  isRemovingMember,
  onClose,
  onLocateOnMap,
  onGrantFullAccess,
  onRevokeFullAccess,
  onToggleChatMute,
  onConfirmRemoveMember,
}) => {
  const [confirmRemoveOpen, setConfirmRemoveOpen] = useState(false);

  useEffect(() => {
    setConfirmRemoveOpen(false);
  }, [member?.username]);

  useEffect(() => {
    if (!member) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !confirmRemoveOpen && !isRemovingMember) {
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [member, confirmRemoveOpen, isRemovingMember, onClose]);

  const roleBadge = member ? formatRoomRoleBadge(member) : 'Room Viewer';
  const memberIsRoomAdmin = Boolean(
    member &&
      (member.isCreator ||
        member.isRoomAdmin ||
        member.roomRole === 'ROOM_ADMIN' ||
        member.hasFullAccess)
  );
  const showPermissionControls = Boolean(
    member && canChangeMemberRoomPermission(canManageRoomPermissions, currentUsername, member)
  );
  const showChatMuteControl = Boolean(
    onToggleChatMute && showPermissionControls && !memberIsRoomAdmin
  );
  const showRemoveButton = Boolean(
    member && canRemoveRoomMember(canManageRoomPermissions, currentUsername, member)
  );

  const handleConfirmRemoval = async () => {
    if (!member) return;
    await onConfirmRemoveMember(member);
    setConfirmRemoveOpen(false);
  };

  return (
    <>
      <AnimatePresence>
        {member && (
          <div className="fixed inset-0 z-[1200] flex justify-end items-end md:items-stretch">
            {/* Backdrop */}
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => {
                if (!isRemovingMember) onClose();
              }}
              className="absolute inset-0 bg-black/60 backdrop-blur-[2px]"
              aria-hidden="true"
            />

            {/* Responsive Drawer (Right slide-over on desktop, Bottom sheet on mobile) */}
            <motion.aside
              role="dialog"
              aria-modal="true"
              aria-label={`Participant details for ${getParticipantDisplayName(member)}`}
              initial={{ opacity: 0, x: 40, y: 24 }}
              animate={{ opacity: 1, x: 0, y: 0 }}
              exit={{ opacity: 0, x: 40, y: 24 }}
              transition={{ type: 'spring', stiffness: 320, damping: 32 }}
              className="relative z-10 w-full md:max-w-md max-h-[88vh] md:max-h-full bg-[var(--mb-bg-nav)] border-t md:border-t-0 md:border-l border-[var(--mb-border-default)] rounded-t-2xl md:rounded-none shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Header */}
              <div className="px-5 py-4 border-b border-[var(--mb-border-subtle)] flex items-center justify-between gap-3 bg-[var(--mb-bg-sidebar)]">
                <div className="min-w-0">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--mb-text-muted)]">
                    Participant Details
                  </p>
                  <h3 className="text-base font-bold text-[var(--mb-text-primary)] truncate">
                    {getParticipantDisplayName(member)}
                  </h3>
                </div>
                <IconButton
                  icon={<X className="w-4 h-4" aria-hidden="true" />}
                  label="Close participant details"
                  variant="ghost"
                  size="sm"
                  onClick={onClose}
                />
              </div>

              {/* Scrollable Content */}
              <div className="flex-1 overflow-y-auto p-5 space-y-5">
                {/* Identity Block */}
                <div className="flex items-start gap-4 p-4 rounded-2xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)]">
                  <UserAvatar
                    username={getParticipantDisplayName(member)}
                    isHost={memberIsRoomAdmin}
                    size="lg"
                  />
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-base font-bold text-[var(--mb-text-primary)] truncate">
                        {getParticipantDisplayName(member)}
                      </span>
                      {member.username === currentUsername && (
                        <StatusBadge tone="neutral">You</StatusBadge>
                      )}
                    </div>
                    <p className="text-xs text-[var(--mb-text-muted)] font-mono truncate">@{member.username}</p>
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <StatusBadge
                        tone={
                          roleBadge === 'Owner'
                            ? 'brand'
                            : roleBadge === 'Room Admin'
                              ? 'info'
                              : 'neutral'
                        }
                      >
                        {roleBadge}
                      </StatusBadge>
                      {member.chatMuted && <StatusBadge tone="warning">Chat Muted</StatusBadge>}
                    </div>
                  </div>
                </div>

                {/* Live Presence & Privacy Details */}
                <div className="rounded-2xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] divide-y divide-[var(--mb-border-subtle)]">
                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--mb-text-muted)] flex items-center gap-2">
                      <Wifi className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      Connection Status
                    </span>
                    <StatusBadge tone={member.online ? 'success' : 'neutral'} dot>
                      {member.online ? 'Online' : 'Offline'}
                    </StatusBadge>
                  </div>

                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--mb-text-muted)] flex items-center gap-2">
                      {member.locationSharingEnabled ? (
                        <MapPin className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
                      ) : (
                        <MapPinOff className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      )}
                      Location Sharing
                    </span>
                    <StatusBadge tone={member.locationSharingEnabled ? 'success' : 'neutral'}>
                      {member.locationSharingEnabled ? 'Sharing ON' : 'Sharing OFF'}
                    </StatusBadge>
                  </div>

                  <div className="px-4 py-3 space-y-1.5">
                    <div className="flex items-center justify-between gap-3">
                      <span className="text-xs font-medium text-[var(--mb-text-muted)] flex items-center gap-2">
                        <Navigation className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                        Approximate Area
                      </span>
                      {member.locationSharingEnabled && member.approximateLocation ? (
                        <span className="text-xs font-semibold text-[var(--mb-text-primary)] tabular-nums">
                          {member.approximateLocation.approximateRegion ||
                            `${member.approximateLocation.latitude.toFixed(2)}, ${member.approximateLocation.longitude.toFixed(2)}`}
                        </span>
                      ) : (
                        <span className="text-xs text-[var(--mb-text-placeholder)]">Not shared</span>
                      )}
                    </div>
                    {member.locationSharingEnabled && member.approximateLocation && onLocateOnMap && (
                      <div className="pt-1 flex justify-end">
                        <button
                          type="button"
                          onClick={() => onLocateOnMap(member.username)}
                          className="text-xs font-semibold text-[var(--mb-accent-primary)] underline-offset-2 hover:underline"
                        >
                          Focus on Room Map
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="px-4 py-3 flex items-center justify-between gap-3">
                    <span className="text-xs font-medium text-[var(--mb-text-muted)] flex items-center gap-2">
                      <Clock className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
                      Last Room Activity
                    </span>
                    <span className="text-xs text-[var(--mb-text-primary)] font-medium tabular-nums">
                      {formatLastActivity(member.lastActivityAt)}
                    </span>
                  </div>

                  {!member.isCreator && memberIsRoomAdmin && member.grantedBy && (
                    <div className="px-4 py-3 text-xs text-[var(--mb-text-muted)]">
                      Room Admin granted by <span className="text-[var(--mb-text-primary)] font-medium">{member.grantedBy}</span>
                    </div>
                  )}
                </div>

                {/* Room Admin Access Management Actions */}
                {(showPermissionControls || showRemoveButton) && (
                  <div className="rounded-2xl bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] p-4 space-y-3">
                    <div className="space-y-0.5">
                      <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--mb-text-muted)]">
                        Room Role &amp; Moderation
                      </h4>
                      <p className="text-xs text-[var(--mb-text-placeholder)]">
                        Permissions apply only inside this watchroom.
                      </p>
                    </div>

                    <div className="flex flex-col gap-2">
                      {showPermissionControls && !memberIsRoomAdmin && (
                        <Button
                          type="button"
                          variant="primary"
                          size="sm"
                          fullWidth
                          disabled={isUpdatingPermission || isRemovingMember}
                          onClick={() => onGrantFullAccess(member)}
                        >
                          <ShieldCheck className="w-4 h-4" aria-hidden="true" />
                          Make Room Admin
                        </Button>
                      )}

                      {showPermissionControls && memberIsRoomAdmin && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          fullWidth
                          loading={isUpdatingPermission}
                          disabled={isUpdatingPermission || isRemovingMember}
                          onClick={() => onRevokeFullAccess(member)}
                        >
                          <ShieldX className="w-4 h-4" aria-hidden="true" />
                          Revoke Room Admin
                        </Button>
                      )}

                      {showChatMuteControl && onToggleChatMute && (
                        <Button
                          type="button"
                          variant="secondary"
                          size="sm"
                          fullWidth
                          loading={isUpdatingPermission}
                          disabled={isUpdatingPermission || isRemovingMember}
                          onClick={() => onToggleChatMute(member)}
                        >
                          {member.chatMuted ? (
                            <Volume2 className="w-4 h-4" aria-hidden="true" />
                          ) : (
                            <VolumeX className="w-4 h-4" aria-hidden="true" />
                          )}
                          {member.chatMuted ? 'Unmute in Chat' : 'Mute in Chat'}
                        </Button>
                      )}

                      {showRemoveButton && (
                        <Button
                          type="button"
                          variant="danger"
                          size="sm"
                          fullWidth
                          disabled={isUpdatingPermission || isRemovingMember}
                          onClick={() => setConfirmRemoveOpen(true)}
                        >
                          <UserMinus className="w-4 h-4" aria-hidden="true" />
                          Remove from Room
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer */}
              <div className="px-5 py-3.5 border-t border-[var(--mb-border-subtle)] bg-[var(--mb-bg-sidebar)] flex items-center justify-end gap-2">
                <Button type="button" variant="secondary" size="sm" onClick={onClose}>
                  Close
                </Button>
              </div>
            </motion.aside>
          </div>
        )}
      </AnimatePresence>

      {/* Safe Confirmation Dialog for Admin Removing a Participant */}
      <ConfirmDialog
        open={confirmRemoveOpen && Boolean(member)}
        onCancel={() => {
          if (!isRemovingMember) setConfirmRemoveOpen(false);
        }}
        onConfirm={handleConfirmRemoval}
        title="Remove this person from the room?"
        description={`${member ? getParticipantDisplayName(member) : 'This participant'} will be disconnected from the watchroom and their shared location marker will be removed immediately.`}
        confirmLabel="Remove"
        cancelLabel="Cancel"
        destructive
        busy={isRemovingMember}
      />
    </>
  );
};
