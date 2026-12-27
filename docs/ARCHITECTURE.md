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
- Phones and computers have separate timelines over the same clip blocks, dragging and geometry. `TouchTimeline` keeps the playhead in the middle and slides the timeline under it. `Timeline` has fixed track headers and a ruler to drag.
- The **main video** is the lowest video track. `ripple.ts` closes any gap an edit opens in it and moves later clips on other unlocked tracks along. Gaps that existed before the edit stay. A button on the timeline turns this off.
- Clips show frames from `filmstrip.ts`: up to 60 small pictures per video, made in the background each time a project opens. Until then the file's single picture is used.
- The phone toolbar opens one group of properties at a time. `ShownSections` hides the rest of the same properties panel, so each control exists once.
- Home tools are listed once, in `components/home/tools.ts`. Each either asks for files, opens a sheet, or has a `soon` note that says what it needs and what to use instead. No tool pretends to work.
- AutoCut and Auto clipper go by loudness (`core/moments.ts`), Auto enhance and background removal by colour (`core/pictureAdvice.ts`). None of them uses an AI model. `core/assemble.ts` turns their answers into clips.
- **Auto captions** (`engine/speech/`) run a Whisper model with transformers.js in a worker, on this device. The library comes with the app. The model comes from Hugging Face and the engine from jsDelivr, both once. `core/speech.ts` cuts the sound at pauses, because the library's own cutting gives wrong word times and silence makes the model invent words. WebAssembly is used rather than WebGPU, where word times leak graphics memory. The worker ends after each job to give its memory back. Each release runs the real model on a spoken clip in Chrome and in Safari's engine.
- Templates (`engine/templates.ts`) are data. Their samples are drawn by the same `drawFrame` as a real video.
- Retouch and background removal are part of the look pass, so the preview and export agree. Background removal takes out one colour. It cannot cut a person out of a busy scene.
- The app opens on the home screen. A refresh returns to the project this tab was editing.
- On touch, tapping selects a clip and only a selected clip can be dragged, so swiping still scrolls the timeline.

### How picture and sound tools work

- **Speed, trim, split and reverse** all go through `sourceAt` in `core/source.ts`, which says which moment of the file belongs at a moment of the project. Export will use the same function.
- **The clock follows the media.** While playing, one element leads and the clock is adjusted to it. Jumping an element to match the clock takes time on a phone, so it would be late again and jump again, with a click each time. `mediaEngine.ts` also learns how long this device needs to start a clip and starts the next one that much early.
- Sound fades for 45 ms before a pause, a jump or the end of a clip, because stopping at once clicks. Parts of a split clip that still follow each other play from one element.
- Making filmstrips and waveforms waits (`idle.ts`) while someone is playing or editing, and both are stored for next time.
- **Volume and fades** go through `gainAt` in the same file. The preview applies it with Web Audio, because iPhones ignore an element's own volume.
- **Colour** runs in a WebGL shader, because Safari does not support the canvas `filter` property.
- **Waveforms** are measured once in the background and stored. Files over 200 MB have none, since measuring needs the whole file in memory.

### How transitions, text and movement work

- **A transition** belongs to the second of two touching clips, and half of it falls on either side of the cut. Where a file has no more picture to give, its first or last one is held. Sound changes at the cut.
- **Keyframes** store the whole position at a moment, counted from the start of the clip. They move with the clip, and trimming does not shift them.
- **Captions** are text clips marked as captions, so they share a track and a look. Automatic speech recognition is left for after launch, because it needs a large model download.
- **Fonts** are served with the app, so text looks the same on every device. Fira Sans, Montserrat, Anton and Gelasio include Yoruba letters and ₦. In the other fonts, those characters come from Fira Sans.
- **Emoji** stickers are drawn by the device, so they look a little different on each.

### How projects are kept

