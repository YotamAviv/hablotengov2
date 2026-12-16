/**
 * T1 in doc/access.md, from start to finish on the emulators: real signatures, servers and Firestore,
 * to catch what the fakes in access.test.js hide. Uses new keys each time.
 *
 * Requires the Hablo (5003) and ONE-OF-US.NET (5002) emulators.
 */

const { test } = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const { keyToken, statementCleartext } = require('../verify_util');
const { order } = require('../jsonish_util');

const HABLO = 'http://127.0.0.1:5003/hablotengo/us-central1';
const ONEOFUS = 'http://127.0.0.1:5002/one-of-us-net/us-central1';

const heads = {}; // stream → token of its latest statement
let lastTime = 0;

function makeKey(name) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const { crv, kty, x } = publicKey.export({ format: 'jwk' });
  const pub = { crv, kty, x };
  return { name, pub, token: keyToken(pub), privateKey };
}

const sign = (key, text) => crypto.sign(null, Buffer.from(text), key.privateKey).toString('hex');

async function post(url, body) {
  const res = await fetch(url, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const text = await res.text();
  assert.strictEqual(res.status, 200, `${url}: ${text}`);
  return JSON.parse(text);
}

async function push(url, stream, streamName, key, body, auth = {}) {
  lastTime = Math.max(Date.now(), lastTime + 1);
  const previous = heads[stream];
  const statement = order({ time: new Date(lastTime).toISOString(), I: key.pub, ...body, ...(previous && { previous }) });
  statement.signature = sign(key, statementCleartext(statement));
  heads[stream] = (await post(url, { ...auth, statement, streamName })).token;
}

const publish = (key, body) =>
  push(`${ONEOFUS}/write2`, key.token, 'statements', key, { statement: 'net.one-of-us', ...body });
const trust = (a, b) => publish(a, { trust: b.pub, with: { moniker: b.name } });

function auth(key) {
  const sessionTime = new Date().toISOString();
  return { identity: key.pub, sessionTime, sessionSignature: sign(key, `hablotengo.com-${key.token}-${sessionTime}`) };
}

/** Creates a Hablo delegate key, as signing in does. */
async function signIn(identity) {
  identity.delegate = makeKey(`${identity.name}-delegate`);
  await publish(identity, { delegate: identity.delegate.pub, with: { domain: 'hablotengo.com' } });
}

async function saveCard(identity, card) {
  const stream = `${identity.delegate.token}_${identity.token}`;
  await push(`${HABLO}/write`, stream, stream, identity.delegate, {
    statement: 'com.hablotengo.contact', set: 'contact', with: { blob: card, verifiedIdentity: identity.token },
  }, auth(identity));
}

async function look(viewer, owner) {
  const { contacts, suggestedCard } = await post(`${HABLO}/getBatchContacts`, auth(viewer));
  const c = contacts.find(x => x.token === owner.token);
  return { status: c?.status, name: c?.contact?.name, offered: suggestedCard?.name };
}

async function exportCode(viewer, owner) {
  const query = new URLSearchParams({
    spec: `${owner.delegate.token}_${owner.token}`, auth: JSON.stringify(auth(viewer)),
  });
  const res = await fetch(`${HABLO}/export?${query}`);
  await res.text();
  return res.status;
}

const card = name => ({
  name, defaultStrictness: 'standard', entries: [{ tech: 'phone', value: '555', visibility: 'strict' }],
});

test('T1 lost phone, all four steps', async () => {
  const homer = makeKey('homer'), homer2 = makeKey('homer2'), lisa = makeKey('lisa');
  for (const p of [homer, lisa]) { await signIn(p); await saveCard(p, card(p.name)); }
  await trust(homer, lisa);
  await trust(lisa, homer);
  assert.strictEqual((await look(homer, lisa)).name, 'lisa');
  assert.strictEqual(await exportCode(homer, lisa), 200);

  await trust(homer2, lisa);
  await publish(homer2, { replace: homer.pub, with: { revokeAt: '<since always>' } });
  await signIn(homer2);
  assert.deepStrictEqual(await look(homer2, lisa), { status: 'denied', name: undefined, offered: undefined });

  await publish(lisa, { clear: homer.pub });
  await trust(lisa, homer2);
  assert.strictEqual((await look(homer, lisa)).status, 'denied');
  assert.strictEqual(await exportCode(homer, lisa), 403);
  assert.deepStrictEqual(await look(homer2, lisa), { status: 'found', name: 'lisa', offered: 'homer' });

  await saveCard(homer2, card('homer2'));
  assert.strictEqual((await look(lisa, homer2)).name, 'homer2');
  assert.strictEqual((await look(homer2, lisa)).offered, undefined);

  await post(`${HABLO}/deleteAccount`, auth(homer2));
  assert.strictEqual((await look(homer2, homer2)).status, 'not_found');
  assert.strictEqual((await look(homer, homer)).name, 'homer');
});
