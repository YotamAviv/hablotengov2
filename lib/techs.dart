import 'package:flutter/foundation.dart' show kIsWeb, defaultTargetPlatform, TargetPlatform;

/// A kind of contact entry. [key] is what's stored in `ContactEntry.tech`;
/// changing a key orphans every card that already uses it.
class Tech {
  final String key;
  final String label;
  final String hint;
  final Uri? Function(String value) link;
  const Tech(this.key, this.label, this.hint, this.link);
}

class TechGroup {
  final String title;
  final List<Tech> techs;
  const TechGroup(this.title, this.techs);
}

/// '@bart', 'u/bart', ' bart ' -> 'bart'
String _handle(String v) => v.trim().replaceFirst(RegExp(r'^(u/|@)'), '');

Uri? Function(String) _profile(String Function(String handle) url) =>
    (v) => Uri.tryParse(url(Uri.encodeComponent(_handle(v))));

Uri? _address(String v) {
  final encoded = Uri.encodeComponent(v);
  if (kIsWeb) return Uri.parse('https://maps.google.com/maps?q=$encoded');
  if (defaultTargetPlatform == TargetPlatform.iOS) return Uri.parse('https://maps.apple.com/?q=$encoded');
  return Uri.parse('geo:0,0?q=$encoded');
}

// '@bart@mastodon.social' -> https://mastodon.social/@bart
Uri? _mastodon(String v) {
  final m = RegExp(r'^@?([^@\s]+)@([^@\s]+)$').firstMatch(v.trim());
  return m == null ? null : Uri.parse('https://${m[2]}/@${m[1]}');
}

Uri? Function(String) _numeric(String Function(String id) url) =>
    (v) => RegExp(r'^\d+$').hasMatch(v.trim()) ? Uri.parse(url(v.trim())) : null;

Uri? _none(String v) => null;

const String _handleHint = '@handle or profile URL';

