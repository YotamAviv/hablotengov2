/**
 * An in-memory world for access.test.js: identity servers (behind global fetch) and Firestore.
 * Everything else is the real code, reached through the real HTTP handlers.
 */

const crypto = require('crypto');
const { keyToken, statementCleartext, statementToken } = require('../verify_util');
const { order, getToken } = require('../jsonish_util');

const HOME = 'https://export.one-of-us.net';
const VERBS = ['trust', 'block', 'replace', 'clear', 'delegate', 'home'];

const world = {};
let clock;

function reset() {
  world.servers = { [HOME]: {} }; // url → identity token → statements, newest first
  world.streams = {};             // stream key → statements
  world.requests = [];            // every identity server URL fetched
  clock = 0;
}
reset();

const now = () => new Date(1.7e12 + 1000 * clock++).toISOString();

// ONE-OF-US.NET's `distinct`: the latest statement about each subject, whatever its verb.
function distinct(statements) {
  const seen = new Set();
  return statements.filter(s => {
    const subject = getToken(s[VERBS.find(v => s[v])]);
    return !seen.has(subject) && seen.add(subject);
  });
}

global.fetch = async (url) => {
  world.requests.push(url);
  const u = new URL(url);
  const server = world.servers[u.origin];
  if (!server) return { ok: false, status: 404 };
  const lines = JSON.parse(u.searchParams.get('spec')).map(spec => {
    const [token] = Object.keys(spec);
    const all = (server[token] || []).filter(s => s.home ? u.searchParams.get('home') === 'true' : true);
    return JSON.stringify({ [token]: u.searchParams.get('distinct') === 'true' ? distinct(all) : all });
  });
  return { ok: true, text: async () => lines.join('\n') };
};

function query(key, { limit = Infinity, filter = () => true } = {}) {
  const docs = () => (world.streams[key] || []).filter(filter)
    .sort((a, b) => (a.time < b.time ? 1 : -1)).slice(0, limit)
    .map(s => ({ id: statementToken(s), ref: { key, s }, data: () => s }));
  return {
    orderBy: () => query(key, { limit, filter }),
    where: (_field, op, v) => query(key, { limit, filter: s => filter(s) && (op === '<=' ? s.time <= v : s.time > v) }),
    limit: n => query(key, { limit: n, filter }),
    get: async () => ({ docs: docs() }),
    doc: id => ({
      get: async () => {
        const s = (world.streams[key] || []).find(x => statementToken(x) === id);
        return { exists: !!s, data: () => s };
      },
    }),
  };
}

const firestore = {
  collection: () => ({ doc: key => ({ key, collection: () => query(key) }) }),
  batch: () => {
    const refs = [];
    return {
      delete: ref => refs.push(ref),
      commit: async () => {
        for (const { key, s } of refs) {
          if (s) world.streams[key] = world.streams[key].filter(x => x !== s);
          else delete world.streams[key];
        }
      },
    };
  },
};
const adminId = require.resolve('firebase-admin');
require.cache[adminId] = { id: adminId, filename: adminId, loaded: true, exports: { firestore: () => firestore } };

// Only now, so that they get the fakes.
const { handleGetBatchContacts } = require('../get_batch_contacts');
const { handleExport } = require('../export');
const { habloExportAuthHook } = require('../read_auth');
const { handleDeleteAccount } = require('../delete_account');

// ── People and what they sign ───────────────────────────────────────────────

/** server: the key's home. 'old': from before home statements, at ONE-OF-US.NET. */
function makeKey(name, server = HOME) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const { crv, kty, x } = publicKey.export({ format: 'jwk' });
  const pub = { crv, kty, x };
  return { name, pub, token: keyToken(pub), privateKey, server };
}

function signed(key, body) {
  const s = order({ time: now(), I: key.pub, ...body });
  s.signature = crypto.sign(null, Buffer.from(statementCleartext(s)), key.privateKey).toString('hex');
  return s;
}

const homeStatement = (key, url) => signed(key, { statement: 'net.one-of-us.home', home: { url } });

function publish(key, body) {
  const url = key.server === 'old' ? HOME : key.server;
  const stream = ((world.servers[url] ??= {})[key.token] ??= key.server === 'old' ? [] : [homeStatement(key, url)]);
  const s = signed(key, { statement: 'net.one-of-us', ...body });
  stream.unshift(s);
  return s;
}

