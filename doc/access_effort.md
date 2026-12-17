# Access: Work in Progress

Tracks the work to make Hablo do what [access.md](access.md) says.

1. [x] Agree on the rules
2. [x] Docs
3. [x] Code, with tests
4. [x] Tag all three repos as they were: `before-home-statements`. Commit.
5. [x] `bin/run_all_tests.sh` in all three repos
6. [x] Deploy, and check production after each step. 1-3 done 2026-12-16; 4 is step 8. The order matters:
   1. **Cloud functions** of ONE-OF-US.NET and karennet, before anything writes a home statement: the current ones would
      send it to apps that can't read it.
   2. **Demo data**, for the Nerdster, then Hablo. Marge and Luann now have two streams each, so their cards won't show
      with the new functions until this is done. It creates new keys, so commit the key files.
   3. **Hablo's and the Nerdster's cloud functions, then the web apps.** Hablo's new web app sends the identity as
      `{key, url}`, which its current functions reject. Hablo's `web/security.html` describes the new
      behavior, so not before the code.
7. [ ] Yotam checks that everything works for him
8. [ ] **Phone app**, to Google internal testing. `bin/build_release.sh` pushes a tag, and so the commits under it. It starts writing home statements. Check that new users work, and that
   their first statement is their home.
9. [ ] Delete this file

## Decided

- When homer and homer2 replace each other, the one reached first wins, in both apps, and it's reported as a conflict.
  Dart was changed to match JS. The reasoning is in the Nerdster's `doc/trust_algorithm.md`.
- Each identity key signs where its home is, as its first statement. See "The fix" in [security_holes.md](security_holes.md).
- Deferred: malformed cards and statements (D1, D2), the sign-in question on the phone (S2), and the Nerdster checking
  homes (S1).
- "Standard" differs: Hablo requires 2 paths at distance 4, the Nerdster's default at distance 3. Left as is.

## Code steps

1. [x] `oneofus_source.js`: distinct statements (B2). Same file in the Nerdster.
2. [x] `card_access.js`
3. [x] `getBatchContacts` (B1, B5, B6, B7, B9, B11, B12, B15, B16)
4. [x] `export`, in `read_auth.js` (B3, B4, B16)
5. [x] `deleteAccount` (B8)
6. [x] App: offer the old card, show identity notifications with a link to the Nerdster, fix B10
7. [x] Lost phone, end to end on the emulators
8. [x] JS-vs-Dart trust test (B14)

## Bugs

All fixed, and deployed 2026-12-16.

- B1. Replace Tom and state his delegate key, and you get his card. So do people who trust you.
- B2. `clear` is ignored.
- B3. `export` checks only the first stream requested, and returns all.
- B4. `export` ignores field levels.
- B5. A replaced key keeps its access.
- B6. Notes are never filtered. They should follow the card's default level. (The name always shows.)
- B7. Whether an old card shows depends on fetch order.
- B8. Delete account always fails (500). `oouCache` isn't passed.
- B9. Simpsons identities can see real people's cards, if vouched for.
- B10. The "Show hidden cards" setting is misdescribed. It means "their network doesn't reach you".
- B11. Claiming someone's Hablo delegate key can hide their card.
- B12. Someone holding homer can overwrite homer2's card.
- B14. `trust_fixture.json` has no statements, so the JS-vs-Dart test tests nothing.
- B15. Replace Tom, and the vouches for Tom can open strict fields to you.
- B16. Vouch for Lisa, naming your own server as where her statements are. It can say that she trusts you,
  and you get her whole card. No replacement or relationship needed.
- B17. Marge and Luann, whose home is karennet.net, have a second stream at ONE-OF-US.NET, since May 14, 2026. The demo data
  script always put Hablo delegate statements there. Only the demo characters are affected.
- B18. Hablo took everyone who signs in to be at ONE-OF-US.NET. Anyone else couldn't see cards, and their account couldn't be
  deleted.

## Not fixed

- Security holes, including denial of service: [security_holes.md](security_holes.md).

## Found in the Nerdster

- If you vouch for both homer and homer2, homer's blocks still count.
- FIXED: If you vouch for both and each replaces the other, both keys' vouches are ignored.
- If Tom's friends can't reach the liar replacing him, nobody is notified.
- DEFER: "Someone in your network vouches for a replaced key" is ignored for now; you aren't notified.
  Usually the person who vouched is, from their own PoV, as a replace conflict ("Trusted key homer is being
  replaced by homer2"). The exception: Lisa vouches for homer, Marge for homer2, and each key replaces
  the other. Then nobody is notified.
