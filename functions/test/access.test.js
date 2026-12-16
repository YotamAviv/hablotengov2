/**
 * Who can see which card. The scenarios (T1–T27) are described in doc/access.md.
 * Runs in memory, no emulators.
 */

const { test, describe, beforeEach } = require('node:test');
const assert = require('node:assert');
const w = require('./fake_world');
const { person, makeKey, trust, block, clear, replace, delegate, saveCard, sees, offered } = w;
const SIMPSONS_KEYS = require('../simpsons_keys.json');
const { keyToken } = require('../verify_util');

console.log = () => {};

const full = name => `${name}-standard,${name}-strict`;
const is = async (actual, expected) => assert.strictEqual(await actual, expected);

/** Homer and Lisa vouch for each other, as do Lisa and Marge. homer2 exists, with no card. */
function family() {
  const homer = person('homer'), lisa = person('lisa'), marge = person('marge'), homer2 = makeKey('homer2');
  trust(homer, lisa); trust(lisa, homer); trust(lisa, marge); trust(marge, lisa);
  return { homer, lisa, marge, homer2 };
}

/** homer2 says it replaces homer, and vouches for Lisa. */
function lostPhone() {
  const f = family();
  trust(f.homer2, f.lisa); replace(f.homer2, f.homer);
  return f;
}

function newCard(f) {
  f.homer2.delegate = makeKey('homer2-delegate');
  delegate(f.homer2, f.homer2.delegate);
  saveCard(f.homer2, f.homer2.delegate);
}

beforeEach(w.reset);

describe('Replacing a key works', () => {
  test('T1 lost phone, all four steps', async () => {
    const f = lostPhone();
    clear(f.lisa, f.homer); trust(f.lisa, f.homer2);
    await is(offered(f.homer2), 'homer');
    newCard(f);
    await is(sees(f.lisa, f.homer2), full('homer2'));
    await is(sees(f.homer2, f.lisa), full('lisa'));
    await is(offered(f.homer2), null);
  });

  test('T2 nobody vouches for homer2', async () => {
    const f = lostPhone();
    await is(sees(f.homer2, f.lisa), 'denied');
    await is(offered(f.homer2), null);
  });

  test('T3 Lisa vouches for homer2, who has no card', async () => {
    const f = lostPhone();
    trust(f.lisa, f.homer2);
    await is(sees(f.homer2, f.lisa), full('lisa'));
    await is(offered(f.homer2), 'homer');
    await is(sees(f.homer2, f.homer2), 'no card');
    await is(sees(f.lisa, f.homer2), 'no card');
  });

  test('T19 homer2 deletes his account', async () => {
    const f = lostPhone();
    trust(f.lisa, f.homer2); newCard(f);
    assert.strictEqual((await w.deleteAccount(f.homer2)).code, 200);
    await is(sees(f.homer2, f.homer2), 'no card');
    await is(sees(f.homer, f.homer), full('homer'));
  });
});

