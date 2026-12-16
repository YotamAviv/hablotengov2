/**
 * Writes trust_networks.json: random networks, and the graph that trust_logic.js builds from each.
 * test/trust_js_vs_dart_test.dart checks that Dart builds the same graphs.
 *
 *   node test/generate_trust_networks.js
 */

const fs = require('fs');
const path = require('path');
const { keyToken } = require('../verify_util');
const { TrustPipeline } = require('../trust_pipeline');
const { permissivePathRequirement, defaultPathRequirement, strictPathRequirement } = require('../trust_logic');

const REQUIREMENTS = {
  permissive: permissivePathRequirement, standard: defaultPathRequirement, strict: strictPathRequirement,
};

let seed = 11;
const random = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };

function makeNetwork(index) {
  const keys = Array.from({ length: 9 }, (_, i) => ({ crv: 'Ed25519', kty: 'OKP', x: `network${index}-key${i}` }));
  const statements = Object.fromEntries(keys.map(k => [keyToken(k), []]));
  let time = 1.7e12;
  for (const [i, I] of keys.entries()) {
    for (const [j, subject] of keys.entries()) {
      if (i === j || random(100) >= 35) continue;
      const r = random(100);
      const verb = r < 75 ? 'trust' : r < 85 ? 'block' : 'replace';
      statements[keyToken(I)].unshift({
        statement: 'net.one-of-us', time: new Date(time += 1000).toISOString(), I, [verb]: subject,
        ...(verb === 'replace' && { with: { revokeAt: '<since always>' } }),
      });
    }
  }
  return { pov: keyToken(keys[0]), statements };
}

async function graphs({ pov, statements }) {
  const source = { fetch: async m => Object.fromEntries(Object.keys(m).map(k => [k, statements[k]])) };
  const result = {};
  for (const [level, pathRequirement] of Object.entries(REQUIREMENTS)) {
    const g = await new TrustPipeline(source, { pathRequirement }).build(pov, { oouCache: new Map() });
    result[level] = {
      distances: Object.fromEntries(g.distances),
      orderedKeys: g.orderedKeys,
      replacedBy: Object.fromEntries(g.equivalent2canonical),
      blocked: [...g.blocked].sort(),
      notifications: g.notifications.map(n => `${n.isConflict} ${n.reason}`).sort(),
    };
  }
  return result;
}

async function makeAll() {
  const all = [];
  for (let i = 0; i < 100; i++) {
    const network = makeNetwork(i);
    all.push({ ...network, graphs: await graphs(network) });
  }
  return all;
}

module.exports = { graphs, FILE: path.join(__dirname, 'trust_networks.json') };

if (require.main === module) {
  makeAll().then(all => fs.writeFileSync(module.exports.FILE, JSON.stringify(all)));
}