final List<TechGroup> techGroups = [
  TechGroup('Contact', [
    Tech('email', 'email', 'name@example.com', (v) => Uri.parse('mailto:${v.trim()}')),
    Tech('phone', 'phone', '+1 555 555 5555', (v) => Uri.parse('tel:${v.trim()}')),
    Tech('address', 'address', 'Street, city', _address),
    Tech('website', 'website', 'example.com',
        (v) => Uri.tryParse(v.trim().contains('://') ? v.trim() : 'https://${v.trim()}')),
    Tech('fax', 'fax', '', _none),
    Tech('home wifi', 'home wifi', 'network / password', _none),
  ]),
  TechGroup('Messaging', [
    Tech('signal', 'Signal', 'phone or username', (v) => Uri.parse('https://signal.me/#p/${v.trim()}')),
    Tech('whatsapp', 'WhatsApp', 'phone', (v) => Uri.parse('https://wa.me/${v.replaceAll(RegExp(r'\D'), '')}')),
    Tech('telegram', 'Telegram', '@username', _profile((h) => 'https://t.me/$h')),
    Tech('discord', 'Discord', 'username', _none),
  ]),
  TechGroup('Social', [
    Tech('facebook', 'Facebook', 'username or profile URL', _profile((h) => 'https://www.facebook.com/$h')),
    Tech('instagram', 'Instagram', _handleHint, _profile((h) => 'https://instagram.com/$h')),
    Tech('x', 'X (Twitter)', _handleHint, _profile((h) => 'https://x.com/$h')),
    Tech('tiktok', 'TikTok', _handleHint, _profile((h) => 'https://tiktok.com/@$h')),
    Tech('youtube', 'YouTube', _handleHint, _profile((h) => 'https://www.youtube.com/@$h')),
    Tech('threads', 'Threads', _handleHint, _profile((h) => 'https://www.threads.com/@$h')),
    Tech('bluesky', 'Bluesky', 'name.bsky.social', _profile((h) => 'https://bsky.app/profile/$h')),
    Tech('mastodon', 'Mastodon', '@name@server', _mastodon),
    Tech('snapchat', 'Snapchat', 'username', _profile((h) => 'https://www.snapchat.com/add/$h')),
    Tech('pinterest', 'Pinterest', 'username', _profile((h) => 'https://www.pinterest.com/$h')),
    Tech('tumblr', 'Tumblr', 'username', _profile((h) => 'https://$h.tumblr.com')),
    Tech('nostr', 'Nostr', 'npub...', _profile((h) => 'https://njump.me/$h')),
  ]),
  // Places where the link lands on the person's comments/posts, not just a bio.
  // NYT, WSJ, WaPo have no public per-commenter page, so they can't be here.
  TechGroup('Comments & writing', [
    Tech('reddit', 'Reddit', 'u/username', _profile((h) => 'https://www.reddit.com/user/$h')),
    Tech('disqus', 'Disqus', 'username (disqus.com/by/...)', _profile((h) => 'https://disqus.com/by/$h/')),
    Tech('hacker news', 'Hacker News', 'username', _profile((h) => 'https://news.ycombinator.com/threads?id=$h')),
    Tech('substack', 'Substack', '@handle', _profile((h) => 'https://substack.com/@$h')),
    Tech('medium', 'Medium', '@handle', _profile((h) => 'https://medium.com/@$h')),
    Tech('wikipedia', 'Wikipedia', 'username', _profile((h) => 'https://en.wikipedia.org/wiki/Special:Contributions/$h')),
    Tech('quora', 'Quora', 'First-Last (quora.com/profile/...)', _profile((h) => 'https://www.quora.com/profile/$h')),
    Tech('daily kos', 'Daily Kos', 'username', _profile((h) => 'https://www.dailykos.com/user/$h/comments')),
    Tech('seeking alpha', 'Seeking Alpha', 'profile URL', _none),
  ]),
  TechGroup('Reviews & taste', [
    Tech('goodreads', 'Goodreads', 'user ID or profile URL', _numeric((id) => 'https://www.goodreads.com/user/show/$id')),
    Tech('letterboxd', 'Letterboxd', 'username', _profile((h) => 'https://letterboxd.com/$h/')),
    Tech('imdb', 'IMDb', 'ur1234567 or profile URL', (v) => RegExp(r'^ur\d+$').hasMatch(v.trim())
        ? Uri.parse('https://www.imdb.com/user/${v.trim()}/reviews')
        : null),
    Tech('amazon reviews', 'Amazon reviews', 'profile URL', _none),
    Tech('yelp', 'Yelp', 'profile URL', _none),
    Tech('tripadvisor', 'Tripadvisor', 'username', _profile((h) => 'https://www.tripadvisor.com/Profile/$h')),
    Tech('untappd', 'Untappd', 'username', _profile((h) => 'https://untappd.com/user/$h')),
    Tech('discogs', 'Discogs', 'username', _profile((h) => 'https://www.discogs.com/user/$h')),
  ]),
  TechGroup('Music, video & photos', [
    Tech('spotify', 'Spotify', 'username', _profile((h) => 'https://open.spotify.com/user/$h')),
    Tech('soundcloud', 'SoundCloud', 'username', _profile((h) => 'https://soundcloud.com/$h')),
    Tech('bandcamp', 'Bandcamp', 'username', _profile((h) => 'https://$h.bandcamp.com')),
    Tech('twitch', 'Twitch', 'username', _profile((h) => 'https://www.twitch.tv/$h')),
    Tech('vimeo', 'Vimeo', 'username', _profile((h) => 'https://vimeo.com/$h')),
    Tech('flickr', 'Flickr', 'username', _profile((h) => 'https://www.flickr.com/people/$h')),
  ]),
  TechGroup('Games & sports', [
    Tech('steam', 'Steam', 'custom URL name', _profile((h) => 'https://steamcommunity.com/id/$h')),
    Tech('chess.com', 'Chess.com', 'username', _profile((h) => 'https://www.chess.com/member/$h')),
    Tech('lichess', 'Lichess', 'username', _profile((h) => 'https://lichess.org/@/$h')),
    Tech('strava', 'Strava', 'athlete ID or profile URL', _numeric((id) => 'https://www.strava.com/athletes/$id')),
  ]),
  TechGroup('Work & code', [
    Tech('linkedin', 'LinkedIn', 'linkedin.com/in/...', _profile((h) => 'https://www.linkedin.com/in/$h')),
    Tech('github', 'GitHub', 'username', _profile((h) => 'https://github.com/$h')),
    Tech('gitlab', 'GitLab', 'username', _profile((h) => 'https://gitlab.com/$h')),
    Tech('stack overflow', 'Stack Overflow', 'user ID or profile URL', _numeric((id) => 'https://stackoverflow.com/users/$id')),
    Tech('kaggle', 'Kaggle', 'username', _profile((h) => 'https://www.kaggle.com/$h')),
    Tech('orcid', 'ORCID', '0000-0000-0000-0000', _profile((h) => 'https://orcid.org/$h')),
    Tech('google scholar', 'Google Scholar', 'profile URL', _none),
    Tech('product hunt', 'Product Hunt', '@handle', _profile((h) => 'https://www.producthunt.com/@$h')),
    Tech('behance', 'Behance', 'username', _profile((h) => 'https://www.behance.net/$h')),
    Tech('dribbble', 'Dribbble', 'username', _profile((h) => 'https://dribbble.com/$h')),
    Tech('keybase', 'Keybase', 'username', _profile((h) => 'https://keybase.io/$h')),
  ]),
  TechGroup('Pay & support', [
    Tech('venmo', 'Venmo', '@username', _profile((h) => 'https://venmo.com/u/$h')),
    Tech('paypal', 'PayPal', 'paypal.me name', _profile((h) => 'https://paypal.me/$h')),
    Tech('cash app', 'Cash App', r'$cashtag', (v) => Uri.parse('https://cash.app/\$${Uri.encodeComponent(v.trim().replaceFirst(r'$', ''))}')),
    Tech('patreon', 'Patreon', 'username', _profile((h) => 'https://www.patreon.com/$h')),
    Tech('ko-fi', 'Ko-fi', 'username', _profile((h) => 'https://ko-fi.com/$h')),
    Tech('etsy', 'Etsy', 'shop name', _profile((h) => 'https://www.etsy.com/shop/$h')),
    Tech('ebay', 'eBay', 'username', _profile((h) => 'https://www.ebay.com/usr/$h')),
  ]),
];

final Map<String, Tech> _byKey = {
  for (final g in techGroups) for (final t in g.techs) t.key: t,
};

Tech? techFor(String key) => _byKey[key.toLowerCase()];

String techLabel(String key) => techFor(key)?.label ?? key;

/// A pasted URL is always honored, for any tech, including custom ones.
Uri? entryUri(String tech, String value) {
  final v = value.trim();
  if (v.isEmpty) return null;
  if (v.startsWith('http://') || v.startsWith('https://')) return Uri.tryParse(v);
  // 'linkedin.com/in/bart' pasted without a scheme would otherwise become the handle.
  if (RegExp(r'^[\w.-]+\.[a-z]{2,}/\S*$').hasMatch(v)) return Uri.tryParse('https://$v');
  return techFor(tech)?.link(v);
}
