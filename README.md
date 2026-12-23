# feed-automation

Turn a campaign matrix (`.csv`) into a populated feed (`.xlsx`): map feed columns to matrix columns or `{macro}` values, add localizations, check labels, then download the finished feed. Runs entirely in the browser; nothing is uploaded.

```bash
npm install
npm run dev      # local dev server
npm run build    # production build in dist/
```

Deployed to GitHub Pages by `.github/workflows/deploy.yml` on every push to `main`.

## Hoxton path exporter (Chrome extension)

`public/hoxton-path-collector.zip` (also in `chrome-extension/`) is a small Chrome extension that saves the **name** and **:hoxton path** of every asset in a Content Library folder to a CSV. That CSV is what **IC image** (sidebar step 3) maps into the feed. The zip is also downloadable from the IC dialog in the app.

1. Unzip `hoxton-path-collector.zip` (folder `hoxton-path-collector`).
2. Chrome, then `chrome://extensions`, turn on **Developer mode**, **Load unpacked**, and choose that folder. Pin **Hoxton Path Exporter**.
3. In Hoxton open the **Content Library** and go into the folder with your images (subfolders are not included).
4. Click the extension, then **Save CSV**. Wait for "Saved N assets ...". If it reports assets it could not read, reload the page and run it again.
5. In the app: **IC image** card, drop the saved `hoxton_....csv`. Names are matched to the feed's image columns (`img...`, `logo...`), near matches are suggested, then **Map**.

The extension only runs on `hoxton.co` pages, makes no network requests, and needs the `activeTab` and `scripting` permissions.
