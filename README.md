# VYRO Studio

A free video editor that runs in the browser. Files stay on your device.

**Status: Phase 8 of 8, first release.** You can import videos, images and music, edit them on a multi-track timeline, add text, captions, stickers, transitions, filters and effects, and export an MP4 at 720p or 1080p. Projects save themselves, and can be backed up to a file. What remains is testing on real phones. Templates and AI tools are planned for later. See [the architecture and plan](docs/ARCHITECTURE.md).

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
| `npm run e2e` | Tests the built app in real browsers. Run `npm run build` and `npx playwright install` first |
| `npm run build` | Checks types and builds to `dist/` |

## Put it online

1. In the repository, open **Settings**, then **Pages**, and set **Source** to **GitHub Actions**.
2. Open **Actions**, choose **Build and deploy**, and press **Run workflow**.

After that, every push to `main` updates the site.
