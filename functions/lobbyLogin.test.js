const test = require('node:test');
const assert = require('node:assert/strict');
const { webcrypto } = require('node:crypto');

const { verifyTicket, jwksFetcher, createLobbyVerifier, TicketError } = require('./lobbyAuth');
const { lobbyLogin, LobbyLoginError } = require('./lobbyLogin');

const { subtle } = webcrypto;
const ISSUER = 'http://lobby.test';
const KID = 'test-key';

const b64url = (input) => Buffer.from(input).toString('base64url');

async function makeKeys() {
  const pair = await subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  const jwk = await subtle.exportKey('jwk', pair.publicKey);
  return { privateKey: pair.privateKey, jwks: [{ ...jwk, kid: KID, alg: 'ES256', use: 'sig' }] };
}

async function sign(privateKey, payload, header = { alg: 'ES256', typ: 'JWT', kid: KID }) {
  const head = b64url(JSON.stringify(header));
  const body = b64url(JSON.stringify(payload));
  const sig = await subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, privateKey, new TextEncoder().encode(`${head}.${body}`));
  return `${head}.${body}.${b64url(Buffer.from(sig))}`;
}

const now = () => Math.floor(Date.now() / 1000);
const basePayload = (overrides = {}) => ({
  iss: ISSUER,
  sub: 'user-123',
  aud: 'taipei-bike',
  name: '王小明',
  email: 'Ming@Example.com',
  iat: now(),
  exp: now() + 300,
  ...overrides,
});

function fakeAdminAuth(existing = [], takenEmails = []) {
  const users = new Map(existing.map((user) => [user.uid, user]));
  const created = [];
  return {
    users,
    created,
    async getUser(uid) {
      if (!users.has(uid)) throw Object.assign(new Error('not found'), { code: 'auth/user-not-found' });
      return users.get(uid);
    },
    async createUser(props) {
      if (props.email && takenEmails.includes(props.email)) {
        throw Object.assign(new Error('taken'), { code: 'auth/email-already-exists' });
      }
      users.set(props.uid, props);
      created.push(props);
      return props;
    },
    async createCustomToken(uid, claims) {
      return `token:${uid}:${JSON.stringify(claims)}`;
    },
  };
}

async function verifierFor(keys) {
  return { verify: (ticket) => verifyTicket(ticket, { issuer: ISSUER, audience: 'taipei-bike', keys: async () => keys.jwks }) };
}

test('有效票證、email 未驗證：建立不含 email 的 lobby-<id> 帳號並回傳自訂 token', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth();
  const result = await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload()) }, { verifier: await verifierFor(keys), auth });
  assert.equal(result.uid, 'lobby-user-123');
  assert.equal(result.token, 'token:lobby-user-123:{"lobby":true}');
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
});

test('票證 email_verified 為 true：寫入 email 並標記已驗證', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth();
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: true })) }, { verifier: await verifierFor(keys), auth });
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明', email: 'ming@example.com', emailVerified: true }]);
});

for (const value of [false, 'true', 1, null]) {
  test(`票證 email_verified 為 ${JSON.stringify(value)}：視為未驗證，不寫入 email`, async () => {
    const keys = await makeKeys();
    const auth = fakeAdminAuth();
    await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: value })) }, { verifier: await verifierFor(keys), auth });
    assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
  });
}

test('冒用他人 email 的大廳帳號：Firebase 帳號不帶該 email', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth();
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ sub: 'mallory', email: 'victim@example.com' })) }, { verifier: await verifierFor(keys), auth });
  assert.deepEqual(auth.created, [{ uid: 'lobby-mallory', displayName: '王小明' }]);
});

test('既有帳號：不重建、不改顯示名稱', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth([{ uid: 'lobby-user-123', displayName: '自訂暱稱' }]);
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload()) }, { verifier: await verifierFor(keys), auth });
  assert.equal(auth.created.length, 0);
  assert.equal(auth.users.get('lobby-user-123').displayName, '自訂暱稱');
});

