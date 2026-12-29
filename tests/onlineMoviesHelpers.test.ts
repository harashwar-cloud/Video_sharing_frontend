import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  buildTmdbImageUrl,
  formatMovieRuntime,
  formatRatingScore,
  getPlaybackBadgeInfo,
  mergeOnlineMovieSyncSignal,
} from '../src/utils/onlineMoviesHelpers.ts';

test('buildTmdbImageUrl validates TMDB paths and blocks unsafe URLs', () => {
  assert.equal(
    buildTmdbImageUrl('/abc123.jpg', 'w500'),
    'https://image.tmdb.org/t/p/w500/abc123.jpg'
  );
  assert.equal(
    buildTmdbImageUrl('/backdrop.webp', 'w1280', 'https://evil.example.com/'),
    'https://image.tmdb.org/t/p/w1280/backdrop.webp'
  );
  assert.equal(buildTmdbImageUrl(null), null);
  assert.equal(buildTmdbImageUrl('javascript:alert(1)'), null);
  assert.equal(buildTmdbImageUrl('/../../secret.png'), null);
  assert.equal(buildTmdbImageUrl('http://insecure.test/a.jpg'), null);
});

test('formatMovieRuntime and formatRatingScore handle missing or boundary numbers', () => {
  assert.equal(formatMovieRuntime(null), null);
  assert.equal(formatMovieRuntime(0), null);
  assert.equal(formatMovieRuntime(45), '45m');
  assert.equal(formatMovieRuntime(120), '2h');
  assert.equal(formatMovieRuntime(134), '2h 14m');

  assert.equal(formatRatingScore(null), null);
  assert.equal(formatRatingScore(0), null);
  assert.equal(formatRatingScore(8.46), '8.5');
});

test('getPlaybackBadgeInfo distinguishes full synced stream, trailer only, embed-only, and unavailable', () => {
  assert.equal(
    getPlaybackBadgeInfo({
      sourceKind: 'public_domain',
      fullTitlePlayback: true,
      syncSupported: true,
      playbackTransport: 'html5_video',
      playable: true,
    }).tone,
    'success'
  );
  assert.match(
    getPlaybackBadgeInfo({
      sourceKind: 'official_trailer',
      fullTitlePlayback: false,
      syncSupported: true,
      playbackTransport: 'youtube_iframe',
      playable: true,
    }).label,
    /Trailer Only/i
  );
  assert.match(
    getPlaybackBadgeInfo({
      sourceKind: 'full_licensed',
      fullTitlePlayback: true,
      syncSupported: false,
      playbackTransport: 'verified_iframe',
      playable: true,
    }).label,
    /No Play\/Pause SDK/i
  );
  assert.match(
    getPlaybackBadgeInfo({
      sourceKind: 'unavailable',
      fullTitlePlayback: false,
      syncSupported: false,
      playbackTransport: 'none',
      playable: false,
    }).label,
    /Metadata Only/i
  );
});

