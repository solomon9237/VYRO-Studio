# VYRO Studio: requirements, architecture and plan

## 1. What the brief asks for

A free, multi-track video editor that runs in the browser: import, timeline, text, effects, transitions, keyframes, MP4 export and saved projects. No subscription, watermark, paid API or required server.

Three requirements shape everything else:

| Requirement | Consequence |
| --- | --- |
| Private files never leave the device without consent | All decoding, drawing and encoding happens in the browser |
| Free to operate | A static site with no backend. Free hosting is enough |
| No fake controls | A tool that is not built says so in its panel. Export progress will come from real encoder events |

## 2. Recommended architecture

```
 UI (React)  ──actions──▶  Editor store  ──▶  Project document (plain JSON)
     ▲                     undo / redo             │
     └──────── subscribe ──────────┘               ├──▶ IndexedDB (autosave)
                                                   ▼
                          drawFrame(project, time)  ◀── media engine
                              │              │
                        preview canvas   export encoder (Phase 6)
```

**The project is a document.** `types/project.ts` describes it as plain JSON. Media is referenced by id, and originals are never modified, so every edit can be undone and nothing is re-encoded until export.

**One drawing function.** `engine/compositor.ts` turns a project and a time into pixels. Preview and export both call it, so the export matches the preview.

**Whole-number time.** Time is stored as ticks, 600 per second. That divides evenly by 24, 25, 30 and 60 fps, so clips do not drift through rounding.

**Edits are pure functions.** `core/operations.ts` takes a project and returns a new one. That makes undo cheap and lets rules such as "clips on a track never overlap" be tested without a browser.

**Playback bypasses React.** The playhead changes up to 60 times a second, so the canvas, timecode and playhead subscribe to it directly.

### How media works

- **Import** opens each file in the browser, reads its size and length, makes a thumbnail, then keeps a copy in IndexedDB. The project stores only facts about the file.
- **Preview** plays files through the browser's own video and audio elements. They are pooled, opened 1.5 seconds before they are needed, and corrected if they drift more than 0.2 seconds from the playhead.
- **Deleting a file** edits the project, so undo works. The stored copy is cleared at a later start-up, once no project uses it.
- **A file missing from the device** keeps its clips. Choosing the file again reconnects them.
- **Animated GIFs** are treated as still images.

### How dragging works

- Every step of a drag is worked out from the project as it was when the drag began. Clips it passes over are never changed, and the whole drag is one undo step.
- A clip dropped where it does not fit settles in the nearest free space. Clips never overlap on a track.
- On touch, tapping selects a clip and only a selected clip can be dragged, so swiping still scrolls the timeline.

### How picture and sound tools work

- **Speed, trim, split and reverse** all go through `sourceAt` in `core/source.ts`, which says which moment of the file belongs at a moment of the project. Export will use the same function.
- **Volume and fades** go through `gainAt` in the same file. The preview applies it with Web Audio, because iPhones ignore an element's own volume.
- **Colour** runs in a WebGL shader, because Safari does not support the canvas `filter` property.
- **Waveforms** are measured once in the background and stored. Files over 200 MB have none, since measuring needs the whole file in memory.

### How transitions, text and movement work

- **A transition** belongs to the second of two touching clips, and half of it falls on either side of the cut. Where a file has no more picture to give, its first or last one is held. Sound changes at the cut.
- **Keyframes** store the whole position at a moment, counted from the start of the clip. They move with the clip, and trimming does not shift them.
- **Captions** are text clips marked as captions, so they share a track and a look. Automatic speech recognition is left for after launch, because it needs a large model download.
- **Fonts** are served with the app, so text looks the same on every device. Fira Sans, Montserrat, Anton and Gelasio include Yoruba letters and ₦. In the other fonts, those characters come from Fira Sans.
- **Emoji** stickers are drawn by the device, so they look a little different on each.

### One change to the brief: export engine

The brief names FFmpeg.wasm as the export engine. The recommendation is **WebCodecs first, with FFmpeg.wasm as the fallback**. WebCodecs uses the encoder built into the browser, often hardware-accelerated. FFmpeg.wasm encodes on the CPU inside WebAssembly, which is much slower and limited in memory. Phase 6 should measure both on a real phone before this is final.

## 3. Folder structure

