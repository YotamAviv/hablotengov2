# Security Holes

Known ways to see what you shouldn't, act as someone else, or break things for others. It covers Hablo and what it
relies on: the phone app, ONE-OF-US.NET, and the shared trust algorithm. The Nerdster's own are at the end.

This list comes from one review (December 2026) of the code as it is now, not of what's deployed. It can't be complete.
**Tested** means reproduced in memory with Hablo's real request handlers. **Read** means found by reading the code,
and not tried.

The three kinds:

- **Code:** the design allows a fix; the code doesn't have it yet.
- **Design:** something is missing from the protocol.
- **Inherent:** comes with the idea that people decide whom to trust. The remedy is people: clear, block, vouch.

## Is the design sound?

Every statement is signed, so nobody can forge what someone else said. The holes below don't break that.

The one gap in the protocol is **where a key's statements are** (key federation). A vouch can say "Lisa's statements are
on this server". The vouch is signed, but by the person vouching, not by Lisa. So anyone can name a server for her:

- That server can't invent statements by Lisa, as long as whoever reads them checks signatures. Hablo's
  server didn't, which was a bug in the code, not in the design. Now it does.
- That server can show an **old version** of her statements, from before her latest clear. Each statement names the one
  before it (`previous`), so leaving one out of the middle can be detected. Leaving out the latest ones can't: what's
  left is a complete chain. See S1 and the fix below.
- Hablo doesn't check the chain. It asks for `distinct` statements, which leaves gaps on purpose. `checkPrevious`
  doesn't help, as the server being asked does the checking.
### The fix: each key signs where its home is

An identity key's first statement says where its statements are, signed by the key itself:

```json
{
  "statement": "net.one-of-us.home",
  "time": "<ISO8601>",
  "I": "<identity public key>",
  "home": { "url": "https://export.karennet.net" },
  "signature": "<signed by the identity key>"
}
```

- **Who writes it:** the phone app, just before a key's first real statement. So creating a key needs no connection. The
  stream itself shows whether it's been written, so there's nothing on the phone to keep in sync with it.
- **It's always first, and permanent.** The identity servers refuse one that isn't first or that names another
  server. An old version of a stream still has its first statement, so a server with an old copy shows that it isn't
  the key's home. To move to another home, replace the key.
- **A stream without one is at ONE-OF-US.NET**, and isn't believed from anywhere else. That covers keys from before this,
  without anyone having to sign anything again.
- **Who checks it:** Hablo's cloud functions. The URL in a vouch is only a hint; they use the statements from the key's home.
- **Who doesn't, yet:** the Nerdster. Its data is public, so it can wait.
- **Who never sees it:** servers leave it out unless asked (`home=true`), as older apps can't read it.

Later, when no old phone apps are left, the servers can require one at the start of each new stream.

## Seeing or doing what you shouldn't

| # | Hole | Kind | Checked | Possible fix |
|---|---|---|---|---|
| S1 | **A server that's behind.** Marge clears homer. Someone closer to Lisa vouches for Marge, naming a server that has Marge's statements from before that. For Lisa's network, the clear is gone, and a thief with homer can see Lisa's card again. Needs an accomplice in Lisa's network. **Fixed in Hablo's code, with two parts left:** (1) if Marge's home isn't ONE-OF-US.NET, the accomplice can name a server that has nothing from her, which hides her blocks. (2) A key's real home can still show an old version. | Design | Tested | See [The fix](#the-fix-each-key-signs-where-its-home-is). For (1), try every server that anyone names, not only the last one. Nobody but the demo characters has another home now. (2) is inherent: you choose your home, so you trust it with that. |
| S2 | **Sign-in link from an attacker.** The attacker starts signing in at the real hablotengo.com on their computer, and sends you that `keymeid://signin` link or QR code, or puts it behind a button on their own page. You have to open it from somewhere other than Hablo, which a careful person wouldn't do. But the link looks like any other, and the phone app isn't told where it came from. The app does check that the link's URL is on the link's domain, but here both are really Hablo's: it's the session that's the attacker's. If you already have a Hablo delegate key, the app goes ahead without asking if you meant to sign in. The attacker is signed in as you for a week, and has your delegate's private key. | Code (phone app) | Read | Always ask on the phone, naming the service: "Only continue if you just started this yourself." That helps, but people can still be talked into it. |
| S3 | **Old phone apps' sign-in (auth1).** Whoever saw the QR code can read the sign-in response, and its signature works for a week. A signature dated in the future works for longer than that. | Code | Date: tested. Rest: read | Drop auth1, and reject future dates. Delete responses once read. |
| S4 | **A stolen sign-in can't be canceled.** Someone who copies the keys from your browser can act as you until the sign-in expires, at most a week. Signing out only erases your copy. Replacing your identity key stops them from seeing others' cards. | Design | Read | A signed statement that ends earlier sign-ins. |
| S5 | **Captured requests.** A request's credential works for 60 seconds, for any request, including delete account. `export` has it in the URL, where logs and browser history keep it. | Code | Read | Sign what the request is for, and use POST. |
| S6 | **ONE-OF-US.NET is believed.** Hablo doesn't check signatures on what comes from there. Whoever controls that server could show anyone's card to anyone. | Code | Read | Check all signatures. It could still leave out the latest statements. |
| S7 | **Whoever runs Hablo can read every card.** Hablo's server stores the cards unencrypted. Anyone who breaks into that server, or into the Google account that runs it, can read them, too. | Design | Read | Encrypt each card for those who may see it. That's hard, as who may see it keeps changing. |
| S8 | **Hablo's server fetches any address named in a vouch or by whoever signs in**, including ones inside Google's network. Error messages could show a little of the response. | Code | Tested | Allow only https, and only public addresses. Don't send error details. |
| S9 | **Demo characters in real networks.** Anyone can act as Lisa Simpson for reading, but sees only Simpsons cards. Anyone holding her private key can also vouch. If you vouch for her, those people are in your network. The private keys aren't in the repo. | Code | Read | Ignore Simpsons keys in real people's networks. |

