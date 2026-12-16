// The trust code exists in both JavaScript and Dart. Given the same network, both must build the same graph.
// The networks and the JavaScript graphs come from functions/test/generate_trust_networks.js.

import 'dart:convert';
import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:nerdster_common/trust_pipeline.dart';
import 'package:oneofus_common/keys.dart';
import 'package:oneofus_common/statement_source.dart';
import 'package:oneofus_common/trust_statement.dart';

class _Source implements StatementSource<TrustStatement> {
  final Map<String, dynamic> statements;
  _Source(this.statements);

  @override
  Future<Map<String, List<TrustStatement>>> fetch(Map<String, String?> keys) async => {
        for (final k in keys.keys)
          k: [for (final s in statements[k] as List) TrustStatement(Jsonish(s as Map<String, dynamic>))],
      };

  @override
  dynamic noSuchMethod(Invocation invocation) => super.noSuchMethod(invocation);
}

// As in functions/trust_logic.js. Not the defaults in trust_pipeline.dart, which differ.
final Map<String, int Function(int)> _requirements = {
  'permissive': (d) => 1,
  'standard': (d) => d <= 3 ? 1 : d == 4 ? 2 : 3,
  'strict': (d) => d <= 2 ? 1 : d == 3 ? 2 : 3,
};

void main() {
  TrustStatement.init();
  final networks = jsonDecode(File('functions/test/trust_networks.json').readAsStringSync()) as List;

  for (final level in _requirements.keys) {
    test('same graphs, $level', () async {
      final different = <int>[];
      for (final (i, n) in networks.indexed) {
        final g = await TrustPipeline(_Source(n['statements']), pathRequirement: _requirements[level])
            .build(IdentityKey(n['pov']));
        final dart = {
          'distances': {for (final e in g.distances.entries) e.key.value: e.value},
          'orderedKeys': [for (final k in g.orderedKeys) k.value],
          'replacedBy': {for (final e in g.equivalent2canonical.entries) e.key.value: e.value.value},
          'blocked': [for (final k in g.blocked) k.value]..sort(),
          'notifications': [for (final n in g.notifications) '${n.isConflict} ${n.reason}']..sort(),
        };
        if (!equals(n['graphs'][level]).matches(dart, {})) different.add(i);
      }
      expect(different, isEmpty, reason: 'networks where Dart and JavaScript differ');
    });
  }
}
