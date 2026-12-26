# VYRO Studio

A free video editor that runs in the browser. Files stay on your device.

**Status: Phase 5 of 8.** You can import videos, images and music, edit them on a multi-track timeline, and add text, captions, stickers, transitions, filters, effects and movement. MP4 export is Phase 6. See [the architecture and plan](docs/ARCHITECTURE.md).

## Run it

Needs Node.js 22.18 or newer.

```sh
npm install
npm run dev
```

| Command | Does |
| --- | --- |
| `npm run dev` | Starts the app with live reload |
| `npm test` | Tests the editing rules |
| `npm run build` | Checks types and builds to `dist/` |

## Put it online

1. In the repository, open **Settings**, then **Pages**, and set **Source** to **GitHub Actions**.
2. Open **Actions**, choose **Build and deploy**, and press **Run workflow**.

After that, every push to `main` updates the site.