describe('A stolen key stops working', () => {
  test('T4 Lisa vouches for homer2; homer signs in', async () => {
    const f = lostPhone();
    trust(f.homer, f.homer2); // so that he's listed
    trust(f.lisa, f.homer2); newCard(f);
    await is(sees(f.homer, f.lisa), 'denied');
    await is(sees(f.homer, f.homer2), 'denied');
    await is(sees(f.homer, f.homer), full('homer'));
  });

  test('T5 only Marge vouches for homer2; homer signs in', async () => {
    const f = lostPhone();
    trust(f.homer, f.homer2);
    trust(f.marge, f.homer2); newCard(f);
    await is(sees(f.homer, f.lisa), 'denied');
    await is(sees(f.homer, f.homer2), 'denied');
    await is(sees(f.homer, f.homer), full('homer'));
    await is(sees(f.homer2, f.lisa), full('lisa'));
  });

  test('T6 Lisa clears homer, no replacement', async () => {
    const f = family();
    await is(sees(f.homer, f.lisa), full('lisa'));
    clear(f.lisa, f.homer);
    await is(sees(f.homer, f.lisa), 'denied');
  });

  test('T7 homer2 has a card; a thief saves one as homer', async () => {
    const f = lostPhone();
    trust(f.lisa, f.homer2); newCard(f);
    saveCard(f.homer, f.homer.delegate, 'thief');
    await is(sees(f.lisa, f.homer2), full('homer2'));
  });

  test('T8 homer2 accepted; someone only homer vouched for signs in', async () => {
    const f = lostPhone();
    const pal = person('pal');
    trust(f.homer, pal); trust(pal, f.lisa);
    await is(sees(pal, f.lisa), full('lisa'));
    trust(f.lisa, f.homer2);
    await is(sees(pal, f.lisa), 'denied');
  });

  for (const [how, act] of [['blocks', block], ['replaces', replace]]) {
    test(`T20, T21 Lisa vouches for homer, Marge for homer2; homer ${how} homer2; then Lisa clears homer`, async () => {
      const f = lostPhone();
      trust(f.marge, f.homer2);
      act(f.homer, f.homer2);
      await is(sees(f.homer, f.lisa), full('lisa'));
      await is(sees(f.homer2, f.lisa), 'denied');
      clear(f.lisa, f.homer);
      await is(sees(f.homer, f.lisa), 'denied');
      await is(sees(f.homer2, f.lisa), full('lisa'));
    });
  }

  test('T22 Lisa vouches for both, and each replaces the other', async () => {
    const f = lostPhone();
    trust(f.lisa, f.homer2); replace(f.homer, f.homer2);
    assert.strictEqual((await w.getContacts(f.lisa)).identityNotifications, 2); // the replacement, and the conflict
    await is(sees(f.homer2, f.lisa), full('lisa'));
    await is(sees(f.homer, f.lisa), 'denied');
    trust(f.lisa, f.homer);
    await is(sees(f.homer2, f.lisa), 'denied');
    await is(sees(f.homer, f.lisa), full('lisa'));
    clear(f.lisa, f.homer);
    await is(sees(f.homer2, f.lisa), full('lisa'));
    await is(sees(f.homer, f.lisa), 'denied');
  });

  test("T23 the thief clears homer's vouches", async () => {
    const f = lostPhone();
    trust(f.lisa, f.homer2);
    await is(offered(f.homer2), 'homer');
    trust(f.homer, f.marge); clear(f.homer, f.lisa); // a vouch, so that Lisa is still listed
    await is(sees(f.homer, f.lisa), 'denied');
    await is(sees(f.homer2, f.lisa), full('lisa'));
    clear(f.homer, f.marge);
    await is(offered(f.homer2), null);
  });

  test('T24 random networks: everyone who vouched for homer clears it', async () => {
    let seed = 7;
    const random = n => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return (seed >> 8) % n; };
    const sawBefore = { count: 0 };
    for (let run = 0; run < 40; run++) {
      w.reset();
      const honest = [0, 1, 2, 3, 4].map(i => person(`honest${i}`));
      const homer = person('homer'), homer2 = person('homer2'), accomplices = [person('x'), person('y')];
      for (const a of honest) for (const b of honest) if (a !== b && random(100) < 45) trust(a, b);
      const vouchers = honest.filter((_, i) => i === 0 || random(100) < 60);
      for (const a of vouchers) trust(a, homer);
      for (const a of honest) if (random(100) < 30) trust(a, homer2);
      replace(homer2, homer);
      const everyone = [...honest, homer, homer2, ...accomplices];
      for (const thief of [homer, ...accomplices]) {
        for (let i = 0; i < 6; i++) {
          const target = everyone[random(everyone.length)];
          if (target !== thief) [trust, block, replace, clear][random(4)](thief, target);
        }
        for (const a of honest) trust(thief, a); // so that they're listed
      }
      const { contacts } = await w.getContacts(homer);
      sawBefore.count += contacts.filter(c => c.status === 'found' && c.token !== homer.token).length;
      for (const a of vouchers) clear(a, homer);
      for (const thief of [homer, ...accomplices]) {
        for (const a of honest) {
          assert.notStrictEqual(a.token, thief.token);
          const seen = await sees(thief, a);
          assert.ok(seen === 'denied' || seen === 'absent', `run ${run}: ${thief.name} sees ${a.name}: ${seen}`);
        }
      }
    }
    assert.ok(sawBefore.count > 0, 'the thief must see something before the repair, or this tests nothing');
  });
});

