# VERBUM — Final Audit

Generated 2027-01-01. Validation: `node scripts/validate.js` — ALL CHECKS PASSED.

## Scripture (real datasets, redistribution-permitting licences only)
| Lang | Translation | Licence | Books | Chapters | Verses (non-empty) | Empty slots |
|---|---|---|---|---|---|---|
| fa | ترجمه قدیم (Old Persian Version) (`pes_pbs`) | Public Domain | 66 | 1189 | 31088 | 3 |
| en | World English Bible (`ENGWEBP`) | Public Domain | 66 | 1189 | 31098 | 5 |
| hy | 1853 Western Armenian New Testament (`ArmWestern`) | Public Domain | 27 | 260 | 7947 | 10 |
| ar | الكتاب المقدس باللغة العربية، فان دايك (Arabic Van Dyck Bible) (`arb_vdv`) | Public Domain | 66 | 1189 | 31104 | 0 |
| tr | Open Basic Turkish New Testament (`tur_obt`) | CC BY-SA 4.0 | 27 | 260 | 7896 | 60 |
| syc | Syriac Peshitta New Testament (BFBS 1905) (`Peshitta`) | Public Domain | 27 | 260 | 7956 | 1 |

Full 66-book coverage: fa, en, ar. NT-only (27 books), honestly labelled: hy (1853 Western Armenian), tr (Open Basic Turkish, CC BY-SA 4.0 — attribution + share-alike must travel with redistribution), syc (Classical Syriac Peshitta NT, BFBS 1905 — not modern Assyrian Neo-Aramaic; the Assyrian aii text is CC BY-NC-ND and was excluded). Empty slots are verses merged/omitted in the source, kept as "" so numbering never shifts; the random engine draws uniformly over non-empty verses only. Excluded translations and reasons: bible/registry.json.

## Artworks
34 artworks downloaded and verified (JPEG, sha256 in manifest): 4 Wikimedia Commons Public Domain, 30 Met Open Access CC0. Titles/artists/sources: reports/ARTWORK_CATALOG.csv; licence evidence: reports/ARTWORK_LICENSES.csv. Rejected/unavailable: several famous works had no PD/CC0 candidate ≥900px on Commons before its API rate-limited (429); set completed via Met. No CC BY/BY-SA/NC works used.

## Fonts
18 local woff2 (Vazirmatn, Noto Naskh Arabic, Noto Serif Armenian, Noto Sans Syriac, Cormorant Garamond, Inter), all OFL 1.1 — fonts/LICENSES.md.

## Runtime / network
Zero external runtime requests (grep audit: reports/NETWORK_AUDIT.json). CSP `default-src 'self'`. Service worker precaches shell+fonts, cache-first bible/artworks → offline after first load. No trackers, no analytics.

## Size
Total project 39.1 MB (bible JSON ~21 MB, artworks ~19 MB, fonts ~0.6 MB). Per-language bible JSON loads on demand only.

## Not claimed
Lighthouse/Playwright not run in this environment; visual browser pass still recommended. See KNOWN_LIMITATIONS.md.


## API mode update (2027-01-01)
Live museum/library APIs added at owner request; zero-external design retired, local fallback kept. See `reports/API_MODE.md`.