const at = url => ({ endpoint: { url } });
/** Names b's real home, unless w says otherwise. */
const trust = (a, b, w = {}) =>
  publish(a, { trust: b.pub, with: { moniker: b.name, ...at(b.server === 'old' ? HOME : b.server ?? HOME), ...w } });
const block = (a, b) => publish(a, { block: b.pub });
const clear = (a, b) => publish(a, { clear: b.pub });
const replace = (a, b) => publish(a, { replace: b.pub, with: { revokeAt: '<since always>' } });
const delegate = (a, d, w = {}) => publish(a, { delegate: d.pub, with: { domain: 'hablotengo.com', ...w } });

const streamKey = (identity, d) => `${d.token}_${identity.token}`;

/** Saves a card with one standard and one strict entry, e.g. 'lisa-standard' and 'lisa-strict'. */
function saveCard(identity, d, label = identity.name, more = {}) {
  const s = signed(d, {
    statement: 'com.hablotengo.contact',
    set: 'contact',
    with: {
      verifiedIdentity: identity.token,
      blob: {
        name: label,
        defaultStrictness: 'standard',
        entries: ['standard', 'strict'].map(v => ({ tech: 'phone', value: `${label}-${v}`, visibility: v })),
        ...more,
      },
    },
  });
  (world.streams[streamKey(identity, d)] ??= []).push(s);
  return s;
}

/** A person with a Hablo delegate key and a card. */
function person(name, server) {
  const p = makeKey(name, server);
  p.delegate = makeKey(`${name}-delegate`);
  delegate(p, p.delegate);
  saveCard(p, p.delegate);
  return p;
}

// ── Requests ────────────────────────────────────────────────────────────────

/** As QR codes have it: a bare key, or {key, url} if its home isn't ONE-OF-US.NET. */
const identityOf = ({ pub, server }) => (!server || server === 'old' || server === HOME ? pub : { key: pub, url: server });

function auth(key) {
  if (!key.privateKey) return { identity: identityOf(key) }; // demo
  const sessionTime = new Date().toISOString();
  const cleartext = `hablotengo.com-${key.token}-${sessionTime}`;
  return {
    identity: identityOf(key),
    sessionTime,
    sessionSignature: crypto.sign(null, Buffer.from(cleartext), key.privateKey).toString('hex'),
  };
}

async function request(handler, req) {
  const r = { code: 200, body: '', headersSent: false };
  const res = {
    setHeader() {},
    status(c) { r.code = c; return this; },
    type() { return this; },
    send(b) { r.body = b; return this; },
    json(b) { r.body = b; return this; },
    write(b) { r.body += b; },
    end() {},
  };
  await handler(req, res);
  return r;
}

async function getContacts(viewer) {
  const r = await request(handleGetBatchContacts, { body: auth(viewer) });
  if (r.code !== 200) throw new Error(`getBatchContacts: ${r.code} ${r.body}`);
  return r.body;
}

/** How `owner` looks to `viewer`: 'absent', 'denied', 'no card', or the values shown. */
async function sees(viewer, owner) {
  const { contacts } = await getContacts(viewer);
  const c = contacts.find(x => x.token === owner.token);
  if (!c) return 'absent';
  if (c.status === 'denied') return 'denied';
  if (c.status === 'not_found') return 'no card';
  return c.contact.entries.map(e => e.value).join() + (c.someHidden ? ' (some hidden)' : '');
}

/** The name on the old card offered to `viewer`, or null. */
async function offered(viewer) {
  const { suggestedCard } = await getContacts(viewer);
  return suggestedCard?.name ?? null;
}

/** 'spec' is sent as is, so that a test can send a strange one. */
async function exportSpec(viewer, spec) {
  return request(
    (req, res) => handleExport(req, res, { authHook: habloExportAuthHook }),
    { path: '/', query: { auth: JSON.stringify(auth(viewer)), spec: typeof spec === 'string' ? spec : JSON.stringify(spec) } },
  );
}

const deleteAccount = viewer => request(handleDeleteAccount, { body: auth(viewer) });

module.exports = {
  HOME, at, homeStatement, world, reset, makeKey, person, trust, block, clear, replace, delegate, publish, saveCard, streamKey,
  getContacts, sees, offered, exportSpec, deleteAccount,
};