describe('A false claim reveals nothing', () => {
  test('T9 a stranger replaces Tom and claims his delegate key', async () => {
    const tom = person('tom'), liar = makeKey('liar');
    replace(liar, tom); delegate(liar, tom.delegate); trust(liar, tom);
    await is(sees(liar, liar), 'no card');
    await is(offered(liar), null);
    const { contacts } = await w.getContacts(liar);
    assert.ok(!JSON.stringify(contacts).includes('tom-'));
  });

  test("T10, T11 you trust the liar; Tom doesn't know you", async () => {
    const tom = person('tom'), liar = makeKey('liar'), you = person('you'), friend = person('friend');
    replace(liar, tom); delegate(liar, tom.delegate);
    trust(you, liar); trust(liar, you);
    await is(sees(you, liar), 'no card');
    trust(you, tom);
    assert.ok(['absent', 'denied'].includes(await sees(you, tom)));
    trust(tom, friend); trust(friend, liar); clear(liar, you);
    await is(sees(you, liar), 'denied');
    trust(liar, you);
    await is(sees(you, liar), 'no card');
    await is(offered(liar), 'tom');
  });

  test('T12 the liar at distance 3 with one path, plus separate vouches for Tom', async () => {
    const lisa = person('lisa'), liar = makeKey('liar'), tom = person('tom');
    const chain = (...keys) => keys.slice(1).forEach((k, i) => trust(keys[i], k));
    chain(lisa, makeKey('a'), makeKey('b'), liar);
    chain(lisa, makeKey('c'), makeKey('d'), tom);
    replace(liar, tom); trust(liar, lisa);
    await is(sees(liar, lisa), 'lisa-standard (some hidden)');
  });

  test('T13 Lisa accepts the liar, then blocks him', async () => {
    const lisa = person('lisa'), tom = person('tom'), liar = makeKey('liar');
    trust(lisa, tom); trust(tom, lisa); trust(lisa, liar);
    await is(sees(tom, lisa), full('lisa'));
    replace(liar, tom);
    await is(sees(tom, lisa), 'denied');
    block(lisa, liar);
    await is(sees(tom, lisa), full('lisa'));
  });

  test("T14 someone only claims Tom's delegate key", async () => {
    const lisa = person('lisa'), tom = person('tom'), liar = makeKey('liar');
    trust(lisa, liar); trust(lisa, tom); trust(tom, lisa);
    delegate(liar, tom.delegate);
    await is(sees(lisa, tom), full('tom'));
  });

  test('T15 two people replace Tom; one is in his network', async () => {
    const tom = person('tom'), friend = person('friend'), known = makeKey('known'), stranger = makeKey('stranger');
    trust(tom, friend); trust(friend, known);
    replace(known, tom); replace(stranger, tom);
    await is(offered(known), 'tom');
    await is(offered(stranger), null);
  });

  for (const home of ['old', w.HOME, 'https://other.example']) {
    const EVIL = 'https://evil.example';
    const isHome = s => s.statement === 'net.one-of-us.home';
    const stream = key => w.world.servers[home === 'old' ? w.HOME : home][key.token];

    test(`T25 the vouch for Lisa names the stranger's own server (her home: ${home})`, async () => {
      const lisa = person('lisa', home), stranger = person('stranger');
      trust(lisa, stranger);
      const old = [...stream(lisa)];
      clear(lisa, stranger);
      trust(stranger, lisa, w.at(EVIL));
      const spec = w.streamKey(lisa, lisa.delegate);

      // Her real statements, without the clear. Then without her home statement, too.
      for (const copy of [old, old.filter(s => !isHome(s)), []]) {
        w.world.servers[EVIL] = { [lisa.token]: copy };
        await is(sees(stranger, lisa), 'denied');
        assert.strictEqual((await w.exportSpec(stranger, spec)).code, 403);
      }

      const forged = { ...trust(makeKey('anyone'), stranger), I: lisa.pub };
      const forgedHome = { ...w.homeStatement(makeKey('anyone'), EVIL), I: lisa.pub };
      for (const f of [forged, forgedHome]) {
        w.world.servers[EVIL] = { [lisa.token]: [f, ...old.filter(s => !isHome(s))] };
        await assert.rejects(sees(stranger, lisa), /bad signature/);
        assert.match((await w.exportSpec(stranger, spec)).body, /bad signature/);
      }
    });

    test(`T28 Marge clears the thief; an accomplice's server has her old statements (her home: ${home})`, async () => {
      const lisa = person('lisa'), marge = person('marge', home), thief = person('thief'), accomplice = makeKey('accomplice');
      // Marge has to be further than the accomplice, or she's fetched before their vouch is read.
      trust(lisa, accomplice); trust(accomplice, marge);
      trust(marge, thief); trust(thief, lisa);
      await is(sees(thief, lisa), 'lisa-standard (some hidden)');
      const old = [...stream(marge)];
      clear(marge, thief);
      trust(accomplice, marge, w.at(EVIL));
      for (const copy of [old, old.filter(s => !isHome(s)), []]) {
        w.world.servers[EVIL] = { [marge.token]: copy };
        await is(sees(thief, lisa), 'denied');
      }
    });
  }

  // Someone whose home is another server isn't protected from this: see S1 in doc/security_holes.md.
  for (const home of ['old', w.HOME]) {
    test(`T32 Marge blocks the thief; an accomplice names a server that has nothing (her home: ${home})`, async () => {
      const EMPTY = 'https://empty.example';
      const lisa = person('lisa'), marge = person('marge', home), tom = makeKey('tom'), bob = makeKey('bob');
      const thief = person('thief'), accomplice = makeKey('accomplice');
      trust(lisa, accomplice); trust(lisa, tom); trust(tom, marge); trust(tom, bob);
      trust(bob, thief); trust(thief, lisa);
      await is(sees(thief, lisa), 'lisa-standard (some hidden)');
      block(marge, thief);
      await is(sees(thief, lisa), 'denied');
      w.world.servers[EMPTY] = {};
      trust(accomplice, marge, w.at(EMPTY));
      await is(sees(thief, lisa), 'denied');
    });
  }
});

