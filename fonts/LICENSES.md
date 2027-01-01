# Fonts in VERBUM

All fonts below were downloaded as WOFF2 subsets (latin, latin-ext, arabic,
armenian, syriac as applicable) from Google Fonts (`fonts.gstatic.com`, via the
`fonts.googleapis.com/css2` API) and are served locally from this folder — the
app makes **no external requests at runtime**. Each family is licensed under
the **SIL Open Font License 1.1 (OFL)**, which permits bundling and
redistribution with the software, provided the copyright notice and license
are included and the fonts are not sold by themselves. Full license text:
<https://openfontlicense.org/open-font-license-official-text/>

| Family | Used for | Weights declared in `fonts.css` | Source |
|---|---|---|---|
| Vazirmatn | Persian (fa) verse text | 400 / 500 / 600 | https://fonts.google.com/specimen/Vazirmatn |
| Noto Naskh Arabic | Arabic (ar) verse text, Persian fallback | 400 / 500 / 600 | https://fonts.google.com/noto/specimen/Noto+Naskh+Arabic |
| Noto Serif Armenian | Armenian (hy) verse text | 400 / 500 / 600 | https://fonts.google.com/noto/specimen/Noto+Serif+Armenian |
| Noto Sans Syriac | Syriac (syr) verse text | 400 / 600 | https://fonts.google.com/noto/specimen/Noto+Sans+Syriac |
| Cormorant Garamond | English / Turkish verse text, wordmark, artwork titles | 400 / 500 / 600 + italic 400 | https://fonts.google.com/specimen/Cormorant+Garamond |
| Inter | UI controls and labels | 400 / 500 / 600 | https://fonts.google.com/specimen/Inter |

Notes

- Google Fonts serves these families as **variable fonts**: one WOFF2 file per
  subset covers the whole weight range, so several `@font-face` rules in
  `fonts.css` point at the same file (named `…-400-…woff2`). That is expected;
  the browser picks the requested weight from the variable axis.
- 18 WOFF2 files, ~644 KB total. `unicode-range` is preserved from Google's
  CSS, so a visitor only downloads the subsets their language needs.
- Copyright holders: Vazirmatn — Saber Rastikerdar; Noto families — The Noto
  Project Authors (Google); Cormorant Garamond — Christian Thalmann (Catharsis
  Fonts); Inter — Rasmus Andersson. Reserved font names, where declared, are
  respected: the files are unmodified subsets as served by Google Fonts.
- Fallbacks if a font file is ever missing are declared in `styles.css`
  (Georgia/serif for Latin, Tahoma/sans for Persian, system sans for UI, etc.).
