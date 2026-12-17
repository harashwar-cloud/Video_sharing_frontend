import React, { useEffect, useMemo, useRef } from 'react';
import { MapContainer, TileLayer, Marker, useMap } from 'react-leaflet';
import L from 'leaflet';
import { Compass, MapPin, MapPinOff, Navigation, ShieldCheck, Users } from 'lucide-react';
import { Button } from '../ui';
import type { RoomMemberItem, RoomParticipantLocation } from '../../utils/authValidation';
import {
  getParticipantDisplayName,
  spreadOverlappingLocations,
  type PositionedMapLocation,
} from '../../utils/roomMapHelpers';

interface LiveRoomMapProps {
  roomCode: string;
  locations: RoomParticipantLocation[];
  members: RoomMemberItem[];
  currentUsername: string;
  selectedUsername: string | null;
  focusUsername: string | null;
  focusNonce: number;
  locationSharingEnabled: boolean;
  isRequestingLocation: boolean;
  onSelectParticipant: (username: string) => void;
  onToggleLocationSharing: (enabled: boolean) => void;
  onOpenMembersSidebar: () => void;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildParticipantMarkerIcon(
  item: PositionedMapLocation,
  isSelected: boolean,
  isSelf: boolean
): L.DivIcon {
  const displayName = (item.fullName || item.username || 'User').trim();
  const shortLabel = displayName.length > 16 ? `${displayName.slice(0, 15)}…` : displayName;
  const initial = displayName.charAt(0).toUpperCase() || '?';
  const safeInitial = escapeHtml(initial);
  const safeLabel = escapeHtml(isSelf ? `${shortLabel} (You)` : shortLabel);

  const ringColor = isSelected ? '#E11D48' : item.isCreator ? '#F43F5E' : '#3B82F6';
  const badgeBg = isSelected ? '#28131E' : '#11141B';
  const onlineDotColor = item.online ? '#10B981' : '#71717A';

  return L.divIcon({
    className: 'movbee-map-marker',
    html: `
      <div style="display:flex;flex-direction:column;align-items:center;transform:translate(-50%,-100%);pointer-events:auto;cursor:pointer;">
        <div style="display:flex;align-items:center;gap:6px;padding:4px 9px 4px 5px;border-radius:9999px;background:${badgeBg};border:2px solid ${ringColor};box-shadow:0 8px 20px rgba(0,0,0,0.45);white-space:nowrap;">
          <span style="position:relative;width:24px;height:24px;border-radius:9999px;display:inline-flex;align-items:center;justify-content:center;background:${ringColor};color:#ffffff;font-weight:700;font-size:11px;font-family:system-ui,sans-serif;flex-shrink:0;">
            ${safeInitial}
            <span style="position:absolute;right:-2px;bottom:-2px;width:8px;height:8px;border-radius:9999px;background:${onlineDotColor};border:1.5px solid #11141B;"></span>
          </span>
          <span style="color:#F8FAFC;font-size:11.5px;font-weight:600;font-family:system-ui,sans-serif;line-height:1.1;">
            ${safeLabel}
          </span>
        </div>
        <div style="width:0;height:0;border-left:6px solid transparent;border-right:6px solid transparent;border-top:7px solid ${ringColor};margin-top:-1px;"></div>
      </div>
    `,
    iconSize: [0, 0],
    iconAnchor: [0, 0],
  });
}

const MapViewportController: React.FC<{
  positioned: PositionedMapLocation[];
  focusUsername: string | null;
  focusNonce: number;
  fitNonce: number;
}> = ({ positioned, focusUsername, focusNonce, fitNonce }) => {
  const map = useMap();
  const prevMarkerKeysRef = useRef<string>('');

  // Auto-fit map when the set of opted-in markers changes or explicit Fit All is requested
  useEffect(() => {
    if (positioned.length === 0) {
      prevMarkerKeysRef.current = '';
      return;
    }

    const keys = positioned
      .map((p) => `${p.username}:${p.displayLat.toFixed(2)},${p.displayLng.toFixed(2)}`)
      .sort()
      .join('|');

    if (fitNonce > 0 || keys !== prevMarkerKeysRef.current) {
      prevMarkerKeysRef.current = keys;
      if (positioned.length === 1) {
        const only = positioned[0];
        map.setView([only.displayLat, only.displayLng], Math.max(map.getZoom(), 9), {
          animate: true,
        });
      } else {
        const bounds = L.latLngBounds(positioned.map((p) => [p.displayLat, p.displayLng] as [number, number]));
        map.fitBounds(bounds, { padding: [56, 56], maxZoom: 12, animate: true });
      }
    }
  }, [positioned, fitNonce, map]);

  // Smoothly focus onto a clicked participant from the Participant List / Slider
  useEffect(() => {
    if (!focusUsername || focusNonce === 0) return;
    const match = positioned.find((p) => p.username === focusUsername);
    if (!match) return;
    map.flyTo([match.displayLat, match.displayLng], Math.max(map.getZoom(), 10), {
      duration: 0.65,
    });
  }, [focusUsername, focusNonce, positioned, map]);

  return null;
};

export const LiveRoomMap: React.FC<LiveRoomMapProps> = ({
  roomCode,
  locations,
  members,
  currentUsername,
  selectedUsername,
  focusUsername,
  focusNonce,
  locationSharingEnabled,
  isRequestingLocation,
  onSelectParticipant,
  onToggleLocationSharing,
  onOpenMembersSidebar,
}) => {
  const [fitNonce, setFitNonce] = React.useState(0);

  const memberByUsername = useMemo(() => {
    const map = new Map<string, RoomMemberItem>();
    for (const m of members) {
      map.set(m.username, m);
    }
    return map;
  }, [members]);

  // Strictly only render participants who are currently active members of this room with sharing enabled
  const scopedLocations = useMemo(() => {
    const activeSet = new Set(members.filter((m) => m.locationSharingEnabled).map((m) => m.username));
    const filtered = locations.filter((loc) => {
      if (!loc || loc.enabled === false) return false;
      if (loc.roomCode && loc.roomCode !== roomCode) return false;
      if (members.length > 0 && !activeSet.has(loc.username)) return false;
      const matchedMember = memberByUsername.get(loc.username);
      if (matchedMember && !matchedMember.locationSharingEnabled) return false;
      return true;
    });
    return spreadOverlappingLocations(filtered, roomCode).map((loc) => {
      const m = memberByUsername.get(loc.username);
      return {
        ...loc,
        fullName: m ? getParticipantDisplayName(m) : loc.fullName || loc.username,
        online: m ? m.online : loc.online,
        isCreator: m ? m.isCreator : loc.isCreator,
      };
    });
  }, [locations, members, memberByUsername, roomCode]);

  const iconCache = useMemo(() => {
    return scopedLocations.map((loc) => ({
      loc,
      icon: buildParticipantMarkerIcon(
        loc,
        selectedUsername === loc.username,
        loc.username === currentUsername
      ),
    }));
  }, [scopedLocations, selectedUsername, currentUsername]);

  return (
    <div className="flex-1 flex flex-col min-h-[420px] h-full bg-[#090B10] relative">
      {/* Map Workspace Top Controls */}
      <div className="px-4 sm:px-6 py-3 bg-[#11141B] border-b border-white/[0.08] flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
            <Compass className="w-4 h-4" aria-hidden="true" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-white">
              Live Room Map <span className="text-[#A1A1AA] font-mono text-xs ml-1">({roomCode})</span>
            </h2>
            <p className="text-xs text-[#A1A1AA] flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
              <span>
                Approximate region only for opted-in members in this room.
              </span>
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {scopedLocations.length > 0 && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setFitNonce((n) => n + 1)}
              className="!min-h-[34px] !px-3 !text-xs"
            >
              <Navigation className="w-3.5 h-3.5" aria-hidden="true" />
              Fit All ({scopedLocations.length})
            </Button>
          )}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={onOpenMembersSidebar}
            className="!min-h-[34px] !px-3 !text-xs"
          >
            <Users className="w-3.5 h-3.5" aria-hidden="true" />
            Participants ({members.length})
          </Button>
          <Button
            type="button"
            variant={locationSharingEnabled ? 'secondary' : 'primary'}
            size="sm"
            disabled={isRequestingLocation}
            onClick={() => onToggleLocationSharing(!locationSharingEnabled)}
            className="!min-h-[34px] !px-3 !text-xs"
          >
            {locationSharingEnabled ? (
              <>
                <MapPinOff className="w-3.5 h-3.5 text-rose-400" aria-hidden="true" />
                Stop Sharing Location
              </>
            ) : (
              <>
                <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                {isRequestingLocation ? 'Requesting Permission...' : 'Share My Location'}
              </>
            )}
          </Button>
        </div>
      </div>

