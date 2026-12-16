const admin = require('firebase-admin');
const { authenticate } = require('./auth_util');
const { CardAccess, filter, cardContents } = require('./card_access');
const { parseIrevoke } = require('./jsonish_util');
const { fetchStatements } = require('./statement_fetcher');

/** The one stream key in this spec, or null. */
function _streamKey(specParam) {
  // Must read `spec` as export.js does, or this would check one stream and that return another.
  const specString = decodeURIComponent(specParam);
  let specs = /^\s*[\[{"]/.test(specString) ? JSON.parse(specString) : specString;
  if (!Array.isArray(specs)) specs = [specs];
  const keys = specs.flatMap(spec => Object.keys(parseIrevoke(spec)));
  return keys.length === 1 && /^[0-9a-f]{40}_[0-9a-f]{40}$/.test(keys[0]) ? keys[0] : null;
}

/**
 * Auth hook for Hablo's export endpoint, which returns a stream's whole history.
 *
 *   spec = one stream, "${delegateToken}_${identityToken}"
 *   auth = JSON.stringify({identity, sessionTime, sessionSignature})
 *
 * It must be the viewer's own, or one where they may see every field of every statement.
 */
async function habloExportAuthHook(req, res) {
  const { auth: authParam, spec: specParam } = req.query;

  if (!authParam) { res.status(400).send('Missing auth'); return null; }
  let authPacket;
  try {
    authPacket = JSON.parse(decodeURIComponent(authParam));
  } catch {
    res.status(400).send('Invalid auth JSON'); return null;
  }

  const authResult = authenticate(authPacket, 'read', res);
  if (!authResult) return null;
  const { identityToken: viewerToken, home } = authResult;

  if (!specParam) { res.status(400).send('Missing spec'); return null; }
  let streamKey;
  try {
    streamKey = _streamKey(specParam);
  } catch {
    streamKey = null;
  }
  if (!streamKey) { res.status(400).send('Invalid spec: expected one delegateToken_identityToken'); return null; }
  const [delegateToken, owner] = streamKey.split('_');

  if (viewerToken !== owner) {
    try {
      const db = admin.firestore();
      const cards = new CardAccess(viewerToken, home, db);
      const access = await cards.access(owner);
      if (!access) { res.status(403).send('Not trusted'); return null; }
      const delegates = await cards.delegatesOf(owner);
      if (!delegates.has(delegateToken) || delegates.get(delegateToken) !== null) {
        res.status(403).send('Not a current delegate key of this identity'); return null;
      }
      const statements = await fetchStatements({ [streamKey]: null }, {}, [], db);
      if (statements.some(s => filter(cardContents(s), access).someHidden)) {
        res.status(403).send('Some fields are hidden from you'); return null;
      }
    } catch (e) {
      console.error('[read_auth] access check error:', e.message);
      res.status(500).send(e.message); return null;
    }
  }

  return { viewerToken };
}

module.exports = { habloExportAuthHook };
