# AGI/ASI Tracker (Static Site, v3)

This version embeds your log inside `index.html` so it works even when opened via `file://` (no local server needed).
It still loads `data/log.txt` when hosted and supports Upload.

## Use
- Just open `index.html` in your browser. If you host it (GitHub Pages, Netlify, Vercel static), the site will load `data/log.txt`.
- Click **Upload** to load a new `.txt` run.

## Structure
- `index.html` (embedded fallback + app shell)
- `app.js` (parser & renderer)
- `styles.css` (dark theme)
- `assets/favicon.svg`
- `data/log.txt` (same content as embedded; used when hosted)
