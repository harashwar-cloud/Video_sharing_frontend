import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDrivePlayableUrl,
  computeSyncAdjustment,
  formatDriveUserError,
  parseGoogleDriveLinkInput,
  validateGoogleDriveFolderUrl,
  type DrivePlaybackSession,
} from '../src/utils/googleDriveHelpers.ts';

function makeSession(overrides: Partial<DrivePlaybackSession> = {}): DrivePlaybackSession {
  return {
    sessionId: 'pb_test_01',
    provider: 'google_drive',
    fileId: 'FILE_PUBLIC_MP4_01',
    fileName: 'Movie.mp4',
    mimeType: 'video/mp4',
    fileSize: 1024 * 1024,
    durationSeconds: 120,
    resolution: '1920x1080',
    playbackMethod: 'backend_range_stream',
    connectionMode: 'oauth',
    isPublicAccess: false,
    supportsRange: true,
    adaptiveSupported: false,
    adaptiveManifestType: null,
    qualities: [{ id: 'original', label: 'Original (1920x1080)', adaptive: false }],
    streamUrl: '/api/google-drive/playback/pb_test_01/stream',
    manifestUrl: null,
    directMediaUrl: null,
    previewFallbackUrl: 'https://drive.google.com/file/d/FILE_PUBLIC_MP4_01/preview',
    compatibilityWarning: null,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    ...overrides,
  };
}

