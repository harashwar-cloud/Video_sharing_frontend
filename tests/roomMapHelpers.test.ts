import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  canChangeMemberRoomPermission,
  canRemoveRoomMember,
  formatLastActivity,
  formatRoomRoleBadge,
  getParticipantDisplayName,
  spreadOverlappingLocations,
} from '../src/utils/roomMapHelpers.ts';
import type { RoomMemberItem, RoomParticipantLocation } from '../src/utils/authValidation.ts';

function makeMember(overrides: Partial<RoomMemberItem> = {}): RoomMemberItem {
  return {
    username: 'viewer1',
    fullName: 'Viewer One',
    roomRole: 'ROOM_VIEWER',
    roomRoleLabel: 'Room Viewer',
    isCreator: false,
    online: true,
    permissionLevel: 'STANDARD',
    permissionLabel: 'Room Viewer',
    hasFullAccess: false,
    canManageParticipants: false,
    ...overrides,
  };
}

function makeLoc(overrides: Partial<RoomParticipantLocation> = {}): RoomParticipantLocation {
  return {
    username: 'viewer1',
    roomCode: 'ROOM11',
    latitude: 12.97,
    longitude: 77.59,
    online: true,
    enabled: true,
    ...overrides,
  };
}

describe('roomMapHelpers', () => {
  it('filters disabled, out-of-range, and cross-room locations and separates overlapping markers', () => {
    const positioned = spreadOverlappingLocations(
      [
        makeLoc({ username: 'alice', latitude: 12.97, longitude: 77.59 }),
        makeLoc({ username: 'bob', latitude: 12.97, longitude: 77.59 }),
        makeLoc({ username: 'charlie', latitude: 51.51, longitude: -0.13 }),
        makeLoc({ username: 'disabled_user', enabled: false, latitude: 10, longitude: 10 }),
        makeLoc({ username: 'other_room', roomCode: 'OTHER9', latitude: 20, longitude: 20 }),
        makeLoc({ username: 'bad_coords', latitude: 200, longitude: 50 }),
      ],
      'ROOM11'
    );

    assert.equal(positioned.length, 3);
    const alice = positioned.find((p) => p.username === 'alice')!;
    const bob = positioned.find((p) => p.username === 'bob')!;
    const charlie = positioned.find((p) => p.username === 'charlie')!;

    assert.notDeepEqual([alice.displayLat, alice.displayLng], [bob.displayLat, bob.displayLng]);
    assert.equal(charlie.displayLat, 51.51);
    assert.equal(charlie.displayLng, -0.13);
  });

  it('enforces room permission and removal guards protecting owner and self while scoping roles per room', () => {
    const owner = makeMember({ username: 'host', isCreator: true, roomRole: 'ROOM_ADMIN', roomRoleLabel: 'Room Admin' });
    const coRoomAdmin = makeMember({ username: 'coadmin', isCreator: false, roomRole: 'ROOM_ADMIN', roomRoleLabel: 'Room Admin', accountRole: 'ROLE_ADMIN' });
    const viewer = makeMember({ username: 'viewer1', roomRole: 'ROOM_VIEWER', roomRoleLabel: 'Room Viewer' });

    assert.equal(canChangeMemberRoomPermission(false, 'viewer2', viewer), false);
    assert.equal(canRemoveRoomMember(false, 'viewer2', viewer), false);

    assert.equal(canChangeMemberRoomPermission(true, 'host', viewer), true);
    assert.equal(canRemoveRoomMember(true, 'host', viewer), true);
    assert.equal(canChangeMemberRoomPermission(true, 'host', owner), false);
    assert.equal(canRemoveRoomMember(true, 'host', owner), false);
    // Delegated Room Admins and users with legacy global ROLE_ADMIN are not immune inside another creator's room
    assert.equal(canChangeMemberRoomPermission(true, 'host', coRoomAdmin), true);
    assert.equal(canRemoveRoomMember(true, 'host', coRoomAdmin), true);
    assert.equal(canRemoveRoomMember(true, 'host', makeMember({ username: 'host', roomRole: 'ROOM_ADMIN' })), false);
  });

  it('formats activity timestamps, display names, and room role badges consistently', () => {
    const now = Date.UTC(2026, 11, 16, 10, 0, 0);
    assert.equal(formatLastActivity(new Date(now - 20_000).toISOString(), now), 'Just now');
    assert.equal(formatLastActivity(new Date(now - 7 * 60_000).toISOString(), now), '7m ago');
    assert.equal(formatLastActivity(new Date(now - 3 * 3600_000).toISOString(), now), '3h ago');
    assert.equal(getParticipantDisplayName(makeMember({ username: 'alice', fullName: '  ' })), 'alice');
    assert.equal(formatRoomRoleBadge(makeMember({ isCreator: true, roomRole: 'ROOM_ADMIN' })), 'Owner');
    assert.equal(formatRoomRoleBadge(makeMember({ roomRole: 'ROOM_ADMIN' })), 'Room Admin');
    assert.equal(formatRoomRoleBadge(makeMember({ roomRole: 'ROOM_VIEWER' })), 'Room Viewer');
  });
});