- **Saving** happens 0.8 seconds after each edit, and again when the page is hidden or closed.
- **One tab at a time.** Two tabs editing one project would save over each other, so an open project is locked with the browser's Web Locks. The lock ends when the tab closes or crashes.
- **Copies share files.** Duplicating a project takes almost no space. A file is deleted only when no project uses it.
- **A backup** is one `.vyro` file: a label, the project as JSON, then its media, uncompressed. Restoring stores everything or nothing, and never replaces an existing project.

### How export works, and why it does not use FFmpeg.wasm

The brief names FFmpeg.wasm as the export engine. VYRO Studio uses **WebCodecs**, the video encoder built into the browser, and a small amount of its own code instead:

| Step | How |
| --- | --- |
| Read pictures | `mp4Reader.ts` finds them in MP4 and MOV files and the browser decodes each one once. Other files are read by moving the browser's player |
| Draw | `drawFrame`, the same function as the preview |
| Encode picture | WebCodecs, H.264 |
| Mix sound | `sound.ts`, 48 kHz stereo, with the same volume and fades as the preview. Speed changes keep the pitch |
| Encode sound | `aac/`, an AAC-LC encoder written for this project |
| Write the file | `mp4Writer.ts` |

Reasons:

- **Speed.** A one-minute 1080p video with no effects took 23 seconds on a two-core test machine without a graphics chip.
- **Data.** FFmpeg.wasm is a large extra download, which matters on mobile data. This adds none.
- **Memory.** FFmpeg.wasm keeps whole files in memory, with a limit of about 2 GB. Here only a few seconds are held at a time.
- **Licence.** Its usual build includes GPL code, which would put conditions on distributing the app.

The sound encoder exists because MP4 needs AAC, and Firefox, desktop Linux and iPhones before iOS 26 cannot encode it. On test sounds at 192 kbps it measured as well as ffmpeg's own encoder or better, except on a pure tone (32 dB against 55 dB). It has not been through listening tests.

If FFmpeg.wasm is wanted later, for example to open AVI files, it can be added beside this without changing it.

## 3. Folder structure

```
.github/workflows/build.yml   Test, build and deploy
docs/ARCHITECTURE.md          This document
public/logo.svg               Logo and browser icon
tests/                        Editing rules, saved projects, export
e2e/                          Browser tests: Chrome, Android layout, Firefox, Safari's engine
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
    export/                   MP4 reader and writer, sound mixer, AAC encoder, exporter
    drawText.ts, stickers.ts  Text styles and word timing, sticker shapes
    media/probe.ts            Checks a file and makes its thumbnail
    media/mediaEngine.ts      Keeps video and sound in step with the playhead
  store/                      App state
    createStore.ts            Small store on React's useSyncExternalStore
    history.ts                Undo and redo
    editor.ts                 Project, selection, actions
    library.ts                Import, relink and restore files
    preferences.ts, ui.ts     Saved preferences, open panels
  storage/                    IndexedDB, which project is open, autosave, backups
  hooks/                      Shortcuts, screen size
  components/                 ui, layout, panels, preview, inspector, timeline, dialogs, onboarding
```

Phase 8 may move encoding into `workers/`.

## 4. Libraries

| Library | Licence | Used for | Phase |
| --- | --- | --- | --- |
| React, React DOM | MIT | Interface | 1 |
| Vite, TypeScript | MIT, Apache-2.0 | Build and type checking | 1 |
| Tailwind CSS | MIT | Styling | 1 |
| Lucide | ISC | Icons | 1 |

State, storage, sound and video export use browser features directly, so no other library is needed. Supabase is left for an optional later phase.

H.264 and AAC are covered by patents in some countries. The browser supplies the H.264 encoder. Before charging money for the app, check whether the AAC encoder needs a licence.

## 5. Technical limits