describe('googleDriveHelpers & playback URL resolution', () => {
  it('validates Google Drive folder URLs and rejects single-file links or untrusted domains', () => {
    const valid = validateGoogleDriveFolderUrl('https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQr');
    assert.equal(valid.valid, true);
    assert.equal(valid.folderId, '1AbCdEfGhIjKlMnOpQr');

    const withUserPath = validateGoogleDriveFolderUrl(
      'https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOpQr?usp=sharing'
    );
    assert.equal(withUserPath.valid, true);
    assert.equal(withUserPath.folderId, '1AbCdEfGhIjKlMnOpQr');

    const singleFile = validateGoogleDriveFolderUrl('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view');
    assert.equal(singleFile.valid, false);
    assert.match(singleFile.error || '', /folder link/i);

    const untrusted = validateGoogleDriveFolderUrl(
      'https://not-google.example.com/drive/folders/1AbCdEfGhIjKlMnOpQr'
    );
    assert.equal(untrusted.valid, false);

    const empty = validateGoogleDriveFolderUrl('   ');
    assert.equal(empty.valid, false);
  });

  it('parses both single Google Drive video links and folder links safely', () => {
    const fileUrl = parseGoogleDriveLinkInput('https://drive.google.com/file/d/1AbCdEfGhIjKlMnOpQr/view?usp=sharing');
    assert.equal(fileUrl.valid, true);
    assert.equal(fileUrl.kind, 'file');
    assert.equal(fileUrl.id, '1AbCdEfGhIjKlMnOpQr');

    const folderUrl = parseGoogleDriveLinkInput(
      'https://drive.google.com/drive/folders/1FolderId12345678?resourcekey=RK_1'
    );
    assert.equal(folderUrl.valid, true);
    assert.equal(folderUrl.kind, 'folder');
    assert.equal(folderUrl.id, '1FolderId12345678');
    assert.equal(folderUrl.resourceKey, 'RK_1');

    const badUrl = parseGoogleDriveLinkInput('https://evil.example.com/file/d/1AbCdEfGhIjKlMnOpQr/view');
    assert.equal(badUrl.valid, false);
  });

  it('formats Google Drive error messages into clear user-facing recovery guidance', () => {
    assert.match(formatDriveUserError(new Error('429 quota exceeded')), /rate limit|quota/i);
    assert.match(formatDriveUserError(new Error('invalid_grant revoked')), /reconnect/i);
    assert.match(formatDriveUserError(new Error('403 permission denied')), /permission/i);
    assert.match(formatDriveUserError(new Error('Network timeout contacting Drive')), /interrupted/i);
    assert.match(
      formatDriveUserError('access_denied'),
      /Test users/i
    );
    assert.match(
      formatDriveUserError('Connect your Google Drive account or configure GOOGLE_DRIVE_API_KEY for public Google Drive folder lookups.'),
      /Connect Google Drive/i
    );
  });

  it('computes configurable tiered drift correction rules and keyframe seek cooldown cleanly', () => {
    // Default Phase 7 thresholds: <100ms -> none, 100..300ms -> gentle rate, >300ms -> seek
    const withinDeadband = computeSyncAdjustment(50.1, 50.16, true);
    assert.equal(withinDeadband.type, 'none');

    const rateAhead = computeSyncAdjustment(50.24, 50.0, true);
    assert.equal(rateAhead.type, 'rate');
    if (rateAhead.type === 'rate') {
      assert.ok(rateAhead.rateMultiplier < 1.0 && rateAhead.rateMultiplier >= 0.94);
    }

    const rateBehind = computeSyncAdjustment(50.0, 50.22, true);
    assert.equal(rateBehind.type, 'rate');
    if (rateBehind.type === 'rate') {
      assert.ok(rateBehind.rateMultiplier > 1.0 && rateBehind.rateMultiplier <= 1.06);
    }

    const seekOver300ms = computeSyncAdjustment(50.0, 50.65, true);
    assert.equal(seekOver300ms.type, 'seek');
    if (seekOver300ms.type === 'seek') {
      assert.equal(seekOver300ms.targetTime, 50.65);
    }

    // Inside keyframe settling cooldown (<2500ms after previous seek) and <1200ms drift -> smooth rate instead of seek loop
    const now = 1_700_000_000_000;
    const keyframeGrace = computeSyncAdjustment(50.0, 50.55, true, {
      lastCorrectiveSeekAtMs: now - 800,
      nowMs: now,
    });
    assert.equal(keyframeGrace.type, 'rate');

    // Configurable threshold overrides work cleanly
    const relaxed = computeSyncAdjustment(50.0, 50.25, true, {
      noCorrectionMs: 300,
      rateCorrectionMaxMs: 1000,
    });
    assert.equal(relaxed.type, 'none');
  });

  it('builds playable URLs correctly for Range streams, adaptive HLS manifests, direct URLs, and preview fallbacks', () => {
    const rangeSession = makeSession();
    assert.equal(
      buildDrivePlayableUrl(rangeSession, ''),
      '/api/google-drive/playback/pb_test_01/stream'
    );
    assert.equal(
      buildDrivePlayableUrl(rangeSession, 'http://127.0.0.1:8000/api'),
      'http://127.0.0.1:8000/api/google-drive/playback/pb_test_01/stream'
    );

    const hlsSession = makeSession({
      playbackMethod: 'adaptive_hls',
      adaptiveSupported: true,
      adaptiveManifestType: 'hls',
      manifestUrl: '/api/google-drive/playback/pb_test_01/manifest',
    });
    assert.equal(
      buildDrivePlayableUrl(hlsSession, 'https://api.movbee.example'),
      'https://api.movbee.example/api/google-drive/playback/pb_test_01/manifest'
    );

    const directSession = makeSession({
      playbackMethod: 'direct_authorized_media',
      directMediaUrl: 'https://cdn.example.com/video/master.m3u8',
    });
    assert.equal(
      buildDrivePlayableUrl(directSession, 'https://api.movbee.example'),
      'https://cdn.example.com/video/master.m3u8'
    );

    const previewSession = makeSession({
      playbackMethod: 'drive_preview_fallback',
      streamUrl: null,
      manifestUrl: null,
      directMediaUrl: null,
    });
    assert.equal(buildDrivePlayableUrl(previewSession, ''), null);

    // Cross-origin appends opaque streamGrant (?pb=...) when browser origin differs, without altering same-origin
    const origWindow = (globalThis as { window?: unknown }).window;
    try {
      (globalThis as { window?: unknown }).window = {
        location: { origin: 'http://localhost:5173' },
      };
      const crossOriginGranted = makeSession({ streamGrant: '1999999999.hmacsig123' });
      assert.equal(
        buildDrivePlayableUrl(crossOriginGranted, 'http://127.0.0.1:8000/api'),
        'http://127.0.0.1:8000/api/google-drive/playback/pb_test_01/stream?pb=1999999999.hmacsig123'
      );
      assert.equal(
        buildDrivePlayableUrl(crossOriginGranted, ''),
        '/api/google-drive/playback/pb_test_01/stream'
      );
    } finally {
      (globalThis as { window?: unknown }).window = origWindow;
    }
  });
});
