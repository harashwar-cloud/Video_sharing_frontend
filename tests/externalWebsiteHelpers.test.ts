import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  buildOfficialPlayerCommand,
  computeSyncedExternalTimestamp,
  isTrustedIframeMessageOrigin,
  parseOfficialPlayerPostMessage,
  resolveStrictOrigin,
  sanitizeSafeExternalHref,
} from '../src/utils/externalWebsiteHelpers.ts';

describe('externalWebsiteHelpers security and official SDK helpers', () => {
  it('validates strict HTTPS origins and rejects opaque or spoofed origins', () => {
    assert.equal(
      resolveStrictOrigin('https://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'),
      'https://www.youtube-nocookie.com'
    );
    assert.equal(resolveStrictOrigin('http://www.youtube-nocookie.com/embed/aqz-KE-bpKQ'), null);
    assert.equal(resolveStrictOrigin('null'), null);
    assert.equal(resolveStrictOrigin('javascript:alert(1)'), null);

    const fakeWindow = {} as Window;
    const otherWindow = {} as Window;
    assert.equal(
      isTrustedIframeMessageOrigin(
        { origin: 'https://www.youtube-nocookie.com', source: fakeWindow },
        'https://www.youtube-nocookie.com',
        fakeWindow
      ),
      true
    );

    // Prefix / subdomain spoofing must fail exact origin check
    assert.equal(
      isTrustedIframeMessageOrigin(
        { origin: 'https://www.youtube-nocookie.com.evil.com', source: fakeWindow },
        'https://www.youtube-nocookie.com',
        fakeWindow
      ),
      false
    );

    // Wrong source window must fail
    assert.equal(
      isTrustedIframeMessageOrigin(
        { origin: 'https://www.youtube-nocookie.com', source: otherWindow },
        'https://www.youtube-nocookie.com',
        fakeWindow
      ),
      false
    );

    // Opaque null origin must fail
    assert.equal(
      isTrustedIframeMessageOrigin(
        { origin: 'null', source: fakeWindow },
        'https://www.youtube-nocookie.com',
        fakeWindow
      ),
      false
    );
  });

  it('sanitizes external URLs cleanly and rejects unsafe schemes or credentials', () => {
    assert.equal(
      sanitizeSafeExternalHref('https://en.wikipedia.org/wiki/Cinema'),
      'https://en.wikipedia.org/wiki/Cinema'
    );
    assert.equal(sanitizeSafeExternalHref('http://en.wikipedia.org/wiki/Cinema'), null);
    assert.equal(sanitizeSafeExternalHref('javascript:alert(document.cookie)'), null);
    assert.equal(sanitizeSafeExternalHref('data:text/html,<h1>Hi</h1>'), null);
    assert.equal(sanitizeSafeExternalHref('https://user:secret@en.wikipedia.org/wiki/Cinema'), null);
    assert.equal(sanitizeSafeExternalHref('https://en.wikipedia.org:8443/wiki/Cinema'), null);
    assert.equal(sanitizeSafeExternalHref('https://en.wikipedia.org/wiki/Cinema\nEvil'), null);
  });

  it('parses and formats official YouTube and Vimeo SDK postMessage payloads', () => {
    assert.deepEqual(
      parseOfficialPlayerPostMessage('sdk_youtube', JSON.stringify({ event: 'onReady' })),
      { type: 'ready' }
    );
    assert.deepEqual(
      parseOfficialPlayerPostMessage('sdk_youtube', JSON.stringify({ event: 'onStateChange', info: 1 })),
      { type: 'state', playing: true }
    );
    assert.deepEqual(
      parseOfficialPlayerPostMessage(
        'sdk_youtube',
        JSON.stringify({ event: 'infoDelivery', info: { playerState: 2, currentTime: 27.4 } })
      ),
      { type: 'state', playing: false, currentTime: 27.4 }
    );

    assert.deepEqual(
      parseOfficialPlayerPostMessage('sdk_vimeo', JSON.stringify({ event: 'ready' })),
      { type: 'ready' }
    );
    assert.deepEqual(
      parseOfficialPlayerPostMessage(
        'sdk_vimeo',
        JSON.stringify({ event: 'pause', data: { seconds: 19.2 } })
      ),
      { type: 'state', playing: false, currentTime: 19.2 }
    );

    assert.equal(parseOfficialPlayerPostMessage('sdk_youtube', 'not json'), null);
    assert.equal(
      buildOfficialPlayerCommand('sdk_youtube', 'seek', 64),
      JSON.stringify({ event: 'command', func: 'seekTo', args: [64, true] })
    );
    assert.equal(
      buildOfficialPlayerCommand('sdk_vimeo', 'play'),
      JSON.stringify({ method: 'play' })
    );
    assert.equal(buildOfficialPlayerCommand('embed_only', 'play'), null);
  });

  it('computes elapsed playback timestamp only when actively playing', () => {
    assert.equal(
      computeSyncedExternalTimestamp({ playing: false, currentTime: 30, updatedAtMs: 1000 }, 6000),
      30
    );
    assert.equal(
      computeSyncedExternalTimestamp({ playing: true, currentTime: 30, updatedAtMs: 1000 }, 6000),
      35
    );
  });

  it('does not introduce any screen capture or display media APIs', () => {
    const baseDir = path.resolve(import.meta.dirname, '..');
    const pathsToCheck = [
      'src/utils/externalWebsiteHelpers.ts',
      'src/utils/youtubeIframeLoader.ts',
      'src/utils/onlineMoviesHelpers.ts',
      'src/components/room/YouTubeSyncPanel.tsx',
      'src/components/room/ChromeSyncPanel.tsx',
      'src/components/room/NetMirrorPanel.tsx',
      'src/components/room/OnlineMoviesPanel.tsx',
      'src/views/Room.tsx',
    ];

    for (const relPath of pathsToCheck) {
      const src = fs.readFileSync(path.join(baseDir, relPath), 'utf8');
      assert.doesNotMatch(src, /getDisplayMedia|CaptureController|desktopCapture/);
    }
  });
});
