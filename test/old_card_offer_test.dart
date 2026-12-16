// The app's side of a replaced key: the offer of the old card, and the pointer to the Nerdster.

import 'dart:convert';

import 'package:flutter/material.dart';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hablotengo/constants.dart';
import 'package:hablotengo/contacts_screen.dart';
import 'package:hablotengo/models/hablo_statement.dart';
import 'package:hablotengo/sign_in_state.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';
import 'package:oneofus_common/channel_factory.dart';
import 'package:oneofus_common/crypto/crypto25519.dart';
import 'package:oneofus_common/jsonish.dart';
import 'package:oneofus_common/keys.dart';

void main() {
  setUpAll(() async {
    TestWidgetsFlutterBinding.ensureInitialized();
    FlutterSecureStorageMock.install();
    emulator = true;
    HabloStatement.init();
    channelFactory = ChannelFactory(FireChoice.emulator);
    channelFactory.register('hablotengo.com');
    final identity = await (await (await crypto.createKeyPair()).publicKey).json;
    await signInState.restoreKeys(FedKey(identity),
        sessionTime: '2026-01-01T00:00:00Z', sessionSignature: 'x', delegateKeyPair: await crypto.createKeyPair());
  });

  Future<void> show(WidgetTester tester, Map<String, dynamic> more) async {
    final self = getToken(signInState.identityJson!);
    final response = {
      'selfToken': self,
      'contacts': [
        {'token': self, 'label': 'Homer', 'monikers': ['Homer'], 'keyPayload': null, 'status': 'not_found'},
      ],
      'identityNotifications': 0,
      ...more,
    };
    final key = GlobalKey<ContactsScreenState>();
    await http.runWithClient(() async {
      await tester.pumpWidget(MaterialApp(
          home: Scaffold(body: ContactsScreen(key: key, startupTarget: self))));
      await tester.runAsync(() => Future.delayed(const Duration(milliseconds: 100)));
      await tester.pumpAndSettle();
    }, () => MockClient((_) async => http.Response(jsonEncode(response), 200)));
  }

  testWidgets('the old card is offered, and fills in the form', (tester) async {
    await show(tester, {
      'suggestedCard': {
        'name': 'Homer Simpson',
        'notes': 'Never call me',
        'defaultStrictness': 'strict',
        'entries': [{'tech': 'phone', 'value': '+1-555-HOMER'}],
      },
    });
    expect(find.text('Homer Simpson'), findsNothing);
    await tester.tap(find.text('Use my old card'));
    await tester.pumpAndSettle();
    for (final text in ['Homer Simpson', 'Never call me', '+1-555-HOMER']) {
      expect(find.text(text), findsOneWidget);
    }
    expect(find.text('Save'), findsOneWidget);
  });

  testWidgets('nothing to offer, nothing to report', (tester) async {
    await show(tester, {});
    expect(find.text('No contact card yet.'), findsOneWidget);
    expect(find.text('Use my old card'), findsNothing);
    expect(find.textContaining('Identity notifications'), findsNothing);
  });

  testWidgets('identity notifications point to the Nerdster', (tester) async {
    await show(tester, {'identityNotifications': 2});
    expect(find.textContaining('Identity notifications in your network: 2'), findsOneWidget);
  });
}

/// No secure storage in tests.
class FlutterSecureStorageMock {
  static void install() {
    const channel = MethodChannel('plugins.it_nomads.com/flutter_secure_storage');
    TestDefaultBinaryMessengerBinding.instance.defaultBinaryMessenger
        .setMockMethodCallHandler(channel, (_) async => null);
  }
}