      {/* Map Canvas Container */}
      <div className="flex-1 min-h-[340px] h-full relative dark-map">
        <MapContainer
          center={[20.0, 0.0]}
          zoom={2}
          minZoom={2}
          scrollWheelZoom={true}
          className="w-full h-full min-h-[340px]"
          style={{ height: '100%', minHeight: '340px' }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <MapViewportController
            positioned={scopedLocations}
            focusUsername={focusUsername}
            focusNonce={focusNonce}
            fitNonce={fitNonce}
          />
          {iconCache.map(({ loc, icon }) => (
            <Marker
              key={loc.username}
              position={[loc.displayLat, loc.displayLng]}
              icon={icon}
              eventHandlers={{
                click: () => onSelectParticipant(loc.username),
              }}
            />
          ))}
        </MapContainer>

        {/* Clean Empty State when no participant has opted in */}
        {scopedLocations.length === 0 && (
          <div className="pointer-events-none absolute inset-0 z-[450] flex items-center justify-center p-4 bg-[#090B10]/55 backdrop-blur-[2px]">
            <div className="pointer-events-auto max-w-md w-full rounded-2xl border border-white/[0.1] bg-[#11141B]/95 p-6 text-center shadow-2xl space-y-3">
              <div className="w-12 h-12 rounded-2xl bg-[#181B24] border border-white/[0.1] flex items-center justify-center text-rose-400 mx-auto">
                <MapPinOff className="w-5 h-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-semibold text-white">
                Nobody is sharing their location yet
              </h3>
              <p className="text-xs text-[#A1A1AA] leading-relaxed">
                Location sharing in Movbee is completely voluntary and only shares an approximate region with members inside room <span className="text-white font-mono">{roomCode}</span>.
              </p>
              <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                {!locationSharingEnabled ? (
                  <Button
                    type="button"
                    variant="primary"
                    size="sm"
                    disabled={isRequestingLocation}
                    onClick={() => onToggleLocationSharing(true)}
                  >
                    <MapPin className="w-3.5 h-3.5" aria-hidden="true" />
                    {isRequestingLocation ? 'Requesting Permission...' : 'Share Approximate Location'}
                  </Button>
                ) : (
                  <p className="text-xs text-emerald-300 font-medium">
                    Location sharing enabled — waiting for GPS update...
                  </p>
                )}
              </div>
            </div>
          </div>
        )}

        {/* Quick Select Chips for Opted-In Map Participants */}
        {scopedLocations.length > 0 && (
          <div className="pointer-events-none absolute bottom-3 left-3 right-3 z-[450] flex flex-wrap gap-1.5">
            {scopedLocations.map((loc) => {
              const isSelected = selectedUsername === loc.username;
              return (
                <button
                  key={loc.username}
                  type="button"
                  onClick={() => onSelectParticipant(loc.username)}
                  className={`pointer-events-auto inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-full border text-xs font-medium shadow-md transition-colors ${
                    isSelected
                      ? 'bg-[#E11D48] border-[#FDA4AF]/40 text-white'
                      : 'bg-[#11141B]/90 border-white/[0.14] text-white hover:bg-[#181B24]'
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${loc.online ? 'bg-emerald-400' : 'bg-zinc-500'}`}
                    aria-hidden="true"
                  />
                  <span>{loc.fullName || loc.username}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
