# Nuance — Synonym Nuance Helper

An interactive web application that explains the subtle differences in **connotation, formality, intensity, and subtext** between English near-synonyms (e.g., *cheap* vs. *affordable* vs. *inexpensive* vs. *economical*).

## Features

- **Curated Nuance Guide**: 28 synonym clusters covering 111 commonly confused near-synonyms across *Price & Money*, *Mind & Personality*, *Emotions & Mood*, *Communication*, *Appearance & Age*, and *Action & Work*.
- **Sentence Subtext Lab**: Swap synonyms live inside a single context sentence (click or press keys `1`–`4`) to see how what the listener hears shifts immediately.
- **Interactive 2D Nuance Map & Spectrums**: Plot words along each group's custom semantic lens, *Tone × Formality*, or *Intensity × Formality* with synced hover/click cards and horizontal spectrum strips.
- **Deep-Dive Cards & Matrix**: Phonetics, formality/intensity meters, best-use tips, subtle pitfalls, natural vs. awkward swaps, and common collocations.
- **Open Word Comparison Studio (`Compare Any`)**: Compare any 2–4 custom words side by side using curated cross-lookups plus live Free Dictionary API definitions and shared synonym overlap when online, and save custom rules of thumb.
- **Contextual Practice Quiz (`Test Your Ear`)**: Filter by topic, pick a round length, track streak & accuracy, and read clear explanations for each nuance choice.
- **Saved Notebook & Theme Support**: Bookmark groups and save custom notes in `localStorage` (with JSON export), plus light/dark archival themes.

## How to Run

No build step or package installation is required!

- **Direct open:** Double-click `index.html` in any modern browser.
- **Local server:** Serve this folder with any static server, e.g.:
  ```bash
  npx serve .
  ```
  or with Node/Python.
