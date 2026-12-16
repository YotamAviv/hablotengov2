const { test } = require('node:test');
const assert = require('node:assert');
const { graphs, FILE } = require('./generate_trust_networks');

// Keeps trust_networks.json current, as test/trust_js_vs_dart_test.dart compares Dart to what's in it.
test('trust_networks.json has the graphs that this code builds', async () => {
  for (const network of require(FILE)) {
    assert.deepStrictEqual(await graphs(network), network.graphs);
  }
});
