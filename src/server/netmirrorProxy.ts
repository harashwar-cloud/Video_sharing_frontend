import type { IncomingMessage, ServerResponse } from 'http';
import { URL } from 'url';

const API = 'https://tv.imgcdn.kim/newtv';
const UA = 'Mozilla/5.0 (Windows NT 10.0; rv:128.0) Gecko/20100101 Firefox/128.0 /OS.GatuNewTV v1.0';

let token: string | null = null;
let tokenChallengeData: any = null;

const H = (ott?: string, auth?: boolean) => ({
  'x-requested-with': 'NetmirrorNewTV v1.0',
  'User-Agent': UA,
  ...(ott ? { ott } : {}),
  ...(auth && token ? { usertoken: token } : {}),
});

const b64url = (str: string) => Buffer.from(str).toString('base64url');
const unb64url = (str: string) => Buffer.from(str, 'base64url').toString('utf-8');

export async function ensureToken(force = false): Promise<string | null> {
  if (token && !force) return token;
  try {
    const res = await fetch(`${API}/otp.php`, { headers: H() });
    const data = await res.json();
    tokenChallengeData = data;
    if (data.status === 'ok' && data.usertoken) {
      token = data.usertoken;
      return token;
    }
    return null;
  } catch (err) {
    console.error('[netmirror-proxy] failed to ensure token:', err);
    return null;
  }
}

export async function submitOtp(code: string): Promise<any> {
  const res = await fetch(`${API}/otp.php`, {
    headers: { ...H(), otp: code },
  });
  const data = await res.json();
  if (data.status === 'ok' && data.usertoken) {
    token = data.usertoken;
    tokenChallengeData = null;
  }
  return data;
}

export async function resolveCatalogHit(title: string): Promise<{ ott: string; id: string; title: string } | null> {
  await ensureToken();
  const catalogs = ['nf', 'pv', 'hs'];
  const cleanTitle = title.trim();

  for (const ott of catalogs) {
    try {
      const res = await fetch(`${API}/search.php?s=${encodeURIComponent(cleanTitle)}`, {
        headers: H(ott, true),
      });
      const data = await res.json();
      if (data.status === 'otp') {
        token = null;
        await ensureToken(true);
      }
      const results: any[] = data.searchResult || [];
      const lower = cleanTitle.toLowerCase();
      const hit =
        results.find((x) => x.t && x.t.toLowerCase() === lower) ||
        results.find((x) => x.t && x.t.toLowerCase().includes(lower)) ||
        results[0];

      if (hit && hit.id) {
        return { ott, id: String(hit.id), title: hit.t || cleanTitle };
      }
    } catch {
      // try next catalog
    }
  }
  return null;
}

async function extractAudioLanguages(masterM3u8Url: string): Promise<string[]> {
  const languages: string[] = [];
  try {
    const res = await fetch(masterM3u8Url, {
      headers: { Referer: 'https://net52.cc', 'User-Agent': UA },
    });
    if (res.ok) {
      const text = await res.text();
      for (const line of text.split('\n')) {
        const match = line.match(/#EXT-X-MEDIA:TYPE=AUDIO.*NAME="([^"]+)"/);
        if (match && match[1] && !languages.includes(match[1])) {
          languages.push(match[1]);
        }
      }
    }
  } catch {
    // fallback
  }
  if (languages.length === 0) {
    languages.push('English');
  }
  return languages;
}

function parseJsonBody(req: IncomingMessage): Promise<any> {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
      if (body.length > 1e6) {
        req.destroy();
        reject(new Error('Payload too large'));
      }
    });
    req.on('end', () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch (e) {
        resolve({});
      }
    });
    req.on('error', reject);
  });
}

