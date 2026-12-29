import assert from 'node:assert/strict';
import test, { afterEach } from 'node:test';
import {
  deduplicateMetadataItems,
  netmirrorMetadataProvider,
  normalizeNetMirrorItem,
  sanitizeMetadataImageUrl,
  searchNetMirrorMetadata,
} from '../src/lib/providers/metadata.ts';

const originalFetch = globalThis.fetch;

afterEach(() => {
  globalThis.fetch = originalFetch;
});

test('sanitizeMetadataImageUrl allows HTTPS image URLs and blocks unsafe schemes', () => {
  assert.equal(
    sanitizeMetadataImageUrl('https://m.media-amazon.com/images/M/test.jpg'),
    'https://m.media-amazon.com/images/M/test.jpg'
  );
  assert.equal(sanitizeMetadataImageUrl('http://insecure.example/img.jpg'), null);
  assert.equal(sanitizeMetadataImageUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeMetadataImageUrl(''), null);
  assert.equal(sanitizeMetadataImageUrl(null), null);
});

test('normalizeNetMirrorItem handles verified payloads and null/missing fields cleanly', () => {
  const movie = normalizeNetMirrorItem({
    imdb_id: 'tt0816692',
    title: 'Interstellar',
    release_date: 2014,
    type: 'feature',
    vote_average: 8.495,
    id: 157336,
    media_type: 'movie',
    backdrop_path: 'https://m.media-amazon.com/images/M/example.jpg',
  });
  assert.deepEqual(movie, {
    id: 157336,
    imdbId: 'tt0816692',
    title: 'Interstellar',
    year: 2014,
    mediaType: 'movie',
    rawType: 'feature',
    rating: 8.495,
    imageUrl: 'https://m.media-amazon.com/images/M/example.jpg',
    providerId: 'netmirror',
  });

  const tv = normalizeNetMirrorItem({
    imdb_id: 'tt0903747',
    title: 'Breaking Bad',
    release_date: '2008',
    type: 'TV series',
    vote_average: 8.963,
    id: 1396,
    media_type: 'tv',
    backdrop_path: null,
  });
  assert.equal(tv?.mediaType, 'tv');
  assert.equal(tv?.year, 2008);
  assert.equal(tv?.imageUrl, null);

  // Missing optional fields remain valid if title and one ID exist
  const partial = normalizeNetMirrorItem({
    imdb_id: 'tt9179430',
    title: 'Vikram',
  });
  assert.equal(partial?.id, null);
  assert.equal(partial?.imdbId, 'tt9179430');
  assert.equal(partial?.mediaType, 'movie');
  assert.equal(partial?.rating, null);

  // Missing title or invalid entry is dropped safely
  assert.equal(normalizeNetMirrorItem({ id: 123, title: '' }), null);
  assert.equal(normalizeNetMirrorItem({ title: 'No ID Title' }), null);
});

test('deduplicateMetadataItems merges duplicates across same mediaType and ID', () => {
  const first = normalizeNetMirrorItem({ id: 27205, title: 'Inception', media_type: 'movie' })!;
  const dup = normalizeNetMirrorItem({
    id: 27205,
    imdb_id: 'tt1375666',
    title: 'Inception',
    media_type: 'movie',
  })!;
  const deduped = deduplicateMetadataItems([first, dup]);
  assert.equal(deduped.length, 1);
  assert.equal(deduped[0].id, 27205);
});

test('searchNetMirrorMetadata calls /api/netmirror/search, handles empty query and upstream errors', async () => {
  const empty = await searchNetMirrorMetadata({ query: '   ' });
  assert.equal(empty.count, 0);
  assert.deepEqual(empty.results, []);

  const seenUrls: string[] = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    seenUrls.push(String(input));
    return new Response(
      JSON.stringify({
        provider: 'netmirror',
        query: 'Inception',
        mediaType: 'all',
        count: 1,
        cached: false,
        results: [
          {
            imdb_id: 'tt1375666',
            title: 'Inception',
            release_date: 2010,
            type: 'feature',
            vote_average: 8.373,
            id: 27205,
            media_type: 'movie',
            backdrop_path: 'https://m.media-amazon.com/images/M/inc.jpg',
          },
        ],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } }
    );
  }) as typeof fetch;

  const res = await netmirrorMetadataProvider.search({ query: 'Inception', mediaType: 'movie' });
  assert.equal(netmirrorMetadataProvider.serverNumber, 2);
  assert.equal(res.providerId, 'netmirror');
  assert.equal(res.count, 1);
  assert.equal(res.results[0].id, 27205);
  assert.equal(res.results[0].imdbId, 'tt1375666');
  assert.ok(seenUrls[0].includes('/api/netmirror/search?q=Inception&mediaType=movie&limit=12'));

  globalThis.fetch = (async () => {
    return new Response(JSON.stringify({ detail: 'NetMirror metadata service timed out.' }), {
      status: 504,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;

  await assert.rejects(
    () => netmirrorMetadataProvider.search({ query: 'Vikram' }),
    /timed out/i
  );
});
