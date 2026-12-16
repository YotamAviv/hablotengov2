/**
 * card_access — the only place that decides who can see which card. The rules are in doc/access.md.
 *
 * Make one CardAccess per request: it remembers what it fetched.
 */

const { keyToken, verifyStatementSignature } = require('./verify_util');
const { isSimpson } = require('./demo_sign_in');
const { federatedSourceFor } = require('./oneofus_source');
const { NATIVE_URL } = require('./authenticate');
const { HOME_TYPE } = require('./home_statement');
const { TrustPipeline } = require('./trust_pipeline');
const { fetchStatements } = require('./statement_fetcher');
const { delegateStreamKey, domain } = require('./schema');
const { permissivePathRequirement, defaultPathRequirement, strictPathRequirement } = require('./trust_logic');


const PATH_REQUIREMENTS = {
  permissive: permissivePathRequirement,
  standard: defaultPathRequirement,
  strict: strictPathRequirement,
};

/** An unknown level is met by nobody but the owner. */
function meets(level, { distance, pathCount }) {
  if (distance === 0) return true;
  const requirement = Object.hasOwn(PATH_REQUIREMENTS, level) ? PATH_REQUIREMENTS[level] : null;
  return requirement !== null && pathCount >= requirement(distance);
}

function cardContents(statement) {
  return statement.with?.blob ?? statement.set;
}

/** The part of a card that someone with this access may see: { card, someHidden }. */
function filter(card, access) {
  const defaultLevel = card.defaultStrictness ?? 'standard';
  const all = card.entries || [];
  const entries = all.filter(({ visibility }) =>
    meets(visibility && visibility !== 'default' ? visibility : defaultLevel, access));
  const visible = { ...card, entries };
  const hideNotes = !!card.notes && !meets(defaultLevel, access);
  if (hideNotes) delete visible.notes;
  return { card: visible, someHidden: hideNotes || entries.length < all.length };
}

/**
 * Fetches each key's statements once, and everything asked for at the same time together.
 *
 * The URL asked for is only a hint from whoever vouched for the key: they could name their own server, with
 * an old copy. The key's first statement says where its home is, and that's the only place believed.
 */
class StatementLoader {
  constructor() {
    this._homed = new Map();  // 'url token' → Promise<{url, statements}>
    this._loaded = new Map(); // 'url token' → Promise<{home, statements}>
    this._queues = new Map(); // url → Map(token → {resolve, reject})
  }

  source(url = NATIVE_URL) {
    return {
      fetch: async (fetchMap) => Object.fromEntries(await Promise.all(
        Object.keys(fetchMap).map(async token => [token, (await this.load(url, token)).statements]))),
    };
  }

  /** This key's statements, from its home: {url, statements}. */
  load(hint, token) {
    return _remember(this._homed, `${hint} ${token}`, async () => {
      const { home, statements } = await this._loadFrom(hint, token);
      if (home === hint) return { url: hint, statements };
      const atHome = await this._loadFrom(home, token);
      if (atHome.home !== home) throw new Error(`${token} has statements at ${home}, but says its home is ${atHome.home}`);
      return { url: home, statements: atHome.statements };
    });
  }

  _loadFrom(url, token) {
    return _remember(this._loaded, `${url} ${token}`, () => new Promise((resolve, reject) => {
      if (!this._queues.has(url)) {
        this._queues.set(url, new Map());
        setImmediate(() => this._flush(url));
      }
      this._queues.get(url).set(token, { resolve, reject });
    }));
  }

  async _flush(url) {
    const queue = this._queues.get(url);
    this._queues.delete(url);
    try {
      const fetched = await federatedSourceFor(url)
        .fetchWithHome(Object.fromEntries([...queue.keys()].map(t => [t, null])));
      for (const [token, { resolve }] of queue) {
        const all = fetched[token];
        // ONE-OF-US.NET checks signatures on write. Any other server is whatever someone's vouch named,
        // so it could be a stranger's, saying that the card's owner trusts them.
        if (url !== NATIVE_URL) {
          for (const s of all) {
            if (keyToken(s.I) !== token || !verifyStatementSignature(s)) {
              throw new Error(`${url} returned a statement for ${token} with a bad signature`);
            }
          }
        }
        const homeStatement = all.find(s => s.statement === HOME_TYPE);
        resolve({
          // Only streams from before home statements lack one, and those are all at ONE-OF-US.NET.
          // That goes for an empty reply, too: the server could be hiding a block.
          home: homeStatement?.home.url ?? NATIVE_URL,
          statements: all.filter(s => s !== homeStatement),
        });
      }
    } catch (e) {
      for (const { reject } of queue.values()) reject(e);
    }
  }
}