### Inherent

- **A stolen key sees what its owner could**, until the people who vouched for it clear it. They may not know that they need to.
- **What was seen can't be unseen.** Anyone who can see your card can copy or forward it.
- **One careless vouch lets people in.** If Tom, in your network, vouches for a stranger or for many fake people, they can
  reach your permissive fields, and standard ones within 3 degrees. Strict needs more than one path beyond 2 degrees, but
  someone with two friends in your network can get two paths.
- **The network is public.** Anyone can see who vouches for whom, and who uses Hablo. Only cards are private.

## Denial of service

### By someone in the network

These need to be in the network of someone you list, so it's known who did it, and blocking them works. The trouble is
finding out who it was: the first three make the whole contact list fail, with an error that doesn't always name anyone.

| # | Hole | Kind | Checked | Possible fix |
|---|---|---|---|---|
| D1 | **A malformed card** breaks the contact list of everyone who can see it. | Code | Tested | Deferred. Check cards when they're saved, and show a bad one as an error on that contact only. |
| D2 | **A malformed statement**, such as a `replace` with an unsupported `revokeAt`, or a key that names two homes, breaks the list for everyone whose network or contacts' networks include its author. | Code | Tested | Deferred. Reject it in ONE-OF-US.NET, and ignore it, with a notification, in the trust algorithm. |
| D3 | **A bad server named in a vouch** (down, slow, or with bad signatures) breaks the list in the same way. There's no time limit. | Code | Down: tested. Slow: read | A time limit. Report it on those contacts only. Never treat it as "no statements": that would hide clears and blocks. |
| D4 | **Vouching for many fake people** makes requests slow for everyone near. See D7. | Code | Read | Limit the size of the network, and say so when it's reached. |
| D5 | **Claiming to replace Tom.** Anyone Lisa's network trusts at standard level can do this. Tom loses Lisa's card until she blocks the liar or the people in between do. | Inherent | Tested | Lisa is notified. |
| D6 | **Blocking someone farther away.** Someone closer to Lisa than Tom is can cut Tom off. | Inherent | Tested | Lisa is notified only if someone's vouch for Tom was rejected. |

A thief holding homer can also clear his vouches, and block or replace homer2 where homer is reached first. And he can
publish a statement dated far in the future, after which Homer can't sign anything with homer. The remedy is the
same: replace the key, and have people clear homer.

### By anyone

| # | Hole | Kind | Checked | Possible fix |
|---|---|---|---|---|
| D7 | **Slow requests.** The work grows much faster than the network. With 20 vouches each, 50 people took 1.3 s, 100 took 9 s, and 150 took 27 s. Anyone can create 150 keys. This also limits honest use. It was the same before the rules were implemented. | Code | Tested | Limit the size. Compute each person's statements once, instead of once per contact and per degree. |
| D8 | **No limits on requests or storage.** Anyone with a key can write as many statements as they like, to Hablo and to ONE-OF-US.NET. That costs money. | Code | Read | Limits per key and per address. Keys are free, so per key isn't enough. |
| D9 | **Loose stream names.** Hablo checks only that a stream's name ends in your identity token, not that the rest is the key that signed. It seems harmless: you can't change or show up in anyone else's card. | Code | Read | Check the whole name. |
| D10 | **Servers going down.** If ONE-OF-US.NET is down, so is Hablo. | Design | Read | Keep a copy, but a stale copy misses clears. |

## The Nerdster

Its data is public, so it has nothing private to show. S2 applies: the attacker gets your Nerdster
delegate's private key, and can post as you until you revoke it. D5, D6 and D8 apply, too.

- **It doesn't check where a key's home is.** S1 applies, so it can show you an old version of what someone said. Deferred.
- **Signatures aren't checked by default** (`skipVerify` is on). A named server could show you things nobody
  said. You'd be living in a bogus world, but it wouldn't be your choice.
- **Its server fetches any address it's given**, for images and titles, without sign-in. Like S8.
- **It lets anyone write to sign-in sessions.** Someone who saw the QR code could answer it, signing you in as someone else.

These were read, not tried. The Nerdster wasn't reviewed as thoroughly as Hablo.
