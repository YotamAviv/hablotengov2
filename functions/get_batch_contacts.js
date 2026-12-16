const admin = require('firebase-admin');
const { authenticate } = require('./auth_util');
const { parseIdentity } = require('./authenticate');
const { CardAccess, filter, cardContents } = require('./card_access');
const { fetchStatements } = require('./statement_fetcher');
const { delegateStreamKey } = require('./schema');

function _buildLabels(orderedKeys, equivalent2canonical, monikers) {
  const usedLabels = new Set();
  const labels = new Map(); // canonicalToken → unique display label

  for (const token of orderedKeys) {
    if (equivalent2canonical.has(token)) continue; // skip old/replaced keys
    const rawMonikers = monikers.get(token) || [];
    const baseName = rawMonikers[0] ?? null;
    if (!baseName) continue;

    let label = baseName;
    if (usedLabels.has(label)) {
      let i = 2;
      while (usedLabels.has(`${baseName} (${i})`)) i++;
      label = `${baseName} (${i})`;
    }
    usedLabels.add(label);
    labels.set(token, label);
  }
  return labels;
}

/**
 * POST { identity, sessionTime?, sessionSignature?, demo?, currentDelegateToken? }
 *
 * Lists the people in the requester's network, with the part of each card they may see.
 * Who may see what is decided in card_access.js.
 *
 * Response:
 *   {
 *     selfToken: string,
 *     contacts: [
 *       {
 *         token, label, monikers, keyPayload,
 *         status: 'found' | 'not_found' | 'denied',
 *         contact?, defaultStrictness?, someHidden?,
 *         rawStatement?,        // only when !someHidden
 *         delegateStatement?,   // only for self
 *       }
 *     ],
 *     suggestedCard?,           // the card of a key that the requester's replaces, to save as their own
 *     identityNotifications: number  // problems in the requester's network, to look at in the Nerdster
 *   }
 */
async function handleGetBatchContacts(req, res) {
  res.setHeader('Content-Type', 'application/json');

  const authResult = authenticate(req.body, 'read', res);
  if (!authResult) return;
  const { identityToken: self, home } = authResult;
  const { currentDelegateToken } = req.body;

  try {
    const db = admin.firestore();
    const cards = new CardAccess(self, home, db);
    const { orderedKeys, equivalent2canonical, monikers, pubKeys, notifications } = await cards.viewerGraph();
    const labels = _buildLabels(orderedKeys, equivalent2canonical, monikers);

    const describe = async (token, key) => ({
      token,
      label: labels.get(token) ?? null,
      monikers: monikers.get(token) ?? [],
      keyPayload: key ? { key, url: await cards.urlOf(token) } : null,
    });

    const selfEntry = async () => {
      const statement = await cards.cardOf(self);
      let delegateStatement = null;
      if (currentDelegateToken) {
        const streamKey = delegateStreamKey(currentDelegateToken, self);
        delegateStatement = (await fetchStatements({ [streamKey]: null }, { limit: 1 }, [], db))[0] ?? null;
      }
      return {
        ...await describe(self, parseIdentity(req.body.identity).key),
        status: statement ? 'found' : 'not_found',
        ...(statement && { contact: cardContents(statement), rawStatement: statement }),
        ...(delegateStatement && { delegateStatement }),
      };
    };

    const entry = async (token) => {
      const description = await describe(token, pubKeys.get(token));
      const access = await cards.access(token);
      if (!access) return { ...description, status: 'denied' };
      const statement = await cards.cardOf(token);
      if (!statement) return { ...description, status: 'not_found' };
      const { card, someHidden } = filter(cardContents(statement), access);
      return {
        ...description,
        status: 'found',
        contact: card,
        defaultStrictness: card.defaultStrictness ?? 'standard',
        ...(someHidden ? { someHidden: true } : { rawStatement: statement }),
      };
    };

    const others = orderedKeys.filter(t => t !== self && !equivalent2canonical.has(t));
    const [suggestedCard, ...contacts] = await Promise.all([
      cards.suggestedCard(), selfEntry(), ...others.map(entry),
    ]);

    console.log(`[get_batch_contacts] ${self} contacts=${contacts.length}`);
    res.status(200).json({
      selfToken: self,
      contacts,
      ...(suggestedCard && { suggestedCard }),
      identityNotifications: notifications.length,
    });
  } catch (e) {
    console.error('[get_batch_contacts] error:', e.message, e.stack);
    res.status(500).send(e.message);
  }
}

module.exports = { handleGetBatchContacts, _buildLabels };
