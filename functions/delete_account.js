const admin = require('firebase-admin');
const { authenticate } = require('./auth_util');
const { keyToken } = require('./verify_util');
const { delegateStreamKey } = require('./schema');
const { federatedSourceFor } = require('./oneofus_source');
const { CardAccess } = require('./card_access');

/** Deletes everything saved under the signed-in key. Not under keys it replaces: anyone can claim that. */
async function handleDeleteAccount(req, res) {
  res.setHeader('Content-Type', 'application/json');

  const authResult = authenticate(req.body, 'write', res);
  if (!authResult) return;
  const { identityToken, home } = authResult;

  try {
    const db = admin.firestore();

    // The full history: cards signed by a delegate key that was since cleared must go, too.
    const url = await new CardAccess(identityToken, home, db).urlOf(identityToken);
    const { [identityToken]: statements } = await federatedSourceFor(url).fetchWithIds({ [identityToken]: null });
    const delegates = new Set(statements.filter(s => s.delegate).map(s => keyToken(s.delegate)));
    if (delegates.size === 0) {
      res.status(404).send(`Nothing was deleted: ${url} has no delegate keys of yours`);
      return;
    }

    for (const delegate of delegates) {
      const streamRef = db.collection('streams').doc(delegateStreamKey(delegate, identityToken));
      const snapshot = await streamRef.collection('statements').get();
      const batch = db.batch();
      for (const doc of snapshot.docs) batch.delete(doc.ref);
      batch.delete(streamRef);
      await batch.commit();
    }

    console.log(`[delete_account] deleted account for ${identityToken}`);
    res.status(200).json({});
  } catch (e) {
    console.error('[delete_account] error:', e.message);
    res.status(500).send(e.message);
  }
}

module.exports = { handleDeleteAccount };
