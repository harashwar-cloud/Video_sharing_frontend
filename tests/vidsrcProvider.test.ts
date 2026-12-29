import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import { DICTIONARIES, getLocaleDirection, SUPPORTED_LOCALES } from '../src/lib/i18n/index.ts';
import {
  formatDsLangParam,
  normalizeSubtitleLanguages,
  parseSettings,
  sanitizeCustomSubtitleUrl,
} from '../src/lib/settings.ts';
import {
  formatVidSrcSeekAction,
  getTrustedEmbedOrigin,
  isProviderUrlForBase,
  parsePlayerEventMessage,
  postPlayerControlCommand,
  resolveNextEpisodeTarget,
  resolvePreviousEpisodeTarget,
  sanitizeTmdbPosterUrl,
  vidsrcProvider,
} from '../src/lib/providers/vidsrc.ts';
import type { VidSrcSeasonSummary } from '../src/lib/providers/vidsrc.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  vidsrcProvider.clearCache();
  globalThis.fetch = originalFetch;
});

test('buildMovieEmbedUrl and buildTvEmbedUrl build expected paths and query parameters', () => {
  const movieUrl = new URL(
    vidsrcProvider.buildMovieEmbedUrl('671', {
      autoplay: true,
      autonext: true,
      startAt: 95.8,
      subtitleLanguages: ['ar', 'en', 'fr', 'es'],
      customSubtitleUrl: 'https://cdn.example.com/subs/movie.vtt',
      customSubtitleLabel: 'English Clean',
    })
  );

  assert.equal(movieUrl.origin, getTrustedEmbedOrigin());
  assert.equal(movieUrl.pathname, '/embed/movie/671');
  assert.equal(movieUrl.searchParams.get('autoplay'), '1');
  assert.equal(movieUrl.searchParams.get('autonext'), null);
  assert.equal(movieUrl.searchParams.get('startAt'), '95');
  assert.equal(movieUrl.searchParams.get('ds_lang'), 'ar,en,fr');
  assert.equal(movieUrl.searchParams.get('sub_url'), 'https://cdn.example.com/subs/movie.vtt');
  assert.equal(movieUrl.searchParams.get('sub_label'), 'English Clean');

  const tvUrl = new URL(
    vidsrcProvider.buildTvEmbedUrl('tt0944947', 2, 4, {
      autoplay: true,
      autonext: true,
      subtitleLanguages: ['hi'],
    })
  );

  assert.equal(tvUrl.origin, getTrustedEmbedOrigin());
  assert.equal(tvUrl.pathname, '/embed/tv/tt0944947/2/4');
  assert.equal(tvUrl.searchParams.get('autoplay'), '1');
  assert.equal(tvUrl.searchParams.get('autonext'), '1');
  assert.equal(tvUrl.searchParams.get('ds_lang'), 'hi');
  assert.equal(tvUrl.searchParams.get('startAt'), null);
});

test('custom subtitle URL sanitizer rejects javascript and unsafe protocols', () => {
  assert.equal(sanitizeCustomSubtitleUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeCustomSubtitleUrl('/relative/sub.vtt'), '');
  assert.equal(
    sanitizeCustomSubtitleUrl('  https://subs.example.com/track.srt  '),
    'https://subs.example.com/track.srt'
  );

  const unsafeMovieUrl = new URL(
    vidsrcProvider.buildMovieEmbedUrl('671', {
      customSubtitleUrl: 'javascript:alert(1)',
      customSubtitleLabel: 'Bad',
    })
  );
  assert.equal(unsafeMovieUrl.searchParams.get('sub_url'), null);
  assert.equal(unsafeMovieUrl.searchParams.get('sub_label'), null);
});

test('provider URL and TMDB poster helpers validate allowed origins strictly', () => {
  const movieEmbed = vidsrcProvider.buildMovieEmbedUrl('671');
  assert.equal(isProviderUrlForBase(movieEmbed), true);
  assert.equal(isProviderUrlForBase('https://evil.example.com/embed/movie/671'), false);
  assert.equal(isProviderUrlForBase(null), false);

  assert.equal(
    sanitizeTmdbPosterUrl('https://image.tmdb.org/t/p/w500/poster.jpg'),
    'https://image.tmdb.org/t/p/w500/poster.jpg'
  );
  assert.equal(sanitizeTmdbPosterUrl('http://image.tmdb.org/t/p/w500/poster.jpg'), null);
  assert.equal(sanitizeTmdbPosterUrl('https://evil.example.com/poster.jpg'), null);
});

