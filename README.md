# feed-automation

Turn a campaign matrix (`.csv`) into a populated feed (`.xlsx`): map feed columns to matrix columns or `{macro}` values, add localizations, check labels, then download the finished feed. Runs entirely in the browser; nothing is uploaded.

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.
