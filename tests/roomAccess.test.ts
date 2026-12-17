import test from 'node:test';
import assert from 'node:assert/strict';

import {
  buildShareRoomUrl,
  classifyRoomJoinError,
  clearRoomJustJoined,
  copyShareRoomLink,
  isRoomJustJoined,
  markRoomJustJoined,
  normalizeRoomCode,
  RoomJoinCoordinator,
  sanitizeRedirectPath,
} from '../src/utils/roomAccess.ts';

function setupBrowserGlobals() {
  const storage = new Map<string, string>();
  const localStorageMock = {
    getItem: (k: string) => (storage.has(k) ? storage.get(k)! : null),
    setItem: (k: string, v: string) => {
      storage.set(k, String(v));
    },
    removeItem: (k: string) => {
      storage.delete(k);
    },
    clear: () => storage.clear(),
  };
  const locationMock = {
    origin: 'https://syncstream.example',
    pathname: '/room/AB3D8E',
    href: 'https://syncstream.example/room/AB3D8E',
  };
  Object.defineProperty(globalThis, 'localStorage', { value: localStorageMock, configurable: true });
  Object.defineProperty(globalThis, 'window', {
    value: { location: locationMock },
    configurable: true,
  });
  return { storage, locationMock };
}

test('buildShareRoomUrl and copyShareRoomLink generate safe links and handle clipboard success/failure', async () => {
  const url = buildShareRoomUrl('https://app.syncstream.dev/', 'ab3d8e');
  assert.equal(url, 'https://app.syncstream.dev/room/AB3D8E');
  assert.equal(url.includes('password'), false);
  assert.equal(url.includes('token'), false);
  assert.equal(url.includes('?'), false);

  let copiedValue = '';
  const ok = await copyShareRoomLink(url, {
    writeText: async (txt: string) => {
      copiedValue = txt;
    },
  });
  assert.equal(ok.ok, true);
  assert.equal(copiedValue, 'https://app.syncstream.dev/room/AB3D8E');

  const fail = await copyShareRoomLink(url, {
    writeText: async () => {
      throw new Error('Clipboard blocked');
    },
  });
  assert.equal(fail.ok, false);
  assert.match(fail.message, /address bar/i);
});