function _remember(map, key, make) {
  if (!map.has(key)) map.set(key, make());
  return map.get(key);
}

class CardAccess {
  /** viewer: the signed-in identity's token. home: where they say their statements are, only a hint. */
  constructor(viewer, home, db) {
    this.viewer = viewer;
    this._db = db;
    this._loader = new StatementLoader();
    this._viewerUrl = home;
    this._viewerRegistry = new Map([[viewer, this._viewerUrl]]); // token → url, as vouches name them
    this._viewerGraph = null;
  }

  async _build(pov, { pathRequirement, registry, says = (_issuer, statements) => statements }) {
    const wrap = source => ({
      fetch: async (fetchMap) => Object.fromEntries(
        Object.entries(await source.fetch(fetchMap)).map(([token, ss]) => [token, says(token, ss)])),
    });
    const pipeline = new TrustPipeline(wrap(this._loader.source()), {
      pathRequirement,
      sourceFor: url => wrap(this._loader.source(url)),
    });
    // A new oouCache each time: the graph is built from everything in it.
    return pipeline.build(pov, { fedRegistry: registry, oouCache: new Map() });
  }

  /** The viewer's own network: whose cards to list. */
  viewerGraph() {
    return this._viewerGraph ??= this._build(this.viewer, {
      pathRequirement: defaultPathRequirement, registry: this._viewerRegistry,
    });
  }

  /** This key's own statements, newest first, and its home: {url, statements}. */
  async _own(identity) {
    if (identity === this.viewer) return this._loader.load(this._viewerUrl, identity);
    await this.viewerGraph();
    return this._loader.load(this._viewerRegistry.get(identity) ?? NATIVE_URL, identity);
  }

  async urlOf(identity) {
    return (await this._own(identity)).url;
  }

  /** The viewer's access to this owner's card, {distance, pathCount}, or null for none. */
  async access(owner) {
    const { viewer } = this;
    if (viewer === owner) return { distance: 0, pathCount: 0 };
    if (isSimpson(viewer) && !isSimpson(owner)) return null;

    const url = await this.urlOf(owner);
    const build = says => this._build(owner, {
      pathRequirement: permissivePathRequirement, registry: new Map([[owner, url]]), says,
    });
    const reach = (graph, token) => ({
      distance: graph.distances.get(token), pathCount: graph.paths.get(token)?.length ?? 0,
    });

    let graph = await build();
    if (graph.equivalent2canonical.size > 0) {
      const accepted = by => by === owner || meets('standard', reach(graph, by));
      const replaced = new Set(
        [...graph.equivalent2canonical].filter(([, by]) => accepted(by)).map(([old]) => old));
      if (replaced.has(viewer)) return null;
      // Without `replace`, a vouch counts only for the key it names.
      graph = await build((issuer, statements) =>
        replaced.has(issuer) ? [] : statements.filter(s => !s.replace));
    }
    return graph.distances.has(viewer) ? reach(graph, viewer) : null;
  }

  /** This identity's Hablo delegate keys: token → revokeAt, or null if not revoked. */
  async delegatesOf(identity) {
    return new Map((await this._own(identity)).statements
      .filter(s => s.delegate && s.with?.domain === domain)
      .map(s => [keyToken(s.delegate), s.with.revokeAt ?? null]));
  }

  /** The latest statement saved under exactly this identity, or null. Doesn't check access. */
  async cardOf(identity) {
    const delegates = await this.delegatesOf(identity);
    const latest = await Promise.all([...delegates].map(([delegate, revokeAt]) =>
      fetchStatements({ [delegateStreamKey(delegate, identity)]: revokeAt }, { limit: 1 }, [], this._db)));
    return latest.flat().reduce((a, b) => (a && a.time > b.time ? a : b), null);
  }

  /** An old card for the viewer to save as their own, or null. Only for showing to the viewer. */
  async suggestedCard() {
    if (await this.cardOf(this.viewer)) return null;
    for (const { replace } of (await this._own(this.viewer)).statements.filter(s => s.replace)) {
      const old = keyToken(replace);
      const access = await this.access(old);
      const statement = access && await this.cardOf(old);
      if (statement && !filter(cardContents(statement), access).someHidden) return cardContents(statement);
    }
    return null;
  }
}

module.exports = { CardAccess, filter, meets, cardContents };
