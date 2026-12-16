// Someone whose home isn't ONE-OF-US.NET: the app must remember it, and tell the server in every request.
import 'package:flutter_secure_storage/flutter_secure_storage.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:hablotengo/key_store.dart';
import 'package:hablotengo/sign_in_state.dart';
import 'package:oneofus_common/crypto/crypto25519.dart';
import 'package:oneofus_common/jsonish.dart';
import 'package:oneofus_common/keys.dart';

void main() {
  TestWidgetsFlutterBinding.ensureInitialized();
  const other = 'https://export.karennet.net';
  late Json key;

  setUp(() async {
    FlutterSecureStorage.setMockInitialValues({});
    key = await (await (await crypto.createKeyPair()).publicKey).json;
  });
  tearDown(signInState.signOut);

  Future<void> signIn(Json identity) async {
    await signInState.onData(
        {'identity': identity, 'sessionTime': 't', 'sessionSignature': 's'},
        await crypto.createPke(),
        await crypto.createKeyPair());
  }

  test('{key, url} from the identity app', () async {
    await signIn({'key': key, 'url': other});
    expect(signInState.identityToken, getToken(key));
    expect(signInState.identityJson, key);
    expect(signInState.authPayload()!['identity'], {'key': key, 'url': other});
  });

  test('a bare key is at ONE-OF-US.NET', () async {
    await signIn(key);
    expect(signInState.identityToken, getToken(key));
    expect(signInState.authPayload()!['identity'], {'key': key, 'url': kNativeUrl});
  });

  for (final (name, stored, url) in [
    ('home', (Json key) => {'key': key, 'url': other}, other),
    ('bare key, from before this', (Json key) => key, kNativeUrl),
  ]) {
    test('restored from storage: $name', () async {
      FlutterSecureStorage.setMockInitialValues({
        'hablo_identity': encoder.convert(stored(key)),
        'hablo_session_time': 't',
        'hablo_session_sig': 's',
      });
      await tryRestoreKeys();
      expect(signInState.authPayload()!['identity'], {'key': key, 'url': url});
    });
  }

  test('what is stored can be restored', () async {
    startKeyStorageCoordinator();
    await signIn({'key': key, 'url': other});
    await pumpEventQueue();
    final stored = await const FlutterSecureStorage().readAll();
    expect(stored['hablo_identity'], contains(other));
    FlutterSecureStorage.setMockInitialValues(stored);
    await tryRestoreKeys();
    expect(signInState.fedKey!.endpoint, {'url': other});
  });
}
