# VERBUM — API mode (2027-01-01)

Owner explicitly requested live APIs so images/books no longer need uploading.
The previous zero-external-runtime guarantee is therefore retired; local
scripture datasets and 34 local artworks remain as offline fallback.

## Image APIs (PD/CC0 only, attribution + license displayed)
- The Met Collection API (CC0) — collectionapi.metmuseum.org
- Wikimedia Commons API (filtered to Public domain / CC0) — commons.wikimedia.org
- Openverse API (license=cc0,pdm) — api.openverse.org
- Art Institute of Chicago API (is_public_domain=true) — api.artic.edu
- Cleveland Museum Open Access API (cc0=1) — openaccess-api.clevelandart.org
Random source rotation, large query pools per era, random pagination/offsets.

## Book / scripture APIs
- helloao Bible API — available_translations.json (1,541 translations verified
  2027-01-01), books.json + chapter JSON per translation, apocryphal books
  included when the translation carries them.
- bible-api.com — /data translation list + verse fetch.
- Gutendex (Project Gutenberg), Internet Archive advancedsearch, Open Library
  search — categories: translations, apocrypha/deuterocanon, church fathers,
  Augustine & Aquinas, Christian classics, hymnals, catechisms, commentaries,
  theology, church history, devotion, missions. Searchable + paginated panel.

## Weather
- Open-Meteo forecast API; device geolocation only when permission is already
  granted, otherwise Tehran coordinates + local clock for the theme.

## Verification (curl, 2027-01-01)
- Met search 200 · Commons 200 · Cleveland 200 · helloao translations 200 ·
  helloao books/chapter 200 · bible-api.com 200 · Internet Archive 200 ·
  Open-Meteo 200.
- Openverse returned 429 (rate limit) from the build VM; the client rotates
  to other sources and falls back locally, and retries on later verses.
- Art Institute / Gutendex / Open Library connections were reset from the
  build VM (bot filtering); endpoints are the documented public APIs and the
  client degrades gracefully per-source. Browser-side behaviour should be
  confirmed on the live site.

## CSP / service worker
CSP connect-src/img-src allow only the hosts above. SW v2: network-first API
JSON with cache fallback, cache-first images + local bible/artworks.