test('mergeOnlineMovieSyncSignal enforces revision/syncSeq monotonicity, episode switches, and MOVIE_CLEAR', () => {
  const loaded = mergeOnlineMovieSyncSignal(null, {
    action: 'MOVIE_LOAD',
    tmdbId: 1399,
    mediaType: 'tv',
    title: 'Orbital Horizon',
    seasonNumber: 1,
    episodeNumber: 1,
    episodeTitle: 'Departure',
    providerId: 'movbee_authorized_catalog',
    providerLabel: 'Authorized Vault',
    sourceKind: 'public_domain',
    playbackTransport: 'html5_video',
    syncSupported: true,
    supportsControlSdk: true,
    fullTitlePlayback: true,
    mediaUrl: 'https://cdn.example.org/ep1.mp4',
    playing: false,
    currentTime: 0,
    playbackRate: 1,
    revision: 1,
    syncSeq: 1,
    operationId: 'mv_load_1',
    controllerUsername: 'room_admin',
  });
  assert.ok(loaded);
  assert.equal(loaded.episodeNumber, 1);

  const played = mergeOnlineMovieSyncSignal(loaded, {
    action: 'MOVIE_PLAY',
    tmdbId: 1399,
    seasonNumber: 1,
    episodeNumber: 1,
    playing: true,
    currentTime: 24.5,
    revision: 1,
    syncSeq: 3,
    operationId: 'mv_play_3',
    controllerUsername: 'room_admin',
  });
  assert.ok(played);
  assert.equal(played.playing, true);
  assert.equal(played.currentTime, 24.5);

  // Stale lower syncSeq does not overwrite newer state
  const stale = mergeOnlineMovieSyncSignal(played, {
    action: 'MOVIE_PAUSE',
    tmdbId: 1399,
    seasonNumber: 1,
    episodeNumber: 1,
    playing: false,
    currentTime: 4.0,
    revision: 1,
    syncSeq: 2,
    operationId: 'mv_pause_2',
  });
  assert.equal(stale?.playing, true);
  assert.equal(stale?.syncSeq, 3);

  // Duplicate syncSeq + operationId is ignored
  const dup = mergeOnlineMovieSyncSignal(played, {
    action: 'MOVIE_PLAY',
    tmdbId: 1399,
    seasonNumber: 1,
    episodeNumber: 1,
    playing: true,
    currentTime: 99.0,
    revision: 1,
    syncSeq: 3,
    operationId: 'mv_play_3',
  });
  assert.equal(dup?.currentTime, 24.5);

  // Episode switch updates revision & episode title cleanly
  const ep2 = mergeOnlineMovieSyncSignal(played, {
    action: 'MOVIE_LOAD',
    tmdbId: 1399,
    mediaType: 'tv',
    title: 'Orbital Horizon',
    seasonNumber: 1,
    episodeNumber: 2,
    episodeTitle: 'Signal in the Dark',
    playing: false,
    currentTime: 0,
    revision: 2,
    syncSeq: 1,
    operationId: 'mv_load_2',
  });
  assert.equal(ep2?.episodeNumber, 2);
  assert.equal(ep2?.revision, 2);

  // Clear resets state to null
  assert.equal(mergeOnlineMovieSyncSignal(ep2, { action: 'MOVIE_CLEAR' }), null);
});

