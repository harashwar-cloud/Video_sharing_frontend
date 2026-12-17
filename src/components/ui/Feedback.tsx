import React from 'react';
import { Avatar, AvatarStatusDot } from '@astryxdesign/core/Avatar';
import { Badge, type BadgeVariant } from '@astryxdesign/core/Badge';
import { Banner, type BannerStatus } from '@astryxdesign/core/Banner';
import { EmptyState as AstryxEmptyState } from '@astryxdesign/core/EmptyState';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { StatusDot, type StatusDotVariant } from '@astryxdesign/core/StatusDot';

export type BannerTone = 'error' | 'success' | 'warning' | 'info';

interface AlertBannerProps {
  tone: BannerTone;
  message?: string;
  title?: string;
  children?: React.ReactNode;
  onDismiss?: () => void;
  action?: React.ReactNode;
}

const TONE_TO_STATUS: Record<BannerTone, BannerStatus> = {
  error: 'error',
  success: 'success',
  warning: 'warning',
  info: 'info',
};

export const AlertBanner: React.FC<AlertBannerProps> = ({
  tone,
  message,
  title,
  children,
  onDismiss,
  action,
}) => {
  const bodyContent = message ?? children;
  const resolvedTitle = title || bodyContent || 'Notification';
  const resolvedDescription = title ? bodyContent : undefined;

  return (
    <Banner
      status={TONE_TO_STATUS[tone]}
      title={resolvedTitle}
      description={resolvedDescription}
      isDismissable={Boolean(onDismiss)}
      onDismiss={onDismiss}
      endContent={action}
      collapsible={false}
      role={tone === 'error' ? 'alert' : 'status'}
      className="rounded-xl"
    />
  );
};

interface EmptyStateProps {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
  isCompact?: boolean;
}

export const EmptyState: React.FC<EmptyStateProps> = ({
  icon,
  title,
  description,
  action,
  isCompact = false,
}) => (
  <AstryxEmptyState
    icon={icon}
    title={title}
    description={description}
    actions={action}
    isCompact={isCompact}
    className="rounded-2xl border border-dashed border-[var(--mb-border-default)] bg-[var(--mb-bg-surface)]/70"
  />
);

export const SkeletonBlock: React.FC<{ className?: string; index?: number }> = ({
  className = '',
  index = 0,
}) => <Skeleton index={index} radius={3} className={`w-full ${className}`} />;

export type BadgeTone = 'neutral' | 'brand' | 'info' | 'success' | 'warning' | 'danger' | 'live';

const BADGE_VARIANT_MAP: Record<BadgeTone, BadgeVariant> = {
  neutral: 'neutral',
  brand: 'red',
  info: 'info',
  success: 'success',
  warning: 'warning',
  danger: 'error',
  live: 'red',
};

const DOT_VARIANT_MAP: Record<BadgeTone, StatusDotVariant> = {
  neutral: 'neutral',
  brand: 'error',
  info: 'accent',
  success: 'success',
  warning: 'warning',
  danger: 'error',
  live: 'error',
};

export const StatusBadge: React.FC<{
  tone?: BadgeTone;
  dot?: boolean;
  children: React.ReactNode;
  className?: string;
}> = ({ tone = 'neutral', dot = false, children, className = '' }) => (
  <Badge
    variant={BADGE_VARIANT_MAP[tone]}
    label={
      <span className="inline-flex items-center gap-1.5 min-w-0 leading-none [&>svg]:inline-block [&>svg]:shrink-0">
        {children}
      </span>
    }
    icon={
      dot ? (
        <StatusDot
          variant={DOT_VARIANT_MAP[tone]}
          label={typeof children === 'string' ? children : 'Status'}
          isPulsing={tone === 'live'}
        />
      ) : undefined
    }
    className={`whitespace-nowrap [&>*]:inline-flex [&>*]:items-center [&>*]:gap-1.5 ${className}`}
  />
);

export const UserAvatar: React.FC<{
  username: string;
  isHost?: boolean;
  size?: 'sm' | 'md' | 'lg';
  src?: string;
  showOnlineDot?: boolean;
}> = ({ username, isHost = false, size = 'sm', src, showOnlineDot = false }) => {
  const pixelSize = size === 'lg' ? 48 : size === 'md' ? 36 : 28;
  return (
    <Avatar
      name={username || 'User'}
      src={src}
      size={pixelSize}
      tooltip={false}
      status={
        showOnlineDot ? (
          <AvatarStatusDot variant="success" label={isHost ? 'Host' : 'Online'} />
        ) : undefined
      }
      className={isHost ? 'ring-2 ring-[var(--mb-accent-primary)]/50' : ''}
    />
  );
};
