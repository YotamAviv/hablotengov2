# Hablo social upgrade

## Goal

HabloTengo becomes the bridge between our decentralized identity network and the
platforms that will never join it. Find someone once (e.g. a Nerdster post), follow their
identity key to their Hablo card, and from there to their presence elsewhere: X posts,
Facebook, LinkedIn, Reddit comments, Goodreads reviews, ...

Flow: Nerdster post → author's identity key → `hablotengo.com/app?target=<token>` → card →
one tap per platform, landing on the person's posts/comments where the platform allows it.

## Goals

- [x] Catalog of platforms with a link builder per platform (`lib/techs.dart`).
      A user types a handle (`@bart`, `u/bart`, `@bart@mastodon.social`) or pastes a URL;
      Hablo formats the link.
- [x] Include the long tail (Goodreads, Letterboxd, Disqus, Hacker News, Strava, ...).
- [x] "Add entry" picker: grouped, scrollable, searchable; typing a known name maps to its key.
- [x] Per-platform hint in the value field; display labels ("X (Twitter)", "LinkedIn").
- [x] hablotengo.com home page text reflects the bridge focus.
- [ ] Simpsons demo cards show social entries (needs golden export regenerated). Not yet.
- [ ] Icons per platform in the card view.

Decided:
- Nerdster → Hablo link stays as is: shown only when the author has a hablotengo.com
  delegate (`nerdster/lib/ui/dialogs/node_details.dart`).
- Link to the profile, not an activity/replies page, except where the comments page is the
  point (Hacker News, Daily Kos).

## Research: per-user comment pages

What makes a platform useful here is a public URL listing one person's posts/comments.

| Platform | Public per-user page? | URL we build |
|---|---|---|
| NYTimes | No. Comments are tied to the account but there is no public commenter page. | — |
| WSJ | No. Subscriber-only comments, no per-commenter page. | — |
| Washington Post, most papers on Coral/OpenWeb | No. | — |
| Disqus (used by many smaller news sites/blogs) | Yes, unless the user made it private. Cross-site history. | `disqus.com/by/<user>/` |
| Reddit | Yes | `reddit.com/user/<user>` |
| Hacker News | Yes, comments specifically | `news.ycombinator.com/threads?id=<user>` |
| Daily Kos | Yes, comments specifically | `dailykos.com/user/<user>/comments` |
| Wikipedia | Yes, edits | `Special:Contributions/<user>` |
| Seeking Alpha | Yes, but by numeric ID | pasted URL |
| X | Yes; `/with_replies` shows replies too | `x.com/<handle>` |
| LinkedIn | Activity page exists but needs login | `linkedin.com/in/<slug>` (activity: `/recent-activity/all/`) |
| Facebook, Instagram, TikTok, Threads, YouTube | Profile only | profile URL |
| Substack, Medium | Profile includes notes/responses | `substack.com/@<h>`, `medium.com/@<h>` |
| Goodreads, Stack Overflow, Strava | Profile by numeric ID | numeric ID → URL; otherwise paste URL |
| IMDb | Reviews by user ID (`ur…`) | `imdb.com/user/<id>/reviews` |
| Amazon reviews, Yelp, Google Scholar | Opaque IDs | paste URL |

Most-used in the US (Pew): YouTube, Facebook, Instagram, then TikTok, Reddit, Snapchat, X,
Pinterest, LinkedIn.

Bottom line on news sites: the big papers don't expose a commenter's history, so there's
nothing to link to. Disqus is the exception and covers many smaller outlets.

## Design notes

- `ContactEntry.tech` stores the catalog key (`'x'`, `'hacker news'`, ...). Existing keys
  (`email`, `phone`, `address`, `signal`, `whatsapp`, `instagram`, `tiktok`, `fax`,
  `home wifi`) are unchanged, so existing cards keep working.
- Unknown/custom techs still work; they link only if the value is a URL.
- A pasted URL always wins over the handle builder, with or without `https://`.

## Log

- 2026-12-03: catalog (67 platforms in 9 groups), searchable grouped picker, home page text.