test('Online Movies frontend files contain zero screen capture, zero leaked secrets, and zero inline styles', () => {
  const baseDir = path.resolve(import.meta.dirname, '..');
  const forbiddenCapture = /(getDisplayMedia|getUserMedia|MediaRecorder|captureStream|desktopCapture|tabCapture)/;
  const forbiddenSecrets = /(TMDB_READ_ACCESS_TOKEN|TMDB_API_KEY|NEXSTREAM_API_KEY|api\.codespecters\.com|eyJhbGciOi|\?apikey=|PASTE_YOUR_NEXSTREAM_API_KEY_HERE)/;
  const checkedPaths = [
    'src/utils/onlineMoviesHelpers.ts',
    'src/utils/youtubeIframeLoader.ts',
    'src/components/room/OnlineMoviesPanel.tsx',
    'src/components/vidsrc/VidSrcPlayer.tsx',
    'src/views/AboutPage.tsx',
    'src/views/Room.tsx',
  ];
  for (const rel of checkedPaths) {
    const src = fs.readFileSync(path.resolve(baseDir, rel), 'utf8');
    assert.equal(forbiddenCapture.test(src), false, `${rel} must not invoke screen capture APIs`);
    assert.equal(forbiddenSecrets.test(src), false, `${rel} must not embed private secrets or NexStream credentialed URLs`);
  }

  const uiSrc = fs.readFileSync(
    path.resolve(baseDir, 'src/components/room/OnlineMoviesPanel.tsx'),
    'utf8'
  );
  assert.equal(/\sstyle=\{\{/.test(uiSrc), false, 'OnlineMoviesPanel.tsx must follow AGENTS.md zero inline style rule');
  assert.match(uiSrc, /Sync Unavailable/);
  assert.match(uiSrc, /Disabled \/ Unavailable/);
  assert.match(uiSrc, /Catalog Service Unavailable/);
  assert.match(uiSrc, /online-movies-skeleton/);
  assert.match(uiSrc, /online-movie-sources-loading/);
  assert.match(uiSrc, /Playback Source Resolution Unavailable/);
  assert.match(uiSrc, /getOnlineTvSeason/);
  // Verify previous iframe/video node is keyed by title/season/episode/provider/revision
  assert.match(
    uiSrc,
    /key=\{`\$\{onlineMovieSync\.mediaType\}-\$\{onlineMovieSync\.tmdbId\}-\$\{onlineMovieSync\.seasonNumber \?\? 0\}-\$\{onlineMovieSync\.episodeNumber \?\? 0\}-\$\{onlineMovieSync\.providerId\}-\$\{onlineMovieSync\.revision\}`\}/
  );

  // Website Online Movies stability & layout guards (without altering Desktop/APK path)
  assert.match(uiSrc, /if\s*\(isDesktop\)/);
  assert.match(uiSrc, /overflow-x-clip min-w-0/);
  assert.match(uiSrc, /overflow-x-auto overflow-y-hidden/);
  assert.match(uiSrc, /Array\.isArray\(homeFeed\?\.sections\?\.trending\)/);
  assert.match(uiSrc, /Array\.isArray\(gridData\.results\)/);
  assert.match(uiSrc, /Number\(gridData\.totalResults \?\? gridData\.results\.length \?\? 0\)\.toLocaleString\(\)/);

  const boundarySrc = fs.readFileSync(
    path.resolve(baseDir, 'src/components/room/RoomWorkspaceErrorBoundary.tsx'),
    'utf8'
  );
  assert.equal(/\sstyle=\{\{/.test(boundarySrc), false, 'RoomWorkspaceErrorBoundary.tsx must follow AGENTS.md zero inline style rule');
  assert.equal(forbiddenCapture.test(boundarySrc), false);
  assert.equal(forbiddenSecrets.test(boundarySrc), false);
  assert.match(boundarySrc, /getDerivedStateFromError/);
  assert.match(boundarySrc, /componentDidCatch/);
  assert.match(boundarySrc, /room-workspace-error-fallback/);
  assert.match(boundarySrc, /ChunkLoadError/);

  const roomSrc = fs.readFileSync(path.resolve(baseDir, 'src/views/Room.tsx'), 'utf8');
  assert.match(roomSrc, /<RoomWorkspaceErrorBoundary/);
  assert.match(roomSrc, /Room Session Ended/);
  assert.match(roomSrc, /await api\.getRoomDetails\(roomCode\)/);
  assert.match(roomSrc, /lg:flex-row lg:overflow-hidden/);
  assert.equal(
    /workspaceMode\s*!==\s*'video'[\s\S]{0,1600}\)\s*:\s*null\s*\}/.test(roomSrc),
    false,
    'Room.tsx must not render silent null when Online Movies / non-video workspace is inactive or ended'
  );

  const vidSrcSrc = fs.readFileSync(
    path.resolve(baseDir, 'src/components/vidsrc/VidSrcPlayer.tsx'),
    'utf8'
  );
  assert.match(vidSrcSrc, /loading="eager"/);

  // Verify Website-to-App room sync jumps apps cleanly to Server 1 active Movie/TV playback
  assert.match(roomSrc, /if \(msg\.action === 'MOVIE_LOAD' \|\| msg\.action === 'MOVIE_PLAY'\)/);
  assert.match(uiSrc, /selectedServer === 'server1' && onlineMovieSync\?\.tmdbId/);
  assert.match(uiSrc, /renderActiveMoviePlayerSection\(true\)/);

  // Verify standalone Online Movies pages use backend TMDB env endpoints without leaking client secrets
  const standaloneFiles = [
    'src/views/vidsrc/VidSrcHomePage.tsx',
    'src/views/vidsrc/VidSrcMovieDetailPage.tsx',
    'src/views/vidsrc/VidSrcTvDetailPage.tsx',
    'src/views/vidsrc/VidSrcSearchPage.tsx',
    'src/views/vidsrc/VidSrcWatchPage.tsx',
    'src/config/constants.ts',
  ];
  for (const rel of standaloneFiles) {
    const src = fs.readFileSync(path.resolve(baseDir, rel), 'utf8');
    assert.equal(forbiddenCapture.test(src), false, `${rel} must not invoke screen capture APIs`);
    assert.equal(forbiddenSecrets.test(src), false, `${rel} must not expose private TMDB/NexStream secrets`);
    assert.equal(/\sstyle=\{\{/.test(src), false, `${rel} must follow AGENTS.md zero inline style rule`);
  }
  const homeSrc = fs.readFileSync(path.resolve(baseDir, 'src/views/vidsrc/VidSrcHomePage.tsx'), 'utf8');
  assert.match(homeSrc, /getOnlineMoviesHome/);
  const constantsSrc = fs.readFileSync(path.resolve(baseDir, 'src/config/constants.ts'), 'utf8');
  assert.match(constantsSrc, /VITE_NETMIRROR_API_BASE/);
});
