# VERBUM — The Eternal Gallery

A living museum: one random verse (uniform over the full verified local dataset) and one independently random historical Christian artwork, full-screen, with a translucent scripture card. Six local languages, offline fallback after first load.

## Live API mode (owner-requested, 2027-01-01)

Images and books now also arrive live, so new material needs no uploads:

- **Images** (public domain / CC0 only, attribution + license shown, rotating sources, era-filterable): The Met Collection API, Wikimedia Commons, Openverse, Art Institute of Chicago, Cleveland Museum Open Access. Bundled 34 local artworks remain the instant placeholder and offline/error fallback.
- **Era time-travel**: slider for Early Christian / Byzantine / Medieval / Gothic / Renaissance / Baroque / Modern, filtering live + local artworks.
- **Library panel** (L): searchable, paginated Christian books — Bible translations (helloao, 1,500+ translations incl. apocrypha where present; bible-api.com), apocrypha/deuterocanon, church fathers, Augustine & Aquinas, classics (Kempis, Dante, Milton, Bunyan), hymnals, catechisms, commentaries, theology, church history, devotion, missions — via Project Gutenberg (Gutendex), Internet Archive and Open Library. Translation entries can read a live random verse.
- **Read aloud** (S): Web Speech API in the selected language (fa-IR, en, ar, hy, tr; Syriac falls back to any matching voice), tap again to stop.
- **Time + weather theme**: dawn/day/golden/night from the local clock, rain/snow/cloud/clear from Open-Meteo (device position only if already granted; otherwise Tehran fallback).

This replaces the earlier zero-external-request design at the owner's explicit request; CSP now allows only the listed API/image hosts. Service worker: network-first for API JSON, cache-first for images and local data.

Run: `python3 -m http.server 8000` then open http://localhost:8000
Validate: `node scripts/validate.js`
Reports: `reports/FINAL_AUDIT.md`, `reports/API_MODE.md`

- **Original text first**: every verse shows the original language above the
  selected translation — Hebrew (Westminster Leningrad Codex, `hbo_wlc`,
  public domain) for the Old Testament, Greek (Tischendorf NT, `grc_tis`,
  public domain) for the New Testament — fetched live from the helloao Bible
  API and labelled with its source. If the fetch fails, the translation is
  shown alone with a note; original text is never fabricated. Read-aloud
  still reads the translation.
- **Fresh on every refresh**: no verse is restored from the URL or storage;
  each load (and back/forward-cache restore) draws a new random verse and
  artwork. Only the language preference is remembered.
- **Top bar + card**: language and time/weather theme live in a readable
  top bar inset below the notch/status bar (safe-area aware); the verse
  card is narrow and highly transparent so the artwork shows through it.
