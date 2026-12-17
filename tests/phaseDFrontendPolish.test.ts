import test from 'node:test';
import assert from 'node:assert/strict';

import { isPlaceholderValue, siteInfo } from '../src/config/siteInfo.ts';
import {
  normalizeMediaApiOrigin,
  resolveVideoStreamUrl,
  shouldRequireDrivePreviewFallback,
} from '../src/utils/mediaStreamHelpers.ts';
import { forwardControlInputClasses } from '../src/utils/uiHelpers.ts';

test('siteInfo fields contain no bracketed placeholder strings', () => {
  for (const [key, value] of Object.entries(siteInfo)) {
    assert.equal(
      isPlaceholderValue(String(value)),
      false,
      `siteInfo.${key} must not remain a bracketed placeholder`
    );
    assert.ok(String(value).trim().length > 0, `siteInfo.${key} must be non-empty`);
  }
});

test('forwardControlInputClasses maps PIN typography utilities onto nested Astryx <input>', () => {
  const mapped = forwardControlInputClasses('text-center text-2xl font-mono tabular-nums tracking-[0.35em]');
  assert.match(mapped, /\[&_input\]:!text-center/);
  assert.match(mapped, /\[&_input\]:!text-2xl/);
  assert.match(mapped, /\[&_input\]:!font-mono/);
  assert.match(mapped, /\[&_input\]:!tabular-nums/);
  assert.match(mapped, /\[&_input\]:!tracking-\[0\.35em\]/);
});

test('mediaStreamHelpers strips /api from origin and respects usesPreviewFallback on Drive streams', () => {
  assert.equal(normalizeMediaApiOrigin('https://api.movbee.app/api/'), 'https://api.movbee.app');
  assert.equal(
    resolveVideoStreamUrl({ id: 42, source: 'uploaded' }, 'https://api.movbee.app/api'),
    'https://api.movbee.app/api/videos/42/stream'
  );
  assert.equal(
    resolveVideoStreamUrl({ id: 'abc', source: 'drive', driveFileId: 'drive123' }, 'https://api.movbee.app/api/'),
    'https://api.movbee.app/api/drive/stream/drive123'
  );
  assert.equal(resolveVideoStreamUrl({ id: 'loc', source: 'local' }), null);

  assert.equal(
    shouldRequireDrivePreviewFallback({ mediaUrl: 'https://api.movbee.app/api/drive/hls/1/master.m3u8', usesPreviewFallback: true }),
    true
  );
  assert.equal(
    shouldRequireDrivePreviewFallback({ mediaUrl: 'https://api.movbee.app/api/drive/stream/1', usesPreviewFallback: false }),
    false
  );
});
