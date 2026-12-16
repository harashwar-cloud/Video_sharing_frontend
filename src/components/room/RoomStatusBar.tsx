import React from 'react';
import { MapPin, MapPinOff, MonitorPlay, Map as MapIcon, Users, Wifi, Loader2 } from 'lucide-react';
import { Badge } from '@astryxdesign/core/Badge';
import { Tab, TabList } from '@astryxdesign/core/TabList';
import type { RoomStatusCounts } from '../../utils/authValidation';

interface RoomStatusBarProps {
  roomViewMode: 'watch' | 'map';
  onChangeRoomViewMode: (mode: 'watch' | 'map') => void;
  statusCounts: RoomStatusCounts;
  locationSharingEnabled: boolean;
  locationPermissionState: 'idle' | 'requesting' | 'active' | 'denied' | 'unsupported';
  locationError?: string | null;
  onToggleLocationSharing: (enabled: boolean) => void;
  onOpenParticipantsList: () => void;
}

export const RoomStatusBar: React.FC<RoomStatusBarProps> = ({
  roomViewMode,
  onChangeRoomViewMode,
  statusCounts,
  locationSharingEnabled,
  locationPermissionState,
  locationError,
  onToggleLocationSharing,
  onOpenParticipantsList,
}) => {
  const isRequesting = locationPermissionState === 'requesting';

  return (
    <div className="shrink-0 bg-[var(--mb-bg-nav)] border-b border-[var(--mb-border-subtle)] px-4 sm:px-6 py-2">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* Primary Watch View / Map View Switcher backed by Astryx TabList */}
        <TabList
          aria-label="Room primary view"
          role="tablist"
          size="md"
          value={roomViewMode}
          onChange={(next) => {
            if (next === 'watch' || next === 'map') {
              onChangeRoomViewMode(next);
            }
          }}
        >
          <Tab
            value="watch"
            label="Watch View"
            icon={<MonitorPlay className="w-3.5 h-3.5" aria-hidden="true" />}
          />
          <Tab
            value="map"
            label="Map View"
            icon={<MapIcon className="w-3.5 h-3.5" aria-hidden="true" />}
            endContent={
              statusCounts.sharingLocation > 0 ? (
                <Badge label={statusCounts.sharingLocation} variant="success" />
              ) : undefined
            }
          />
        </TabList>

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

          <button
            type="button"
            onClick={() => onChangeRoomViewMode('map')}
            className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-[var(--mb-bg-surface)] border border-[var(--mb-border-subtle)] hover:border-[var(--mb-border-strong)] transition-colors"
            title="Room members actively sharing approximate location"
          >
            <MapPin className="w-3.5 h-3.5 text-rose-500" aria-hidden="true" />
            <span className="text-[var(--mb-text-muted)] font-medium">Location Sharing</span>
            <span className="text-[var(--mb-text-primary)] font-bold tabular-nums">{statusCounts.sharingLocation}</span>
          </button>

          {/* Explicit Voluntary Location Sharing Toggle */}
          <button
            type="button"
            disabled={isRequesting}
            onClick={() => onToggleLocationSharing(!locationSharingEnabled)}
            aria-pressed={locationSharingEnabled}
            className={`min-h-[34px] px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors disabled:opacity-60 ${
              locationSharingEnabled
                ? 'bg-[var(--mb-status-success-bg)] border-[var(--mb-status-success-border)] text-[var(--mb-status-success)]'
                : 'bg-[var(--mb-bg-surface)] border-[var(--mb-border-default)] text-[var(--mb-text-secondary)] hover:border-[var(--mb-border-strong)]'
            }`}
          >
            {isRequesting ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" aria-hidden="true" />
            ) : locationSharingEnabled ? (
              <MapPin className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            ) : (
              <MapPinOff className="w-3.5 h-3.5 text-[var(--mb-text-muted)]" aria-hidden="true" />
            )}
            <span>
              {isRequesting
                ? 'Requesting...'
                : locationSharingEnabled
                  ? 'Location Sharing: ON'
                  : 'Share Location'}
            </span>
          </button>
        </div>
      </div>

      {locationError && (
        <p role="status" className="mt-2 text-xs text-amber-500 font-medium">
          {locationError}
        </p>
      )}
    </div>
  );
};
