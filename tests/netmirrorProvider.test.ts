import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  buildNetMirrorPlaybackCandidates,
  clearNetMirrorVariantsCache,
  fetchNetMirrorVariants,
  mergeNetMirrorLanguages,
  resolveDefaultVariantLanguage,
  resolveNetMirrorStream,
} from '../src/lib/providers/netmirror.ts';
import { sanitizeResolverBaseUrl } from '../src/lib/settings.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  clearNetMirrorVariantsCache();
  globalThis.fetch = originalFetch;
});

test('sanitizeResolverBaseUrl permits https, loopback http, and /nm while blocking unsafe schemes', () => {
  assert.equal(
    sanitizeResolverBaseUrl('https://resolver.example.com///'),
    'https://resolver.example.com'
  );
  assert.equal(sanitizeResolverBaseUrl('http://127.0.0.1:3000/'), 'http://127.0.0.1:3000');
  assert.equal(sanitizeResolverBaseUrl('/nm/'), '/nm');
  assert.equal(sanitizeResolverBaseUrl('http://evil.example.com'), '');
  assert.equal(sanitizeResolverBaseUrl('javascript:alert(1)'), '');
  assert.equal(sanitizeResolverBaseUrl('https://user:pass@resolver.example.com'), '');
});

test('fetchNetMirrorVariants extracts case-sensitive languages and defaultSubjectId language', async () => {
  const seen: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    seen.push(String(input));
    return new Response(
      JSON.stringify({
        defaultSubjectId: 'subj_hi',
        variants: [
          { language: 'English', subjectId: 'subj_en' },
          { language: 'Hindi', subjectId: 'subj_hi' },
          { language: 'Tamil', subjectId: 'subj_ta' },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const first = await fetchNetMirrorVariants('https://resolver.example.com', {
    tmdbId: 1396,
    type: 'tv',
  });
  const second = await fetchNetMirrorVariants('https://resolver.example.com', {
    tmdbId: 1396,
    type: 'tv',
  });

  assert.equal(seen.length, 1);
  assert.equal(seen[0], 'https://resolver.example.com/variants?tmdbId=1396&type=tv');
  assert.equal(resolveDefaultVariantLanguage(first), 'Hindi');
  assert.deepEqual(
    first.variants.map((v) => v.language),
    ['English', 'Hindi', 'Tamil']
  );
  assert.equal(second.variants.length, 3);
});

test('resolveNetMirrorStream never caches signed URLs, preserves case-sensitive lang, and handles 404 fallback', async () => {
  const calls: Array<{ url: string; cache?: RequestCache }> = [];
  let seq = 0;

  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input);
    calls.push({ url, cache: init?.cache });
    if (url.includes('lang=Malayalam')) {
      return new Response(
        JSON.stringify({
          ok: false,
          reason: 'Malayalam not available',
          availableLanguages: ['Tamil', 'Hindi'],
        }),
        { status: 404, headers: { 'Content-Type': 'application/json' } }
      );
    }
    seq += 1;
    return new Response(
      JSON.stringify({
        ok: true,
        language: 'Tamil',
        availableLanguages: ['Tamil', 'Hindi'],
        dubs: [{ language: 'Tamil' }, { language: 'Hindi' }],
        selected: 0,
        streams: [{ url: `https://cdn.example.net/master-${seq}.m3u8?exp=${seq}`, quality: 1080 }],
        proxyUrl: `/proxy/hls-${seq}.m3u8`,
        upstreamProxyUrl: `https://up.example.net/proxy-${seq}.m3u8`,
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const missing = await resolveNetMirrorStream('https://resolver.example.com', {
    tmdbId: 1396,
    type: 'tv',
    season: 1,
    episode: 2,
    lang: 'Malayalam',
    quality: 1080,
  });
  assert.equal(missing.ok, false);
  if (!missing.ok) {
    assert.equal(missing.status, 404);
    assert.deepEqual(missing.availableLanguages, ['Tamil', 'Hindi']);
  }

  const first = await resolveNetMirrorStream('https://resolver.example.com', {
    tmdbId: 1396,
    type: 'tv',
    season: 1,
    episode: 2,
    lang: 'Tamil',
    quality: 1080,
  });
  const second = await resolveNetMirrorStream('https://resolver.example.com', {
    tmdbId: 1396,
    type: 'tv',
    season: 1,
    episode: 2,
    lang: 'Tamil',
    quality: 1080,
  });

  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(calls.length, 3);
  assert.equal(calls[1].cache, 'no-store');
  assert.ok(calls[1].url.includes('lang=Tamil'));
  if (first.ok && second.ok) {
    assert.notEqual(first.candidates[0].url, second.candidates[0].url);
    assert.deepEqual(
      first.candidates.map((c) => c.hop),
      ['selected', 'proxy', 'upstreamProxy']
    );
    assert.equal(first.candidates[1].url, 'https://resolver.example.com/proxy/hls-1.m3u8');
  }
});

test('buildNetMirrorPlaybackCandidates enforces selected -> proxyUrl -> upstreamProxyUrl order', () => {
  const candidates = buildNetMirrorPlaybackCandidates(
    {
      selected: 1,
      streams: [
        { url: 'https://cdn.example.net/low.m3u8' },
        { url: 'https://cdn.example.net/1080.m3u8' },
      ],
      proxyUrl: '/proxy/1080.m3u8',
      upstreamProxyUrl: 'https://edge.example.net/upstream/1080.m3u8',
    },
    'https://resolver.example.com'
  );

  assert.deepEqual(candidates, [
    { hop: 'selected', url: 'https://cdn.example.net/1080.m3u8' },
    { hop: 'proxy', url: 'https://resolver.example.com/proxy/1080.m3u8' },
    { hop: 'upstreamProxy', url: 'https://edge.example.net/upstream/1080.m3u8' },
  ]);

  assert.deepEqual(
    mergeNetMirrorLanguages(
      [{ language: 'Tamil' }, { language: 'Hindi' }],
      ['Hindi', 'English'],
      [{ language: 'Telugu' }]
    ),
    ['Tamil', 'Hindi', 'English', 'Telugu']
  );
});

test('relative /nm base constructs valid request paths without Invalid URL errors', async () => {
  const seenUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    seenUrls.push(url);
    if (url.startsWith('/nm/variants')) {
      return new Response(
        JSON.stringify({
          defaultSubjectId: 'subj_en',
          variants: [{ language: 'English', subjectId: 'subj_en' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } }
      );
    }
    return new Response(
      JSON.stringify({
        ok: true,
        language: 'English',
        availableLanguages: ['English'],
        dubs: [{ language: 'English' }],
        selected: 0,
        streams: [{ url: 'https://cdn.example.net/master.m3u8' }],
        proxyUrl: '/nm/proxy/master.m3u8',
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const variants = await fetchNetMirrorVariants('/nm', { tmdbId: 157336, type: 'movie' });
  assert.equal(variants.variants[0]?.language, 'English');

  const resolved = await resolveNetMirrorStream('/nm', {
    tmdbId: 157336,
    type: 'movie',
    lang: 'English',
    quality: 1080,
  });
  assert.equal(resolved.ok, true);
  assert.deepEqual(seenUrls, [
    '/nm/variants?tmdbId=157336&type=movie',
    '/nm/stream?tmdbId=157336&type=movie&lang=English&quality=1080',
  ]);
  if (resolved.ok) {
    assert.equal(resolved.candidates[0]?.url, 'https://cdn.example.net/master.m3u8');
    assert.ok(resolved.candidates[1]?.url.endsWith('/nm/proxy/master.m3u8'));
  }
});

test('fetchNetMirrorVariants survives first caller abort in React StrictMode', async () => {
  globalThis.fetch = (async () => {
    await new Promise((r) => setTimeout(r, 20));
    return new Response(
      JSON.stringify({
        defaultSubjectId: 'subj_ta',
        variants: [{ language: 'Tamil', subjectId: 'subj_ta' }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const firstController = new AbortController();
  const secondController = new AbortController();

  const firstPromise = fetchNetMirrorVariants('/nm', {
    tmdbId: 71446,
    type: 'tv',
    signal: firstController.signal,
  });
  const secondPromise = fetchNetMirrorVariants('/nm', {
    tmdbId: 71446,
    type: 'tv',
    signal: secondController.signal,
  });

  firstController.abort();

  await assert.rejects(firstPromise, /AbortError|aborted/);
  const secondResult = await secondPromise;
  assert.equal(secondResult.variants[0]?.language, 'Tamil');
});