test('getMovieInfo returns null for HTTP 404 and caches results including 404 misses', async () => {
  let fetchCount = 0;
  const seenUrls: string[] = [];

  globalThis.fetch = (async (input: RequestInfo | URL) => {
    fetchCount += 1;
    seenUrls.push(String(input));
    if (String(input).includes('999999999')) {
      return new Response(
        JSON.stringify({ status_code: 404, error: 'not found' }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        status_code: 200,
        type: 'movie',
        imdb_id: 'tt0241527',
        tmdb_id: '671',
        title: 'Harry Potter',
        year: 2001,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const missingFirst = await vidsrcProvider.getMovieInfo('999999999');
  const missingSecond = await vidsrcProvider.getMovieInfo('999999999');
  assert.equal(missingFirst, null);
  assert.equal(missingSecond, null);
  assert.equal(fetchCount, 1);
  assert.equal(seenUrls[0], `${getTrustedEmbedOrigin()}/info/movie/999999999.json`);

  const foundFirst = await vidsrcProvider.getMovieInfo('671');
  const foundSecond = await vidsrcProvider.getMovieInfo('671');
  assert.equal(foundFirst?.title, 'Harry Potter');
  assert.equal(foundSecond?.tmdb_id, '671');
  assert.equal(fetchCount, 2);
});

test('resolveNextEpisodeTarget and resolvePreviousEpisodeTarget step across episodes and seasons', () => {
  const seasons: VidSrcSeasonSummary[] = [
    { season: 1, episodes: 2, first_episode: 1, last_episode: 2, quality: 'HD' },
    { season: 2, episodes: 3, first_episode: 1, last_episode: 3, quality: '4K' },
  ];

  assert.deepEqual(resolveNextEpisodeTarget(seasons, 1, 1), { season: 1, episode: 2 });
  assert.deepEqual(resolveNextEpisodeTarget(seasons, 1, 2), { season: 2, episode: 1 });
  assert.deepEqual(resolveNextEpisodeTarget(seasons, 2, 3), null);

  assert.deepEqual(resolvePreviousEpisodeTarget(seasons, 2, 1), { season: 1, episode: 2 });
  assert.deepEqual(resolvePreviousEpisodeTarget(seasons, 1, 2), { season: 1, episode: 1 });
  assert.deepEqual(resolvePreviousEpisodeTarget(seasons, 1, 1), null);
});

test('parsePlayerEventMessage parses object and JSON string telemetry safely', () => {
  assert.deepEqual(
    parsePlayerEventMessage({
      type: 'PLAYER_EVENT',
      data: { event: 'playing', currentTime: 42.5, duration: 120 },
    }),
    { event: 'playing', currentTime: 42.5, duration: 120 }
  );

  assert.deepEqual(
    parsePlayerEventMessage(
      JSON.stringify({
        type: 'PLAYER_EVENT',
        data: { event: 'completed', currentTime: 120, duration: 120 },
      })
    ),
    { event: 'completed', currentTime: 120, duration: 120 }
  );

  assert.equal(parsePlayerEventMessage({ type: 'OTHER_EVENT', data: { event: 'playing' } }), null);
  assert.equal(parsePlayerEventMessage('{invalid-json'), null);

  assert.deepEqual(
    parsePlayerEventMessage({
      type: 'PLAYER_EVENT',
      data: {
        player_info: { tmdb: '157336', mediaType: 'movie' },
        player_status: 'seeked',
        player_progress: 120.2,
        player_duration: 10144,
      },
    }),
    { event: 'seeked', currentTime: 120.2, duration: 10144 }
  );

  assert.deepEqual(
    parsePlayerEventMessage({
      type: 'PLAYER_EVENT',
      data: {
        player_status: 'paused',
        player_progress: 0,
        player_duration: 10144,
      },
    }),
    { event: 'paused', currentTime: 0, duration: 10144 }
  );

  const posted: Array<{ payload: unknown; targetOrigin: string }> = [];
  const fakeWindow = {
    postMessage: (payload: unknown, targetOrigin: string) => {
      posted.push({ payload, targetOrigin });
    },
  } as unknown as Window;

  assert.equal(formatVidSrcSeekAction(300.6), 'seek301');
  assert.equal(formatVidSrcSeekAction(-5), 'seek0');
  assert.equal(postPlayerControlCommand(fakeWindow, 'pause'), true);
  assert.equal(postPlayerControlCommand(fakeWindow, formatVidSrcSeekAction(120)), true);
  assert.equal(postPlayerControlCommand(fakeWindow, 'rate', 1.5), true);
  assert.deepEqual(posted, [
    { payload: { player: true, action: 'pause' }, targetOrigin: '*' },
    { payload: { player: true, action: 'seek120' }, targetOrigin: '*' },
    { payload: { player: true, action: 'rate', value: 1.5 }, targetOrigin: '*' },
  ]);
});

test('settings persistence helpers normalize locales and RTL direction', () => {
  assert.deepEqual(normalizeSubtitleLanguages(['AR', 'en', 'fr', 'es', 'en']), ['ar', 'en', 'fr']);
  assert.equal(formatDsLangParam(['hi', 'en']), 'hi,en');
  assert.equal(formatDsLangParam([]), null);

  const parsed = parseSettings(
    JSON.stringify({
      uiLanguage: 'ar',
      subtitleLanguages: ['en', 'ar', 'de', 'tr'],
      customSubtitleUrl: ' https://cdn.example.com/sub.vtt ',
      customSubtitleLabel: ' Arabic ',
    })
  );
  assert.equal(parsed.uiLanguage, 'ar');
  assert.deepEqual(parsed.subtitleLanguages, ['en', 'ar', 'de']);
  assert.equal(parsed.customSubtitleUrl, 'https://cdn.example.com/sub.vtt');
  assert.equal(parsed.customSubtitleLabel, 'Arabic');

  assert.equal(getLocaleDirection('ar'), 'rtl');
  assert.equal(getLocaleDirection('en'), 'ltr');
  assert.equal(SUPPORTED_LOCALES.length, 8);
  for (const locale of SUPPORTED_LOCALES) {
    assert.ok(DICTIONARIES[locale.code].home.title.length > 0);
    assert.ok(DICTIONARIES[locale.code].common.notAvailable.length > 0);
  }
});