describe('Someone whose home is another server', () => {
  const OTHER = 'https://other.example';

  test('T29 sees, and is seen', async () => {
    const marge = person('marge', OTHER), lisa = person('lisa');
    trust(lisa, marge);
    await is(sees(lisa, marge), 'denied');
    trust(marge, lisa);
    await is(sees(lisa, marge), full('marge'));
    const { contacts } = await w.getContacts(lisa);
    assert.strictEqual(contacts.find(c => c.token === marge.token).keyPayload.url, OTHER);

    await is(sees(marge, marge), full('marge'));
    await is(sees(marge, lisa), full('lisa'));
    assert.match((await w.exportSpec(marge, w.streamKey(lisa, lisa.delegate))).body, /lisa-strict/);
    const self = (await w.getContacts(marge)).contacts.find(c => c.token === marge.token);
    assert.deepStrictEqual(self.keyPayload, { key: marge.pub, url: OTHER });
  });

  test('T30 what they have at ONE-OF-US.NET, as from an old script, is ignored', async () => {
    const marge = person('marge', OTHER), lisa = person('lisa'), d = makeKey('d');
    trust(lisa, marge); trust(marge, lisa);
    const split = { ...marge, server: 'old' };
    delegate(split, d);
    saveCard(marge, d, 'split');
    await is(sees(lisa, marge), full('marge'));
  });

  test('T33 replaces a key at ONE-OF-US.NET, and is offered its card', async () => {
    const homer = person('homer'), homer2 = makeKey('homer2', OTHER), lisa = person('lisa');
    trust(homer, lisa); trust(homer2, lisa); trust(lisa, homer2); replace(homer2, homer);
    await is(offered(homer2), 'homer');
    await is(sees(homer2, lisa), full('lisa'));
    await is(sees(homer, lisa), 'denied');
  });

  test('T34 deletes their account', async () => {
    const marge = person('marge', OTHER), lisa = person('lisa');
    trust(lisa, marge); trust(marge, lisa);
    const statements = w.world.servers[OTHER][marge.token].length;
    assert.strictEqual((await w.deleteAccount(marge)).code, 200);
    await is(sees(marge, marge), 'no card');
    await is(sees(lisa, marge), 'no card');
    await is(sees(lisa, lisa), full('lisa'));
    assert.strictEqual(w.world.servers[OTHER][marge.token].length, statements);
  });

  test('T35 signs in without saying where their home is', async () => {
    const marge = person('marge', OTHER);
    const r = await w.deleteAccount({ ...marge, server: undefined });
    assert.strictEqual(r.code, 404);
    assert.match(r.body, /Nothing was deleted/);
    await is(sees(marge, marge), full('marge'));
  });

  test('T31 a key that names two homes', async () => {
    const marge = person('marge', OTHER), lisa = person('lisa'), THIRD = 'https://third.example';
    trust(marge, lisa);
    w.world.servers[THIRD] = { [marge.token]: [delegate({ ...marge, server: THIRD }, marge.delegate), w.homeStatement(marge, OTHER)] };
    w.world.servers[OTHER][marge.token] = [w.homeStatement(marge, THIRD)];
    trust(lisa, marge, w.at(OTHER));
    await assert.rejects(sees(lisa, marge), /says its home is/);
  });
});

