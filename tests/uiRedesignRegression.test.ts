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
import {
  getNextPlaylistVideo,
  getVideoSourceMeta,
  shuffleMediaItems,
} from '../src/components/media/mediaFormatters.ts';

describe('UI Redesign & Navigation Regression Guards', () => {
  it('resolves /rooms intent safely from query parameters for all authenticated users', () => {
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=browser'), false), 'browser');
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=browser'), true), 'browser');
    assert.equal(resolveRoomsIntent(new URLSearchParams('action=create'), false), 'create');
    assert.equal(resolveRoomsIntent(new URLSearchParams('action=create'), true), 'create');
    assert.equal(resolveRoomsIntent(new URLSearchParams('tab=join'), true), 'join');
    assert.equal(resolveRoomsIntent(new URLSearchParams(''), true), 'create');
    assert.equal(resolveRoomsIntent(new URLSearchParams(''), false), 'create');
  });

  it('preserves safe app redirect paths including /recent while blocking /admin and unsafe targets', () => {
    assert.equal(sanitizeRedirectPath('/recent'), '/recent');
    assert.equal(sanitizeRedirectPath('/public-library'), '/public-library');
    assert.equal(sanitizeRedirectPath('/public-library/676f1234567890abcdef1234'), '/public-library/676f1234567890abcdef1234');
    assert.equal(sanitizeRedirectPath('/public-library/bad/../../evil'), '/dashboard');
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
      resolveVideoStreamUrl(
        { id: 'pub123', source: 'public_library', downloadUrl: '/api/public-library/items/pub123/stream?pb=sig' },
        'https://api.movbee.test/api'
      ),
      'https://api.movbee.test/api/public-library/items/pub123/stream?pb=sig'
    );
    assert.equal(
      resolveVideoStreamUrl({ id: 'pub456', source: 'public_library' }, 'https://api.movbee.test/api'),
      'https://api.movbee.test/api/public-library/items/pub456/stream'
    );
    assert.equal(getVideoSourceMeta('public_library').label, 'Public Library');
    assert.equal(
      resolveVideoStreamUrl({ id: 'local1', source: 'local' }, 'https://api.movbee.test/api'),
      null
    );
  });

  it('cycles featured playlist items and shuffles without mutating input', () => {
    const list = [{ id: 'v1' }, { id: 'v2' }, { id: 'v3' }];
    const shuffled = shuffleMediaItems(list);
    assert.equal(shuffled.length, 3);
    assert.deepEqual(
      [...shuffled].map((x) => x.id).sort(),
      ['v1', 'v2', 'v3']
    );

    assert.equal(getNextPlaylistVideo(list, 'v1')?.id, 'v2');
    assert.equal(getNextPlaylistVideo(list, 'v3')?.id, 'v1');
    assert.equal(getNextPlaylistVideo(list, 'missing')?.id, 'v1');
    assert.equal(getNextPlaylistVideo([{ id: 'only' }], 'only'), null);
  });
});
