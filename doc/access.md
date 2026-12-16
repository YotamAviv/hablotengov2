# Hablo: Who Sees Which Card

Built, but not deployed yet. What's left is in [access_effort.md](access_effort.md).

`homer` is Homer's old identity key, `homer2` his new one.

## Realities

1. **Nobody can tell who the liar is.** "I replace Tom's key" looks the same from Tom and from a stranger.
2. **A stolen key works forever.** The thief can sign anything with it, including clearing its honest
   vouches. Replacing a key is a claim, which each person's network accepts or not.
3. **Software can't alert people about things it hasn't been told.** When homer2 replaces homer, no one
   knows until Homer tells someone and they vouch for homer2.

## Nerdster vs. Hablo

- **The Nerdster lets you live in a bogus world.** Claim Tom's delegate key, and from your PoV you said
  everything Tom said. That's fine: it's all public.
- **Hablo can't allow living in a bogus world.** Claiming Tom's keys must not show Tom's data to you or to those who trust you.
  A false claim may hide data, but must never reveal any.

## Maintaining the network

- We expect people to maintain their network: clear a replaced key and vouch for the new one, and block bad
  actors. The Nerdster's conflict notifications help them see when that's needed, though not in every case.
- Once people have repaired the network (everyone who vouched for the compromised key has cleared it), that key
  can't see data it isn't supposed to. The known exceptions are under S1 in [security_holes.md](security_holes.md).

## Rules

1. **A card belongs to the identity key it was saved under.**
2. **You see Lisa's card if you are reachable in Lisa's graph**, and the fields whose level (permissive,
   standard, strict) you meet. Vouches for homer don't count as vouches for homer2.
3. **A replaced key can't see anyone else's card.** For Lisa's card, homer is replaced once homer2 says so
   and Lisa's network trusts homer2 (at the standard level).
4. **homer2 is offered a copy of homer's card**, to save as his own, if he has no card and could see every
   field of homer's card under rule 2.

## When a key is lost or stolen

1. In the phone app, Homer creates homer2, signs his valid old statements again, and replaces homer.
2. He signs in to Hablo, which creates a new delegate key.
3. His friends **clear homer and vouch for homer2**.
4. He saves his card: the old one, if offered, or a new one.

Step 3 needs both. If Lisa still vouches for homer, and homer2 is farther from her, a thief can use homer to
block or replace homer2, and keep seeing her card.

## How a card is stored

Each save is one signed statement in Firestore, at `streams/{delegateToken}_{identityToken}/statements/`. The latest
is the card.

```json
{
  "statement": "com.hablotengo.contact",
  "time": "<ISO8601>",
  "I": "<delegate public key>",
  "set": "contact",
  "with": {
    "verifiedIdentity": "<identity token>",
    "blob": {
      "name": "Alice",
      "notes": "Call after 6pm",
      "defaultStrictness": "standard",
      "entries": [{ "tech": "phone", "value": "+1-555-0100", "visibility": "strict", "preferred": true }]
    }
  },
  "previous": "<token of the previous statement>",
  "signature": "<signed by the delegate key>"
}
```

To save under an identity, you must be signed in as it. Cards can't be read or written directly in Firestore, only
through the cloud functions. Signing in is described in [auth2.md](auth2.md).

## Design

`functions/card_access.js` is the only place that decides access. `getBatchContacts` and `export` use it.

- `cardOf(identity)`: latest statement saved under that identity, honoring `revokeAt`.
- `access(owner)`: the viewer's distance and path count, or null.
  1. Build the owner's graph. Note the keys replaced by a key trusted at the standard level.
  2. If the viewer is one of them, null.
  3. Build it again without `replace` statements and without anything replaced keys say. Answer from that.
- `filter(card, access)`: the fields the viewer may see. The name always shows; notes follow the card's default level.
- `suggestedCard()`: rule 4. For the signed-in identity only.

Each graph must use only statements fetched for it, not everything fetched for the request.

A vouch can name the server that has someone's statements, so a stranger can name their own. Statements from
any server but ONE-OF-US.NET must have good signatures. Only statements from the key's home are used, which the key
itself names in its first statement. See "The fix" in [security_holes.md](security_holes.md).

Signing in says where your own home is: the identity is a bare key, meaning ONE-OF-US.NET, or `{key, url}`. The address isn't
signed, so it's treated like one in a vouch.

`export` takes one stream per request: your own, or one you have access to
with no hidden fields in any statement, signed by a delegate key that isn't revoked.
Delete account deletes only the signed-in key's streams.

A Simpsons identity can read without signing, can't write without signing, and sees only Simpsons cards.

## Tests

**Why:** this data is private, so a mistake here is a leak. Most rules are about what must *not* be shown, and
nobody notices when those break.

**How:**

- **In memory**, `functions/test/access.test.js`: every scenario below, run through the real `getBatchContacts`,
  `export` and `deleteAccount`, with only the identity network and Firestore faked. No emulators, so it
  runs in seconds. Each scenario is a test named after its number and situation.
- **For a known bug**, the test is written first and must fail before the fix.
- **On the emulators**: T1 from start to finish, with real signatures and a real Firestore, to catch what the fakes
  hide: `functions/test/lost_phone.test.js`.
