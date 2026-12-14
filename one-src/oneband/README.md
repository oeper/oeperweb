# oneBand

The music studio of the **one** suite (called Riffwright until 2026-12-13): multitrack arrangement, piano roll, drum step
sequencer, SoundFont (.sf2 / .sf3), SFZ and sample-based instruments, portamento, effects, automation, mixing and export.
No install, no account: songs and sounds are stored in the browser (IndexedDB).

## Use it

- **In one** (oeper.dev/one, or `one.html`): the oneBand card. Songs show in one's file list; MIDI and audio files dropped
  on one's home screen open here. Playback stops when you switch to another app.
- **On its own:** open `dist/oneBand.html` (built by `python ../bundle.py`). Opened from disk it can record from a
  microphone and use a MIDI keyboard. Songs made with `Riffwright.html` from disk are still there in Chrome, Edge and
  Opera (they share one storage for files on disk).
- Songs live with the address the page was opened from. To move one, use File › Export › Song file with samples and open
  it in the other place (`.oneband.zip`; older `.riff.zip` files open too).
- The storage names are still `riffwright` (IndexedDB) and `rw.` (localStorage). **Keep them**: renaming them would hide
  everyone's songs.

## Instrument set (use a SoundFont's sounds everywhere)

Choose one SoundFont as the **instrument set** and the app takes its instruments from it: new instrument tracks, the drum
machine, MIDI files, BandLab MIDI and the blank song. The first SoundFont with four or more presets becomes the set by
itself; change or turn it off at the top of the Instrument tab, in Add track, Sounds › SoundFonts or Settings.
A Plants vs. Zombies SoundFont (matched by file name) is the starting set: it takes over from a set that was picked
automatically, and the untouched demo song switches to it. A set you chose yourself, or "Built-in sounds", stays.

To have it from the first start with nothing to load, make a personal copy after building:
`python personal.py <soundfont.sf2>` writes `dist/oneBand-personal.html` with the font inside. Game SoundFonts are
copyrighted: keep that copy to yourself (never commit or publish it).

- **Mixes** take parts from different SoundFonts, for example PvZ drums with Earthbound bass and SGM strings. In *Choose
  sounds*, pick another SoundFont for a part and a mix starts by itself (the plain set stays as it was). A mix has a name,
  a main SoundFont for every part without its own choice, and can be duplicated or deleted.
- **Choose sounds** sets which preset each kind of part gets (piano, bass, strings, drums, ...). "Auto" matches by
  General MIDI number when the file is numbered that way, otherwise by preset name, then by the nearest family.
- **Use in song** switches the tracks of the open song (one undo). Tracks with your own samples, SFZ or hand-picked
  SoundFont presets are left alone. With "Built-in sounds" chosen it switches them back.
- Drum kits come in as pads for the step sequencer. Kits that aren't on General MIDI keys are mapped by sample name, and
  files with one preset per drum are collected into a kit. Drums the file lacks use the built-in kit.

## Default song

The star in File › Your songs (or File › Make this the default song) picks the song oneBand opens with. Reloading the
page stays on the song that was open. New song offers a copy of it, and Settings can switch back to opening the last song.
To start one from a MIDI file: File › New song › From a MIDI file.

## Free instrument libraries

- **SoundFonts (.sf2, .sf3):** Add track › SoundFont, or drop the file anywhere. .sf3 files (e.g. MuseScore_General.sf3)
  hold Ogg Vorbis compressed samples; they decode in Chrome, Edge and Firefox.
- **SFZ (.sfz + samples):** Add track › SFZ instrument, then choose the instrument's folder or a .zip of it, or drop the
  folder on the timeline. A folder with several .sfz files (VSCO 2 CE, VCSL) shows a chooser. Read from the .sfz:
  key/velocity mapping, tuning and transpose, volume/pan, loops (also loops stored in the WAV), offsets, amp envelopes,
  round robins (`seq_position`), random layers (`lorand`/`hirand`), `group`/`off_by` choke groups, `#define` and
  `#include`. Not played yet: release-trigger samples, other key-switch articulations (the default one loads),
  CC/pedal-triggered layers and the SFZ filter/LFO opcodes. The samples are copied into the browser and grouped as
  one row per instrument under Sounds › Samples.

## Bring a song over from BandLab