export async function handleNetMirrorProxyRequest(
  req: IncomingMessage,
  res: ServerResponse
): Promise<boolean> {
  const rawUrl = req.url || '';
  if (!rawUrl.startsWith('/nm')) {
    return false;
  }

  const parsedUrl = new URL(rawUrl, 'http://localhost');
  const pathname = parsedUrl.pathname.replace(/^\/nm/, '') || '/';
  const query = parsedUrl.searchParams;

  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-requested-with, ott, usertoken');

  if (req.method === 'OPTIONS') {
    res.statusCode = 204;
    res.end();
    return true;
  }

  try {
    // 1. GET or POST /nm/otp
    if (pathname === '/otp') {
      if (req.method === 'POST') {
        const body = await parseJsonBody(req);
        const result = await submitOtp(String(body.code || ''));
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify(result));
        return true;
      }
      await ensureToken();
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(tokenChallengeData || { status: 'ok', usertoken: token }));
      return true;
    }

    // 2. GET /nm/search?s=...
    if (pathname === '/search') {
      const q = (query.get('s') || query.get('q') || '').trim();
      if (!q) {
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ searchResult: [] }));
        return true;
      }
      const hit = await resolveCatalogHit(q);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ status: 'ok', hit }));
      return true;
    }

    // 3. GET /nm/player.php?ott=...&id=...
    if (pathname === '/player.php') {
      await ensureToken();
      const ott = query.get('ott') || 'nf';
      const id = query.get('id') || '';
      if (!id) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Missing id parameter' }));
        return true;
      }

      let upstream = await fetch(`${API}/player.php?id=${encodeURIComponent(id)}`, {
        headers: H(ott, true),
      });
      let json = await upstream.json();

      if (json.status === 'otp') {
        token = null;
        await ensureToken(true);
        upstream = await fetch(`${API}/player.php?id=${encodeURIComponent(id)}`, {
          headers: H(ott, true),
        });
        json = await upstream.json();
      }

      if (json.video_link) {
        json.original_video_link = json.video_link;
        json.video_link = '/nm/p?u=' + b64url(json.video_link);
      }
      if (Array.isArray(json.episode)) {
        json.episode = json.episode.map((ep: any) => ({
          ...ep,
          original_video_link: ep.video_link,
          video_link: ep.video_link ? '/nm/p?u=' + b64url(ep.video_link) : ep.video_link,
        }));
      }

      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify(json));
      return true;
    }

    // 4. GET /nm/variants?tmdbId=...&type=movie|tv&season=...&title=...
    if (pathname === '/variants') {
      let title = query.get('title') || '';
      const tmdbId = query.get('tmdbId');
      const type = query.get('type') === 'tv' ? 'tv' : 'movie';

      if (!title && tmdbId) {
        try {
          const vidsrcRes = await fetch(`https://vidsrc.sh/info/${type}/${encodeURIComponent(tmdbId)}`, {
            headers: { 'User-Agent': UA },
          });
          if (vidsrcRes.ok) {
            const info = await vidsrcRes.json();
            title = info.title || info.name || '';
          }
        } catch {
          // ignore
        }
      }

      if (!title) {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            title: '',
            availableLanguages: ['English'],
            defaultSubjectId: 'English',
            error: 'Title or TMDB ID is required.',
          })
        );
        return true;
      }

      const hit = await resolveCatalogHit(title);
      if (!hit) {
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            title,
            availableLanguages: ['English'],
            defaultSubjectId: 'English',
            error: `Title "${title}" not found on NetMirror.`,
          })
        );
        return true;
      }

      const playerRes = await fetch(`${API}/player.php?id=${encodeURIComponent(hit.id)}`, {
        headers: H(hit.ott, true),
      });
      const playerData = await playerRes.json();

      let videoLink = playerData.video_link;
      if (type === 'tv' && Array.isArray(playerData.episode)) {
        const season = query.get('season') || '1';
        const ep =
          playerData.episode.find((e: any) => String(e.s) === String(season)) || playerData.episode[0];
        if (ep) videoLink = ep.video_link;
      }

      const languages = videoLink ? await extractAudioLanguages(videoLink) : ['English'];

      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          title: hit.title || title,
          availableLanguages: languages,
          defaultSubjectId: languages[0] || 'English',
        })
      );
      return true;
    }

    // 5. GET /nm/stream?tmdbId=...&type=movie|tv&season=...&episode=...&title=...&lang=...
    if (pathname === '/stream') {
      let title = query.get('title') || '';
      const tmdbId = query.get('tmdbId');
      const type = query.get('type') === 'tv' ? 'tv' : 'movie';
      const season = query.get('season') || '1';
      const episode = query.get('episode') || '1';

      if (!title && tmdbId) {
        try {
          const vidsrcRes = await fetch(`https://vidsrc.sh/info/${type}/${encodeURIComponent(tmdbId)}`, {
            headers: { 'User-Agent': UA },
          });
          if (vidsrcRes.ok) {
            const info = await vidsrcRes.json();
            title = info.title || info.name || '';
          }
        } catch {
          // ignore
        }
      }

      if (!title) {
        res.statusCode = 400;
        res.setHeader('Content-Type', 'application/json');
        res.end(JSON.stringify({ error: 'Title or TMDB ID required to resolve stream.' }));
        return true;
      }

      const hit = await resolveCatalogHit(title);
      if (!hit) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: `Title "${title}" was not found in NetMirror catalog.`,
            availableLanguages: [],
          })
        );
        return true;
      }

      let playerRes = await fetch(`${API}/player.php?id=${encodeURIComponent(hit.id)}`, {
        headers: H(hit.ott, true),
      });
      let playerData = await playerRes.json();

      if (playerData.status === 'otp') {
        token = null;
        await ensureToken(true);
        playerRes = await fetch(`${API}/player.php?id=${encodeURIComponent(hit.id)}`, {
          headers: H(hit.ott, true),
        });
        playerData = await playerRes.json();
      }

      let rawVideoLink = playerData.video_link;
      if (type === 'tv' && Array.isArray(playerData.episode)) {
        const ep =
          playerData.episode.find(
            (e: any) => String(e.s) === String(season) && String(e.ep) === String(episode)
          ) ||
          playerData.episode.find((e: any) => String(e.s) === String(season)) ||
          playerData.episode[0];
        if (ep) {
          rawVideoLink = ep.video_link;
        }
      }

      if (!rawVideoLink) {
        res.statusCode = 404;
        res.setHeader('Content-Type', 'application/json');
        res.end(
          JSON.stringify({
            error: `No video stream found for "${title}".`,
            availableLanguages: [],
          })
        );
        return true;
      }

      const proxiedUrl = '/nm/p?u=' + b64url(rawVideoLink);
      const languages = await extractAudioLanguages(rawVideoLink);

      res.setHeader('Content-Type', 'application/json');
      res.end(
        JSON.stringify({
          title: hit.title || title,
          url: proxiedUrl,
          availableLanguages: languages,
          selectedLanguage: languages[0] || 'English',
          quality: '1080p',
          proxyUrl: proxiedUrl,
          upstreamProxyUrl: '',
        })
      );
      return true;
    }

    // 6. GET /nm/p?u=...
    if (pathname === '/p') {
      const uParam = query.get('u');
      if (!uParam) {
        res.statusCode = 400;
        res.end('Missing u parameter');
        return true;
      }

      let targetUrl = '';
      try {
        targetUrl = unb64url(uParam);
      } catch {
        res.statusCode = 400;
        res.end('Invalid encoded URL');
        return true;
      }

      const reqHeaders: Record<string, string> = {
        Referer: 'https://net52.cc',
        'User-Agent': UA,
      };
      if (req.headers.range) {
        reqHeaders['Range'] = String(req.headers.range);
      }

      let upstreamRes = await fetch(targetUrl, {
        headers: reqHeaders,
      });

      if (upstreamRes.status === 403) {
        // Token might have expired, try re-authenticating
        token = null;
        await ensureToken(true);
      }

      if (!upstreamRes.ok && upstreamRes.status !== 206) {
        res.statusCode = upstreamRes.status;
        res.end();
        return true;
      }

      res.statusCode = upstreamRes.status;
      const contentType = upstreamRes.headers.get('content-type') || '';
      const isM3u8 =
        /mpegurl/i.test(contentType) ||
        targetUrl.includes('.m3u8') ||
        pathname.endsWith('.m3u8');

      if (isM3u8) {
        const text = await upstreamRes.text();
        res.setHeader('Content-Type', 'application/vnd.apple.mpegurl');
        res.setHeader('Cache-Control', 'no-cache, no-store');

        const rewritten = text
          .split('\n')
          .map((line) => {
            const trimmed = line.trim();
            if (!trimmed) return line;

            if (trimmed.startsWith('#')) {
              const uriMatch = trimmed.match(/URI="([^"]+)"/);
              if (uriMatch && uriMatch[1]) {
                const absoluteChild = new URL(uriMatch[1], targetUrl).href;
                return trimmed.replace(uriMatch[1], '/nm/p?u=' + b64url(absoluteChild));
              }
              return line;
            }

            const absoluteChild = new URL(trimmed, targetUrl).href;
            return '/nm/p?u=' + b64url(absoluteChild);
          })
          .join('\n');

        res.end(rewritten);
        return true;
      }

      // Media segment (.ts, audio, fmp4, key, etc.)
      res.setHeader('Content-Type', contentType || 'video/MP2T');
      if (upstreamRes.headers.get('content-range')) {
        res.setHeader('Content-Range', upstreamRes.headers.get('content-range')!);
      }
      if (upstreamRes.headers.get('accept-ranges')) {
        res.setHeader('Accept-Ranges', upstreamRes.headers.get('accept-ranges')!);
      }
      if (upstreamRes.headers.get('content-length')) {
        res.setHeader('Content-Length', upstreamRes.headers.get('content-length')!);
      }

      const buffer = Buffer.from(await upstreamRes.arrayBuffer());
      res.end(buffer);
      return true;
    }

    res.statusCode = 404;
    res.end('Not found');
    return true;
  } catch (err: any) {
    console.error('[netmirror-proxy] error handling request:', err);
    res.statusCode = 500;
    res.setHeader('Content-Type', 'application/json');
    res.end(JSON.stringify({ error: err?.message || 'Internal proxy error' }));
    return true;
  }
}