```
.github/workflows/build.yml   Test, build and deploy
docs/ARCHITECTURE.md          This document
public/logo.svg               Logo and browser icon
tests/core.test.ts            Editing rules, time, undo, project checks
src/
  main.tsx, App.tsx           Start-up and the two layouts
  index.css                   Theme colours and fonts
  assets/fonts/               Fonts served with the app (SIL Open Font License, see FONTS.md)
  types/project.ts            The saved project format
  core/                       Pure logic, no browser or React
    time.ts                   Ticks, frames, timecode
    project.ts                Create and validate projects, format presets
    operations.ts             Every edit
    snapping.ts               Lines clips up with each other
    source.ts                 Which moment of a file a clip shows, and how loud it is
    visual.ts                 Keyframes, entrances and exits
    transitions.ts            Which clips touch, and when they overlap
    captions.ts               Reads SRT and VTT, cuts a script into captions
    fonts.ts                  Fonts for text on videos
  engine/                     Time and pixels
    compositor.ts             Draws a frame
    textLayout.ts             Line wrapping
    playback.ts               Clock, play, seek
    audio/                    Volume through Web Audio, waveform measuring
    effects/lookPass.ts       Colour, filters, blur, sharpen and vignette with WebGL
    effects/filters.ts        The filter recipes
    drawText.ts, stickers.ts  Text styles and word timing, sticker shapes
    media/probe.ts            Checks a file and makes its thumbnail
    media/mediaEngine.ts      Keeps video and sound in step with the playhead
  store/                      App state
    createStore.ts            Small store on React's useSyncExternalStore
    history.ts                Undo and redo
    editor.ts                 Project, selection, actions
    library.ts                Import, relink and restore files
    preferences.ts, ui.ts     Saved preferences, open panels
  storage/                    IndexedDB and autosave
  hooks/                      Shortcuts, screen size
  components/                 ui, layout, panels, preview, inspector, timeline, dialogs, onboarding
```

Later phases add `engine/export/` and `workers/`.

## 4. Libraries

| Library | Licence | Used for | Phase |
| --- | --- | --- | --- |
| React, React DOM | MIT | Interface | 1 |
| Vite, TypeScript | MIT, Apache-2.0 | Build and type checking | 1 |
| Tailwind CSS | MIT | Styling | 1 |
| Lucide | ISC | Icons | 1 |
| Mediabunny | MPL-2.0 | Reading and writing MP4, MOV and WebM through WebCodecs | 6 |
| @ffmpeg/ffmpeg with @ffmpeg/core | MIT wrapper, GPL core | Fallback for formats and browsers WebCodecs cannot handle | 6 |

State management and storage use browser and React features directly, so no library is needed. Supabase is left for an optional later phase.

Confirm each licence when it is installed. The FFmpeg core includes the GPL x264 encoder, which carries obligations for anyone distributing it.

## 5. Technical limits

| Limit | Effect | Plan |
| --- | --- | --- |
| FFmpeg.wasm input is capped at about 2 GB, and phones give a tab far less memory | Long or 4K files can fail | Read files in pieces through WebCodecs. Warn before import |
| Browser AAC audio encoding is missing in Firefox and on desktop Linux | Those browsers cannot make a standard MP4 alone | Encode audio with FFmpeg.wasm there |
| Multi-threaded FFmpeg.wasm needs special server headers | GitHub Pages cannot send them | Use the single-threaded core |
| Some MOV files (HEVC, ProRes) do not decode in every browser | Import can fail | Test each file on import and explain the problem |
| Browsers cannot play video backwards | A reversed clip is previewed by seeking frame by frame. 1080p gave about 6 pictures a second on a slow two-core test machine | Export will draw every frame in order, so it is unaffected. Reversed clips have no sound |
| 60 fps and many layers depend on the device | Preview can drop frames | Preview quality setting, already in place. Export is unaffected |
| Browsers may delete site data when storage is low | Projects could be lost | Request persistent storage and add project file backup in Phase 7 |
| Background tabs are slowed down | Long exports can stall | Encode in a Web Worker and ask the user to keep the tab open |
| Automatic captions need a speech model | Large download, slow on phones | Manual captions first. On-device recognition later, as an option |

## 6. Stages

| Phase | Delivers | Finished when |
| --- | --- | --- |
| **1. Architecture and interface** | Layouts, project format, undo, autosave, drawing engine, text clips, tracks, playback clock | **Built** |
| **2. Import and preview** | Media library, video, image and audio clips, thumbnails, clear errors | **Built.** Tested in desktop Chrome; still to confirm on real iPhone and Android devices |
| **3. Timeline editing** | Drag, trim, split, snapping, reorder tracks, drag from library | **Built.** Tested with mouse and simulated touch in desktop Chrome; still to confirm on real phones |
| **4. Video and audio tools** | Crop, speed, reverse, colour, volume, fades, waveforms, separating sound, joining split parts | **Built.** Pixels and sound levels measured in desktop Chrome; still to confirm on real phones |
| **5. Text, transitions, effects** | Seven fonts, text styling, captions, stickers, six transitions, eight filters, effects, animations, keyframes | **Built.** Drawing checked in desktop Chrome; still to confirm on real phones |
| 6. Export | MP4 at 720p and 1080p, 30 and 60 fps, real progress, time left, cancel | Exported files play on Android, iPhone and Windows |
| 7. Projects | Project list, create, reopen, duplicate, delete, backup file | A project survives a refresh, a crash and a move to another device |
| 8. Testing and speed | Browser tests, memory checks, slow-device tuning | No known data-loss bugs |

Text clips were brought forward from Phase 5 in a basic form. They exercise the timeline, properties, undo, saving and preview together before video adds decoding to the mix. Autosave was brought forward from Phase 7 for the same reason.