describe('Every way in follows the same rules', () => {
  /** The viewer is at distance 3 from the owner, with one path. */
  function distant(ownerCard = {}) {
    const owner = makeKey('owner'), viewer = person('viewer'), a = makeKey('a'), b = makeKey('b');
    owner.delegate = makeKey('owner-delegate');
    delegate(owner, owner.delegate);
    saveCard(owner, owner.delegate, 'owner', ownerCard);
    trust(owner, a); trust(a, b); trust(b, viewer); trust(viewer, owner);
    return { owner, viewer };
  }

  test('T16 a strict field, at distance 3 with one path', async () => {
    const { owner, viewer } = distant();
    await is(sees(viewer, owner), 'owner-standard (some hidden)');
    const { contacts } = await w.getContacts(viewer);
    assert.ok(!JSON.stringify(contacts).includes('owner-strict'));
    const r = await w.exportSpec(viewer, w.streamKey(owner, owner.delegate));
    assert.strictEqual(r.code, 403);
    assert.ok(!String(r.body).includes('owner-'));
  });

  test('T17 export of your own stream plus another’s', async () => {
    const { owner, viewer } = distant();
    const own = w.streamKey(viewer, viewer.delegate), other = w.streamKey(owner, owner.delegate);
    const specs = [[own, other], [{ [own]: null, [other]: null }], { [own]: null, [other]: null }, [[own, other]]];
    for (const spec of specs) {
      const r = await w.exportSpec(viewer, spec);
      assert.strictEqual(r.code, 400, JSON.stringify(spec));
      assert.ok(!String(r.body).includes('owner-'));
    }
    for (const spec of [own, [own], { [own]: null }]) {
      assert.match((await w.exportSpec(viewer, spec)).body, /viewer-strict/);
    }
  });

  test('export of a card you can see all of; an earlier version hides something', async () => {
    const lisa = person('lisa'), marge = person('marge');
    trust(lisa, marge); trust(marge, lisa);
    assert.match((await w.exportSpec(marge, w.streamKey(lisa, lisa.delegate))).body, /lisa-strict/);

    const { owner, viewer } = distant();
    saveCard(owner, owner.delegate, 'owner', { entries: [] });
    await is(sees(viewer, owner), '');
    assert.strictEqual((await w.exportSpec(viewer, w.streamKey(owner, owner.delegate))).code, 403);
  });

  test('T18 Lisa (demo) asks for a real person’s card', async () => {
    const pub = SIMPSONS_KEYS.lisa;
    const demoLisa = { name: 'lisa', pub, token: keyToken(pub) };
    const real = person('real');
    trust(real, demoLisa);
    // Lisa can't sign here, and the fake server doesn't check.
    w.world.servers['https://export.one-of-us.net'][demoLisa.token] =
      [{ ...trust(real, real), I: pub }];
    await is(sees(demoLisa, real), 'denied');
    assert.strictEqual((await w.exportSpec(demoLisa, w.streamKey(real, real.delegate))).code, 403);
  });

  test('T27 notes follow the default level; the name always shows', async () => {
    for (const [defaultStrictness, shown] of [['strict', undefined], ['standard', 'secret']]) {
      w.reset();
      const { owner, viewer } = distant({ notes: 'secret', defaultStrictness, entries: [] });
      const { contacts } = await w.getContacts(viewer);
      const c = contacts.find(x => x.token === owner.token);
      assert.strictEqual(c.contact.name, 'owner');
      assert.strictEqual(c.contact.notes, shown);
      assert.strictEqual(!!c.someHidden, !shown);
      assert.strictEqual(!!c.rawStatement, !!shown);
    }
  });

  test('a delegate key revoked since always shows no card', async () => {
    const lisa = person('lisa'), marge = person('marge');
    trust(lisa, marge); trust(marge, lisa);
    delegate(lisa, lisa.delegate, { revokeAt: '<since always>' });
    await is(sees(marge, lisa), 'no card');
    assert.strictEqual((await w.exportSpec(marge, w.streamKey(lisa, lisa.delegate))).code, 403);
  });
});

test('Hablo asks for distinct statements and for the home', async () => {
  await w.getContacts(person('lisa'));
  for (const url of w.world.requests) {
    assert.strictEqual(new URL(url).searchParams.get('distinct'), 'true');
    assert.strictEqual(new URL(url).searchParams.get('home'), 'true');
  }
});
