# Access: Work in Progress

Tracks the work to make Hablo do what [access.md](access.md) says. Production stays as it is until it's done.

1. [x] Agree on the rules
2. [x] Docs
3. [ ] Code, with tests
4. [ ] Deploy, including the web pages. `web/security.html` describes the new behavior, so not before the code.
5. [ ] Delete this file

## Code steps

1. [ ] `oneofus_source.js`: distinct statements (B2). Same file in the Nerdster; copy it and run its tests.
2. [ ] `card_access.js`
3. [ ] `getBatchContacts` (B1, B5, B6, B7, B9, B11, B12, B15)
4. [ ] `export`, in `read_auth.js` (B3, B4)
5. [ ] `deleteAccount` (B8)
6. [ ] App: offer the old card, show identity conflicts with a link to the Nerdster, fix B10
7. [ ] Lost phone, end to end on the emulators
8. [ ] Repair the JS-vs-Dart trust test (B14)

## Bugs

- B1. Replace Tom and state his delegate key, and you get his card. So do people who trust you.
- B2. `clear` is ignored.
- B3. `export` checks only the first stream requested, and returns all.
- B4. `export` ignores field levels.
- B5. A replaced key keeps its access.
- B6. Notes are never filtered. They should follow the card's default level. (The name always shows.)
- B7. Whether an old card shows depends on fetch order.
- B8. Delete account always fails (500). `oouCache` isn't passed.
- B9. Simpsons identities can see real people's cards, if vouched for. Found by reading, not run.
- B10. The "Show hidden cards" setting is misdescribed. It means "their network doesn't reach you".
- B11. Claiming someone's Hablo delegate key can hide their card.
- B12. Someone holding homer can overwrite homer2's card.
- B14. `trust_fixture.json` has no statements, so the JS-vs-Dart test tests nothing.
- B15. Replace Tom, and the vouches for Tom can open strict fields to you.

## Found in the Nerdster

- If you vouch for both homer and homer2, homer's blocks still count.
- If you vouch for both and each replaces the other, both keys' vouches are ignored.
- If Tom's friends can't reach the liar replacing him, nobody is notified.
- DEFER: "Someone in your network vouches for a replaced key" is ignored for now; you aren't notified.
  Usually the person who vouched is, from their own PoV, as a replace conflict ("Trusted key homer is being
  replaced by homer2"). The exception: Lisa vouches for homer, Marge for homer2, and each key replaces
  the other. Then nobody is notified.
