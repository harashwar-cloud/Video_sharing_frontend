import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

import {
  resolveRoomsIntent,
  sanitizeRedirectPath,
} from '../src/utils/roomAccess.ts';
import {
  isPlayableMediaItem,
  normalizeMediaApiOrigin,
  resolveVideoStreamUrl,
} from '../src/utils/mediaStreamHelpers.ts';
import { isTeamMemberUser } from '../src/utils/authValidation.ts';

describe('UI Redesign & Navigation Regression Guards', () => {
  it('resolves /rooms intent safely from query parameters and role', () => {
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=browser'), false), 'browser');
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=browser'), true), 'browser');
    assert.equal(resolveRoomsIntent(new URLSearchParams('action=create'), false), 'join');
    assert.equal(resolveRoomsIntent(new URLSearchParams('action=create'), true), 'create');
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=join'), true), 'join');
    assert.equal(resolveRoomsIntent(new URLSearchParams(''), true), 'create');
    assert.equal(resolveRoomsIntent(new URLSearchParams(''), false), 'join');
  });

  it('preserves safe app redirect paths including /recent while blocking /admin and unsafe targets', () => {
    assert.equal(sanitizeRedirectPath('/recent'), '/recent');
    assert.equal(sanitizeRedirectPath('/admin'), '/dashboard');
    assert.equal(sanitizeRedirectPath('/import-source'), '/import-source');
    assert.equal(sanitizeRedirectPath('/explore'), '/explore');
    assert.equal(sanitizeRedirectPath('/rooms'), '/rooms');
    assert.equal(sanitizeRedirectPath('/profile'), '/profile');
    assert.equal(sanitizeRedirectPath('/room/MOV123?mode=browser'), '/room/MOV123');

    assert.equal(sanitizeRedirectPath('https://evil.example/room/MOV123'), '/dashboard');
    assert.equal(sanitizeRedirectPath('//evil.example/dashboard'), '/dashboard');
    assert.equal(sanitizeRedirectPath('/\\evil.example'), '/dashboard');
    assert.equal(sanitizeRedirectPath('/dashboard\nSet-Cookie: a=b'), '/dashboard');
  });

  it('enforces team member checks strictly on ROLE_ADMIN with isTeamMember=true', () => {
    assert.equal(isTeamMemberUser({ role: 'ROLE_ADMIN', isTeamMember: true }), true);
    assert.equal(isTeamMemberUser({ role: 'ROLE_ADMIN', isTeamMember: false }), false);
    assert.equal(isTeamMemberUser({ role: 'ROLE_ADMIN', isTeamMember: undefined }), false);
    assert.equal(isTeamMemberUser({ role: 'ROLE_USER', isTeamMember: true }), false);
    assert.equal(isTeamMemberUser(null), false);
  });

  it('filters non-video items cleanly and avoids duplicated /api prefixes in stream URLs', () => {
    assert.equal(normalizeMediaApiOrigin('https://api.movbee.test/api/'), 'https://api.movbee.test');
    assert.equal(normalizeMediaApiOrigin('https://api.movbee.test/'), 'https://api.movbee.test');

    assert.equal(
      isPlayableMediaItem({ id: 1, title: 'Feature Film.mp4', contentType: 'video/mp4' }),
      true
    );
    assert.equal(
      isPlayableMediaItem({ id: 2, title: 'Notes.pdf', fileName: 'Notes.pdf', contentType: 'application/pdf' }),
      false
    );
    assert.equal(
      isPlayableMediaItem({
        id: 3,
        title: 'Manifest',
        source: 'drive',
        driveFileId: 'drv_123',
        mediaCategory: 'document',
      }),
      false
    );

    assert.equal(
      resolveVideoStreamUrl({ id: 'v42', source: 'upload' }, 'https://api.movbee.test/api'),
      'https://api.movbee.test/api/videos/v42/stream'
    );
    assert.equal(
      resolveVideoStreamUrl({ id: 'local1', source: 'local' }, 'https://api.movbee.test/api'),
      null
    );
  });
});