test('sanitizeRedirectPath allows safe relative room/app routes and blocks external/unsafe targets', () => {
  assert.equal(sanitizeRedirectPath('/room/AB3D8E'), '/room/AB3D8E');
  assert.equal(sanitizeRedirectPath('/room/room_1?token=leak#secret'), '/room/room_1');
  assert.equal(sanitizeRedirectPath('/dashboard'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/admin?tab=requests'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/import-source?tab=upload'), '/import-source');
  assert.equal(sanitizeRedirectPath('/explore?search=test'), '/explore');
  assert.equal(sanitizeRedirectPath('/rooms'), '/rooms');
  assert.equal(sanitizeRedirectPath('/profile'), '/profile');

  // Unsafe targets rejected
  assert.equal(sanitizeRedirectPath('https://evil.com/room/AB3D8E'), '/dashboard');
  assert.equal(sanitizeRedirectPath('//evil.com/room/AB3D8E'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/\\evil.com'), '/dashboard');
  assert.equal(sanitizeRedirectPath('javascript:alert(1)'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/login'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/register'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/verify-email'), '/dashboard');
  assert.equal(sanitizeRedirectPath('/room/bad path!\n'), '/dashboard');
  assert.equal(sanitizeRedirectPath('', ''), '');
});

test('classifyRoomJoinError distinguishes missing password, wrong password, 404, 410, and 401', () => {
  const reqPw = classifyRoomJoinError({ status: 403, requiresPassword: true, message: 'Room password required' });
  assert.equal(reqPw.kind, 'password_required');

  const wrongPw = classifyRoomJoinError({ status: 403, requiresPassword: true, message: 'Incorrect room password' });
  assert.equal(wrongPw.kind, 'incorrect_password');

  const notFound = classifyRoomJoinError({ status: 404, message: 'Room not found' });
  assert.equal(notFound.kind, 'not_found');

  const ended = classifyRoomJoinError({ status: 410, message: 'Room session has ended' });
  assert.equal(ended.kind, 'ended');

  const unauth = classifyRoomJoinError({ status: 401, message: 'Missing Authorization Header' });
  assert.equal(unauth.kind, 'unauthorized');
});

test('RoomJoinCoordinator enforces strict join-before-socket order and deduplicates concurrent re-renders', async () => {
  const coordinator = new RoomJoinCoordinator();
  assert.equal(coordinator.canConnectSockets('ab3d8e'), false);

  let fetchCalls = 0;
  let resolveJoin!: (val: any) => void;
  const joinFn = (_code: string, _pw?: string) => {
    fetchCalls += 1;
    return new Promise((resolve) => {
      resolveJoin = resolve;
    });
  };

  // Concurrent re-renders share the single in-flight join call
  const p1 = coordinator.join('ab3d8e', undefined, joinFn);
  const p2 = coordinator.join('AB3D8E', undefined, joinFn);
  assert.equal(fetchCalls, 1);
  assert.equal(coordinator.canConnectSockets('AB3D8E'), false);

  resolveJoin({ id: '675f1234567890abcdef1234', code: 'AB3D8E', active: true });
  const [r1, r2] = await Promise.all([p1, p2]);
  assert.equal(r1.code, 'AB3D8E');
  assert.equal(r2.code, 'AB3D8E');
  assert.equal(coordinator.canConnectSockets('AB3D8E'), true);

  // Switching to another room invalidates prior socket permission until new join finishes
  assert.equal(coordinator.canConnectSockets('OTHER9'), false);
  await assert.rejects(
    () =>
      coordinator.join('OTHER9', 'badpw', async () => {
        throw { status: 403, requiresPassword: true, message: 'Incorrect room password' };
      })
  );
  assert.equal(coordinator.canConnectSockets('OTHER9'), false);
});

test('api client contracts: protected/unprotected createRoom, joinRoom password handling, and 401 redirect preservation', async () => {
  const { storage, locationMock } = setupBrowserGlobals();
  const { api, ApiError } = await import('../src/services/api.ts');

  const capturedRequests: Array<{ url: string; method?: string; body?: any }> = [];
  let nextStatus = 200;
  let nextJson: any = {
    id: '675f1234567890abcdef1234',
    name: 'Test Room',
    code: 'AB3D8E',
    isPasswordProtected: true,
    active: true,
  };

  Object.defineProperty(globalThis, 'fetch', {
    value: async (url: string, init: RequestInit = {}) => {
      capturedRequests.push({
        url,
        method: init.method,
        body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
      });
      return new Response(JSON.stringify(nextJson), {
        status: nextStatus,
        headers: { 'content-type': 'application/json' },
      });
    },
    configurable: true,
  });

  storage.set('token', 'jwt-token-123');
  storage.set('username', 'alice');
  storage.set('role', 'ROLE_ADMIN');

  // 1. Unprotected room creation omits password field
  await api.createRoom('Open Room');
  assert.equal(capturedRequests.at(-1)?.url, '/api/rooms');
  assert.deepEqual(capturedRequests.at(-1)?.body, { name: 'Open Room' });

  // 2. Protected room creation sends password cleanly and never writes it to localStorage
  await api.createRoom('Secret Room', 'RoomSecret!1');
  assert.deepEqual(capturedRequests.at(-1)?.body, { name: 'Secret Room', password: 'RoomSecret!1' });
  assert.equal([...storage.values()].some((v) => v.includes('RoomSecret!1')), false);

  // 3. Passwordless join sends no body; passworded join sends { password }
  await api.joinRoom('ab3d8e');
  assert.equal(capturedRequests.at(-1)?.url, '/api/rooms/join/AB3D8E');
  assert.equal(capturedRequests.at(-1)?.body, undefined);

  await api.joinRoom('ab3d8e', 'RoomSecret!1');
  assert.deepEqual(capturedRequests.at(-1)?.body, { password: 'RoomSecret!1' });

  // 4. 403 incorrect password throws ApiError with requiresPassword=true
  nextStatus = 403;
  nextJson = { message: 'Incorrect room password', detail: 'Incorrect room password', requiresPassword: true };
  await assert.rejects(
    () => api.joinRoom('AB3D8E', 'wrongpw'),
    (err: unknown) =>
      err instanceof ApiError && err.status === 403 && err.requiresPassword === true && err.message === 'Incorrect room password'
  );

  // 5. 401 clears auth storage and preserves safe /room/:code redirect URL
  nextStatus = 401;
  nextJson = { detail: 'Unauthorized' };
  locationMock.pathname = '/room/AB3D8E';
  await assert.rejects(() => api.joinRoom('AB3D8E'), (err: unknown) => err instanceof ApiError && err.status === 401);
  assert.equal(storage.get('token'), undefined);
  assert.equal(locationMock.href, '/login?redirect=%2Froom%2FAB3D8E');

  // 6. Creator-only password management (PUT set/reset, DELETE remove) never leaks password to storage
  storage.set('token', 'jwt-token-123');
  nextStatus = 200;
  nextJson = {
    id: '675f1234567890abcdef1234',
    name: 'Test Room',
    code: 'AB3D8E',
    isPasswordProtected: true,
    active: true,
  };
  await api.updateRoomPassword('ab3d8e', 'NewSecret!22');
  assert.equal(capturedRequests.at(-1)?.url, '/api/rooms/AB3D8E/password');
  assert.equal(capturedRequests.at(-1)?.method, 'PUT');
  assert.deepEqual(capturedRequests.at(-1)?.body, { password: 'NewSecret!22' });
  assert.equal([...storage.values()].some((v) => v.includes('NewSecret!22')), false);

  nextJson = {
    id: '675f1234567890abcdef1234',
    name: 'Test Room',
    code: 'AB3D8E',
    isPasswordProtected: false,
    active: true,
  };
  await api.updateRoomPassword('ab3d8e', null);
  assert.equal(capturedRequests.at(-1)?.url, '/api/rooms/AB3D8E/password');
  assert.equal(capturedRequests.at(-1)?.method, 'DELETE');
  assert.equal(capturedRequests.at(-1)?.body, undefined);

  // 7. In-memory just-joined helper works without localStorage/sessionStorage
  markRoomJustJoined('ab3d8e');
  assert.equal(isRoomJustJoined('AB3D8E'), true);
  clearRoomJustJoined('AB3D8E');
  assert.equal(isRoomJustJoined('AB3D8E'), false);

  // 8. Existing playback/video API contract compatibility
  assert.equal(normalizeRoomCode(' ab3d8e '), 'AB3D8E');

  // 9. Google Sign-In / API error handling surfaces meaningful messages instead of generic "Something went wrong"
  Object.defineProperty(globalThis, 'fetch', {
    value: async () => new Response('', { status: 404, statusText: 'Not Found' }),
    configurable: true,
  });
  await assert.rejects(
    () => api.googleAuth('test-google-cred'),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 404 &&
      !err.message.includes('Something went wrong') &&
      err.message.includes('HTTP 404')
  );

  Object.defineProperty(globalThis, 'fetch', {
    value: async () => new Response('<html>502 Bad Gateway</html>', { status: 502, headers: { 'content-type': 'text/html' } }),
    configurable: true,
  });
  await assert.rejects(
    () => api.googleAuth('test-google-cred'),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 502 &&
      !err.message.includes('<html>') &&
      err.message.includes('HTTP 502')
  );

  Object.defineProperty(globalThis, 'fetch', {
    value: async () => {
      throw new TypeError('Failed to fetch');
    },
    configurable: true,
  });
  await assert.rejects(
    () => api.googleAuth('test-google-cred'),
    (err: unknown) =>
      err instanceof ApiError &&
      err.status === 0 &&
      err.message.includes('Unable to reach the Movbee server')
  );
});