BandLab has no public way to read a song from a link and its terms reportedly forbid automated access, so oneBand uses the
downloads BandLab offers: **File › Open › Import from BandLab** (also on the New song screen).

1. Press **Watch my downloads** and pick the Downloads folder (Chrome/Edge; elsewhere choose or drop the folder).
2. In the BandLab Studio: **Project › Download › Tracks**, choose **WAV**, download every track (or Library › ⋯ ›
   **Download Stems**, a .zip is fine). Each file is picked up as it lands.
3. Optional: a MIDI track's ⋯ menu › **Export as Audio/MIDI**, and **Project › Download › Mixdown As** for a muted
   reference track.
4. Press **Import**.

Stems land on audio tracks at bar 1 at 0 dB (BandLab renders them from the top of the song with the mix levels
baked in). MIDI files become editable instrument tracks with an instrument guessed from the name; a part that also has
an audio stem comes in muted. Tempo and time signature come from the MIDI files or are detected from the audio
(½ / ×2 buttons fix a half- or double-time guess); the key is detected from the notes or audio. Everything can be
changed before importing. M4A stems depend on the browser's AAC decoder, so WAV is the safer choice.

## Find a song

**Find a song** (File, New song, Add track) searches BitMidi and Wikimedia Commons from the browser and copies a MIDI
result into the studio; ▶ plays the start of a result first. MidiWorld can't be read from a page, and MuseScore, Online Sequencer and BandLab block automated reading, so there are buttons that open
their search; the person uses the site's own download and the folder watcher picks the file up.

## epic AI

In one's oeper.dev build, epic AI (when switched on in oeper.dev settings) answers questions and finds songs here. It is
told never to compose, sees the song's settings and track list but no notes, and has no way to edit the song. The hook is
`window.OBAI` in `src/onehost.js`; the rules are `BAND_SYSTEM` in `shared/one-ai.js`.

## Develop

- `src/` holds the modules, loaded by `index.html` in this order: util, store, sf2, sfz, dsp, instruments, iset, effects,
  engine, timeline, editor, panels, app, collect (folder watching), bandlab, songs (Find a song), onehost (File page and
  one/epic AI hooks). Add a new module to `index.html`.
- `shared/` is a copy of `../shared` (core.js, m3.css), like every one app. `src/app.css` maps the studio's colour names to
  the suite's Material roles.
- Serve `one-src` (or the repo) and open `oneband/index.html`. `python one-src/bundle.py` writes `dist/oneBand.html`
  (standalone, also what is published as the claude.ai Artifact) and puts the app into one.

## Notes for changes

- `RW.h(tag, props, ...children)` builds DOM. Inline `style` objects support CSS custom
  properties (`'--c': color`).
- `.sel` is the "selected" state class; dropdowns use `.dd`. Don't reuse either for anything else.
- Every project change goes through `RW.commit(fn, scope, from)` (undo + save + engine sync).
  Live knob drags use `RW.begin()` then `RW.changed(scope, from)`.
- Instrument set: `src/iset.js`. `RW.iset.defFor({ program, bank, hasProgram, name })` and `RW.iset.drumDef(notes, program)`
  give the instrument for a part (built-in when no set is on, `RW.iset.on` = read and ready; `await RW.iset.ready()`); use them instead of `makeDef('builtin', ...)` for anything
  that creates tracks. `def.gm` (GM program, or 'drums') marks sounds the app picked, `def.from` the built-in it replaced.
  A drum pad's SoundFont sound is `pad.sound` (key) + `pad.sf` ('bank:program', default the kit's own); `pad.own` = built-in.
- A set is a SoundFont's asset id or a mix in `RW.iset.mixes`: `{ name, base, map }`, with `map[part]` = nothing (main
  SoundFont), `'builtin'`, `'assetId/'` (automatic from that one) or `'assetId/bank:program'`.
- Browsers refuse IndexedDB values over about 128 MB: `RW.assets.keep` stores big files as a Blob and reports failures.
- Keep it smooth: a selection change calls `RW.arrange.syncSel()` (classes only), never a timeline rebuild;
  `RW.arrange.render()` paints region canvases in the same frame (no blank flash); the piano roll keeps its scroll
  across re-renders (`E.prScroll`) and its playhead is a moved element (`.pr-ph`), not a canvas repaint; the playhead
  clock is `RW.engine.heard()` (output timestamp, smooth between audio callbacks).
