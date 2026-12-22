import type {
  RoomMemberItem,
  RoomParticipantLocation,
} from './authValidation.ts';

export interface PositionedMapLocation extends RoomParticipantLocation {
  displayLat: number;
  displayLng: number;
}

/**
 * Filter valid opted-in locations and fan out overlapping coordinates so adjacent markers
 * remain individually clickable without hiding one another on zoomed-in maps.
 */
export function spreadOverlappingLocations(
  locations: RoomParticipantLocation[],
  roomCode?: string
): PositionedMapLocation[] {
  const valid = locations.filter(
    (loc) =>
      loc &&
      loc.enabled !== false &&
      (!roomCode || loc.roomCode === roomCode) &&
      Number.isFinite(loc.latitude) &&
      Number.isFinite(loc.longitude) &&
      Math.abs(loc.latitude) <= 90 &&
      Math.abs(loc.longitude) <= 180
  );

  const buckets = new Map<string, RoomParticipantLocation[]>();
  for (const item of valid) {
    const key = `${item.latitude.toFixed(2)},${item.longitude.toFixed(2)}`;
    const list = buckets.get(key) || [];
    list.push(item);
    buckets.set(key, list);
  }

  const positioned: PositionedMapLocation[] = [];
  for (const bucket of buckets.values()) {
    const sorted = [...bucket].sort((a, b) => a.username.localeCompare(b.username));
    if (sorted.length === 1) {
      const only = sorted[0];
      positioned.push({
        ...only,
        displayLat: only.latitude,
        displayLng: only.longitude,
      });
      continue;
    }

    const radius = 0.012;
    sorted.forEach((entry, index) => {
      const angle = (2 * Math.PI * index) / sorted.length;
      const latOffset = Math.sin(angle) * radius;
      const cosLat = Math.max(0.25, Math.abs(Math.cos((entry.latitude * Math.PI) / 180)));
      const lngOffset = (Math.cos(angle) * radius) / cosLat;
      const displayLat = Math.max(-89.9, Math.min(89.9, Number((entry.latitude + latOffset).toFixed(5))));
      const displayLng = Math.max(-179.9, Math.min(179.9, Number((entry.longitude + lngOffset).toFixed(5))));
      positioned.push({
        ...entry,
        displayLat,
        displayLng,
      });
    });
  }

  return positioned;
}

export function formatLastActivity(isoOrNull?: string | null, nowMs: number = Date.now()): string {
  if (!isoOrNull) return 'Active in room';
  const parsedMs = Date.parse(isoOrNull);
  if (!Number.isFinite(parsedMs)) return 'Active in room';
  const diffSec = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHrs = Math.floor(diffMin / 60);
  if (diffHrs < 24) return `${diffHrs}h ago`;
  return new Date(parsedMs).toLocaleDateString([], { month: 'short', day: 'numeric' });
}

export function canChangeMemberRoomPermission(
  canManageRoomPermissions: boolean,
  currentUsername: string,
  member: RoomMemberItem
): boolean {
  return Boolean(
    canManageRoomPermissions &&
      member &&
      !member.isCreator &&
      member.username !== currentUsername
  );
}

export function canRemoveRoomMember(
  canManageRoomPermissions: boolean,
  currentUsername: string,
  member: RoomMemberItem
): boolean {
  return Boolean(
    canManageRoomPermissions &&
      member &&
      !member.isCreator &&
      member.username !== currentUsername
  );
}

export function getParticipantDisplayName(member: Pick<RoomMemberItem, 'fullName' | 'username'>): string {
  const full = (member.fullName || '').trim();
  return full || member.username;
}

export function formatRoomRoleBadge(member: RoomMemberItem): 'Owner' | 'Room Admin' | 'Room Viewer' {
  if (member.isCreator) return 'Owner';
  if (
    member.isRoomAdmin ||
    member.roomRole === 'ROOM_ADMIN' ||
    member.permissionLevel === 'FULL_ACCESS'
  ) {
    return 'Room Admin';
  }
  return 'Room Viewer';
}