test('已驗證的 email 已被密碼帳號使用：改建無 email 的大廳帳號', async () => {
  const keys = await makeKeys();
  const auth = fakeAdminAuth([], ['ming@example.com']);
  await lobbyLogin({ ticket: await sign(keys.privateKey, basePayload({ email_verified: true })) }, { verifier: await verifierFor(keys), auth });
  assert.deepEqual(auth.created, [{ uid: 'lobby-user-123', displayName: '王小明' }]);
});

const rejects = async (payloadOrTicket, message, { tamper = false } = {}) => {
  const keys = await makeKeys();
  let ticket = typeof payloadOrTicket === 'string' ? payloadOrTicket : await sign(keys.privateKey, payloadOrTicket);
  if (tamper) {
    const [head, , sig] = ticket.split('.');
    ticket = `${head}.${b64url(JSON.stringify(basePayload({ sub: 'someone-else' })))}.${sig}`;
  }
  const auth = fakeAdminAuth();
  await assert.rejects(lobbyLogin({ ticket }, { verifier: await verifierFor(keys), auth }), (error) => {
    assert.ok(error instanceof LobbyLoginError);
    assert.equal(error.message, message);
    return true;
  });
  assert.equal(auth.created.length, 0);
};

test('票證給別款遊戲：拒絕', () => rejects(basePayload({ aud: 'memory' }), '票證不是給這款遊戲的'));
test('竄改 payload：簽章無效', () => rejects(basePayload(), '票證簽章無效', { tamper: true }));
test('過期票證：拒絕', () => rejects(basePayload({ iat: now() - 900, exp: now() - 600 }), '票證已過期'));
test('簽發者不符：拒絕', () => rejects(basePayload({ iss: 'https://evil.test' }), '票證簽發者不符'));
test('帳號 id 含非法字元：拒絕', () => rejects(basePayload({ sub: '../admin' }), '票證帳號格式不符'));
test('缺帳號：拒絕', () => rejects(basePayload({ sub: '' }), '票證缺少帳號'));
test('不是 JWT：格式錯誤', () => rejects('not-a-ticket', '票證格式錯誤'));
test('缺票證：拒絕', async () => {
  await assert.rejects(lobbyLogin({}, { verifier: { verify: async () => ({}) }, auth: fakeAdminAuth() }), /缺少大廳票證/);
});

test('取不到公鑰：回報連線失敗', async () => {
  const keys = jwksFetcher(ISSUER, async () => {
    throw new Error('ECONNREFUSED');
  });
  await assert.rejects(keys(), (error) => error instanceof TicketError && error.message === '無法取得大廳公鑰（連線失敗）');
});

test('公鑰 HTTP 錯誤與快取', async () => {
  let calls = 0;
  const bad = jwksFetcher(ISSUER, async () => ({ ok: false, status: 503 }));
  await assert.rejects(bad(), /HTTP 503/);
  const good = jwksFetcher(ISSUER, async () => {
    calls += 1;
    return { ok: true, json: async () => ({ keys: [{ kid: KID }] }) };
  });
  await good();
  await good();
  assert.equal(calls, 1);
});

test('createLobbyVerifier 以 origin 當簽發者並去掉結尾斜線', async () => {
  const keys = await makeKeys();
  const verifier = createLobbyVerifier('taipei-bike', `${ISSUER}/`, async (url) => {
    assert.equal(url, `${ISSUER}/.well-known/jwks.json`);
    return { ok: true, json: async () => ({ keys: keys.jwks }) };
  });
  assert.equal(verifier.issuer, ISSUER);
  const account = await verifier.verify(await sign(keys.privateKey, basePayload()));
  assert.deepEqual(account, { id: 'user-123', name: '王小明', email: 'ming@example.com', emailVerified: false });
  const verified = await verifier.verify(await sign(keys.privateKey, basePayload({ email_verified: true })));
  assert.equal(verified.emailVerified, true);
  const noEmail = await verifier.verify(await sign(keys.privateKey, basePayload({ email: '', email_verified: true })));
  assert.deepEqual(noEmail, { id: 'user-123', name: '王小明', email: null, emailVerified: false });
});