| Limit | Effect | Plan |
| --- | --- | --- |
| Phones give a tab little memory | Very long exports can fail | Files are read in pieces and the result is handed to the browser as it grows |
| Browsers without WebCodecs (iPhones before iOS 16.4, Firefox on Android) | They can edit but not export video | The export screen says which browsers to use |
| Filters and effects run on the graphics chip | Without one, export with effects is many times slower | 720p is offered |
| Some MOV files (HEVC, ProRes) do not decode in every browser | Import can fail | Test each file on import and explain the problem |
| Browsers cannot play video backwards | A reversed clip is previewed by seeking frame by frame. 1080p gave about 6 pictures a second on a slow two-core test machine | Export will draw every frame in order, so it is unaffected. Reversed clips have no sound |
| 60 fps and many layers depend on the device | Preview can drop frames | Preview quality setting, already in place. Export is unaffected |
| Browsers may delete site data when storage is low | Projects could be lost | The app asks for storage that is kept, and any project can be backed up to a file |
| Background tabs are slowed down | Long exports can stall | The export screen asks the user to keep the page open, and stops the screen turning off |
| Automatic captions need a speech model | About 85 MB to download once, slow on phones, weak in Yoruba and Hausa | A smaller model can be chosen, and the screen says what to expect |

### Measured in Phase 8

On a two-core machine with no graphics chip, in desktop Chrome:

| Check | Result |
| --- | --- |
| Dragging a clip in a project of 400 clips, processor slowed 4 times | 60 updates a second |
| Playing 1080p video, normal speed | 60 updates a second |
| Playing 1080p video, processor slowed 4 times | About 15 a second. Nearly all of it is converting video without a graphics chip, so a phone should do better |
| Opening a 10-minute, 590 MB video | 0.25 seconds |
| Exporting 10 minutes at 720p | 5.6 minutes, with other tests running. All 18,000 frames present |
| Memory at its highest while exporting | 1.29 GB for all of Chrome with a 1-minute video, 1.53 GB with a 4-minute one |

### What the browser tests do not cover

- Real phones. The Android test uses Chrome on a computer with a phone's screen size and touch.
- MP4 video and export in Firefox and Safari's engine, because the test versions lack the decoders.
- Filters in Firefox, because GitHub's test machine has no graphics support for it.

## 6. Stages

| Phase | Delivers | Finished when |
| --- | --- | --- |
| **1. Architecture and interface** | Layouts, project format, undo, autosave, drawing engine, text clips, tracks, playback clock | **Built** |
| **2. Import and preview** | Media library, video, image and audio clips, thumbnails, clear errors | **Built.** Tested in desktop Chrome; still to confirm on real iPhone and Android devices |
| **3. Timeline editing** | Drag, trim, split, snapping, reorder tracks, drag from library | **Built.** Tested with mouse and simulated touch in desktop Chrome; still to confirm on real phones |
| **4. Video and audio tools** | Crop, speed, reverse, colour, volume, fades, waveforms, separating sound, joining split parts | **Built.** Pixels and sound levels measured in desktop Chrome; still to confirm on real phones |
| **5. Text, transitions, effects** | Seven fonts, text styling, captions, stickers, six transitions, eight filters, effects, animations, keyframes | **Built.** Drawing checked in desktop Chrome; still to confirm on real phones |
| **6. Export** | MP4 at 720p and 1080p, 30 and 60 fps, real progress, time left, cancel, share | **Built.** Files checked frame by frame with ffmpeg; still to confirm on real phones |
| **7. Projects** | Project list, create, rename, reopen, duplicate, delete, backup file | **Built.** Refresh, browser crash and restore on a clean browser tested in desktop Chrome |
| **8. Testing and speed** | Browser tests before every release, error screens, memory and speed checks | **Built.** No known data-loss bugs. Real phones are still to be tested |

After Phase 8 the interface was redesigned for phones: a home screen, a centred playhead, video frames on clips, and a toolbar that follows the selection.

Text clips were brought forward from Phase 5 in a basic form. They exercise the timeline, properties, undo, saving and preview together before video adds decoding to the mix. Autosave was brought forward from Phase 7 for the same reason.