- **In the app**: the offer of the old card and identity notifications, `test/old_card_offer_test.dart`. Saving a card,
  in Chrome against the emulators, `lib/dev/contact_write_test.dart`.
- **JS vs Dart**: the trust code exists in both languages. The same network must give the same graph in each:
  `test/trust_js_vs_dart_test.dart`, with 100 random networks.
- The fakes drop overridden statements, as ONE-OF-US.NET's server does when asked for `distinct`, and send home
  statements only when asked. So one more test checks that Hablo asks for both.

`bin/run_all_tests.sh` runs them all.

Homer and Lisa vouch for each other, and homer has a card, unless noted.

### Replacing a key works

Why: people lose phones, and must be able to recover.

| # | Situation | Expected |
|---|---|---|
| T1 | Lost phone, all four steps | Lisa sees homer2's card; homer2 sees hers |
| T2 | homer2 replaces homer, nobody vouches for homer2 | Sees no cards, offered nothing |
| T3 | Lisa vouches for homer2, who has no card | Sees Lisa's card, offered the old one; Lisa sees no card for homer2 |
| T19 | homer2 deletes his account | homer's card untouched |

### A stolen key stops working

Why: otherwise replacing a key protects nobody.

| # | Situation | Expected |
|---|---|---|
| T4 | Lisa vouches for homer2; homer signs in | Denied Lisa's card and homer2's; sees his own |
| T5 | Only Marge, whom Lisa vouches for, vouches for homer2; homer signs in | Same as T4 |
| T6 | Lisa clears homer, no replacement | homer denied |
| T7 | homer2 has a card; a thief saves one as homer | homer2's card unaffected |
| T8 | homer2 accepted; someone only homer vouched for signs in | Denied Lisa's card |
| T20 | Lisa vouches for homer, Marge for homer2; the thief makes homer block or replace homer2 | Thief keeps access, homer2 denied |
| T21 | Then Lisa clears homer | homer denied, homer2 sees her card |
| T22 | Lisa vouches for both, and each replaces the other | The last vouched for wins, until she clears one |
| T23 | The thief clears homer's vouches | Who sees Lisa's card doesn't change; homer2 isn't offered the old card |
| T24 | Random networks: everyone who vouched for homer clears it; the thief signs anything with homer and his own keys | Neither homer nor the thief's keys see anyone else's card |

T20 shows a limit, not a goal: until Lisa clears homer, nobody can tell which key is the thief's.

T22 is how the shared trust algorithm works, in the Nerdster too. Ignoring both keys instead would let a thief always
cut off homer2. The reasoning is in the Nerdster's `doc/trust_algorithm.md`, under "Replace Statements".

### A false claim reveals nothing

Why: anyone can claim anything, and we can't tell who the liar is.

| # | Situation | Expected |
|---|---|---|
| T9 | A stranger replaces Tom and claims his delegate key | Sees and is offered nothing |
| T10 | You trust the liar; Tom doesn't know you | You don't see Tom's card |
| T11 | Same, and the liar is in Tom's network | Same; the liar may be offered it |
| T12 | Liar at distance 3 with one path, plus separate vouches for Tom | Strict fields hidden |
| T13 | Lisa accepts the liar, then blocks him | Tom loses her card, then regains it |
| T14 | Someone only claims Tom's delegate key | Tom's card still shows |
| T15 | Two people replace Tom; one is in his network | Only that one may be offered his card |
| T25 | A stranger's vouch for Lisa names his own server, which forges her statements, or leaves out her clear, her home statement, or everything | Denied, or refused if forged |
| T28 | Marge clears the thief; an accomplice in Lisa's network names a server with Marge's old statements | The thief is denied Lisa's card |
| T32 | Marge blocks the thief; an accomplice names a server that has nothing | Same |

T25 and T28 are each run for someone from before home statements, at ONE-OF-US.NET, and at another server. T32 isn't run
for another server, as that's a known hole.

### Someone whose home is another server

Why: ONE-OF-US.NET isn't meant to be special.

| # | Situation | Expected |
|---|---|---|
| T29 | Marge's home is another server | She and Lisa see each other's cards |
| T30 | She also has a delegate statement at ONE-OF-US.NET | Ignored |
| T31 | Her key names two homes | An error that says so |
| T33 | homer is at ONE-OF-US.NET, homer2 at another server | homer2 is offered homer's card and sees Lisa's; homer denied |
| T34 | She deletes her account | Her cards are gone; her identity statements aren't touched |
| T35 | She signs in without saying where her home is, and deletes her account | An error: nothing was deleted |

### Every way in follows the same rules

Why: `export` is a second way to read cards, and demo identities need no signature.

| # | Situation | Expected |
|---|---|---|
| T16 | Viewer at distance 3 with one path, strict field | Hidden in the list; `export` refused |
| T17 | `export` of your own stream plus another's | Refused |
| T18 | Lisa (demo) asks for a real person's card | Denied |
| T27 | Notes, when the viewer doesn't meet the default level | Hidden; the name shows |
