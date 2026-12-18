# SOLO
Guitar solo transcriber

Private guitar transcription prototype. No hosting is configured. This project excludes the study recordings and neural network weights.

## Run on a computer

From the folder containing index.html run `python3 run.py` and open http://127.0.0.1:8080/ on that computer. The launcher fetches the 25.5 MB WebAssembly runtime from jsDelivr on first use and checks its SHA-256 digest. Run `python3 run.py --prepare-only` to prepare a static build without starting the server. Use a recent browser with WebAssembly SIMD and browser storage enabled. Opening the HTML file directly bypasses the server and will not work. An iPad installation from a remote machine needs HTTPS, deferred for now.

1. Choose **Open video** for your own recording, or **Studies → Import studies** and select the original unmodified SOLO.html v23 package. The importer checks its digest and extracts the two studies locally. Select Study 2.
2. Set A and B around a short phrase. Try 15.25–19.00 seconds. Clear the loop to process the whole clip.
3. Choose **Guitar lab → Separate guitar**. The first run fetches about 285 MB from Hugging Face, or you can select the exact ONNX file linked in the app. The verified model is cached locally. CPU is the tested option. WebGPU is experimental. Keep the tab active and start with a short selection on memory-constrained devices.
4. Listen to the isolated guitar, save a WAV, or choose **Use guitar for tab**. **Restore mix analysis** restores the previous analysis. Video playback retains the mix.
5. **Studies → Save study** stores a local copy in browser storage. Keep original media separately. Clearing site data or browser storage eviction can remove saved work and the model. **Update** checks the same server for a newer build. Change build.json, the app version and the service worker cache name together for releases.

## Implementation and validation

The worker runs a staged HTDemucs 6-source graph on stereo 44.1 kHz windows of 343980 samples with 25% overlap. Guitar is output index 4. See recipe.json for the pinned kramp/htdemucs-6s-webgpu-onnx URL and checksums. To regenerate the assembly plan, install Python onnx and run `python3 tools/recipe.py /path/to/model.onnx` from the project root. Check the script output path before replacing the recipe. The network download is for the model only. User recordings are processed locally.

The vendor folder includes ONNX Runtime Web 1.23.2 and adapted demucs-web 1.0.2 processing code with accompanying licenses and notices. Review model terms before redistribution. No model weights are bundled.

Chromium CPU tests covered import, offline restoration and a Study 2 phrase. For the numerical check, browser output samples from the first window correlated above 0.99999 with the same full model in Python. This checks inference parity only. Separation can leak keyboards or miss guitar. Fret positions, bends and tab remain estimates. Physical iPad testing is pending.

## Checking tracking

After an analysis, the strip under the seek bar shows every video frame. The top band is the fretboard source (green direct, blue tracked from a reference frame, amber inferred, yellow wires without fret numbers, purple neck only, grey transition, dark no lock). The bottom band shows whether the hand position was seen, inferred or left to audio. Tap the strip to jump, or use **◀ Weak / Weak ▶** to step through stretches of weak tracking. **Raw detectors** draws every first-pass candidate before fusion, in its own colour. It is only available straight after Reanalyse because raw candidates are not saved.

**Mark frames** records ground truth. Pause on a frame, set the wire numbers, then click both ends of fret wire A across the neck and, optionally, wire B. Enter the fret under the index finger, or choose **Guitar not visible**. The note above the video compares each mark with the analysis. **⤢ Large view** opens the paused frame full screen at the video's own resolution: pinch or scroll to zoom up to 8×, drag to pan, tap twice to trace a wire, drag a white handle to adjust an end, and step frames or weak stretches from the top bar. Esc or Done closes it. **◀ Marked / Marked ▶** (or [ and ] in the large view) jump between frames you have already marked. On a marked frame the Wire A, Wire B and index finger fields show the saved values, outlined in green. Change a number to correct it, or choose **Trace A** or **Trace B** and tap twice to redraw that wire. Marks save automatically as you make them, in their own small store next to the saved study (since 28.2 the study record and its video are never rewritten for a mark) (the count shows “saved”). A study that has never been saved shows “Save study to keep marks”. Marks survive Reanalyse. **Import marks** loads marks back from an Export check file of the same video, skipping frames that are already marked. **Export check** downloads the analysis and marks as JSON.

Score an export with `node tools/score.mjs SOLO-check-clip.json`. To score a new analysis against older marks, pass both files: `node tools/score.mjs marks.json new.json`. The report gives grid coverage on visible frames, false locks on hidden frames, wire error in pixels and in frets, and hand error in frets.

`node tools/scan.mjs clip.mp4 --fps 10 --sheet sheet.jpg --out scan.json` runs the first-pass board tracker without a browser (needs ffmpeg) and writes a contact sheet of overlays. Add `--marks SOLO-check-clip.json` to score it. Hand tracking and audio stay in the app, so this measures board geometry only. Keep test clips out of the repository. To reuse frames that were already decoded to 600 × 450 RGBA, pass `--raw frames.rgba --rawfps 30`.

### Fret numbers for wire runs

Several detectors find a regular run of fret wires without knowing which frets they are (yellow in the strip). Since 28.0 the analysis numbers them in three ways, all checked before they are kept:

1. **From the same shot.** A run that lines up wire for wire with a numbered grid up to half a second earlier or later takes its numbers. A run sitting a whole fret away does not match, so a one-fret slip cannot pass. The same check lets a tracked reference frame number a run.
2. **From the inlay dots.** The cells between wires are searched for small dots and matched against the standard pattern (3, 5, 7, 9, 12, 15, 17, 19, 21, 24). The dot colour (light on rosewood, dark on maple) the most frames agree on is kept for the whole video.
3. **Toward the nut.** A numbered run then grows one fret at a time while the next wire is really visible where the spacing predicts it. Unseen wires are never added.

The code is in `js/numbering.js`, with tests in `tests/numbering.mjs`.

Frames whose numbers were carried from nearby frames or read from dots show in their own light-green colour in the strip (**Fret numbers inferred**), not as Direct grid.

### Grid checks

Since 28.1 every grid must pass the same checks before it is shown, used to place the hand, or used as a tracking reference, whichever detector or tracker produced it:

- **It sits on real fret wires.** The cross-neck ridge on each drawn wire is compared with the ridge half way between wires. Hands and glare hide some wires, so it passes if most wires are seen or wires are clearly stronger than the gaps. A grid that runs on over the body or pickups, or a tracked grid that has slid onto the headstock or a wall, shows no such difference and is dropped.
- **Its fret numbers are possible** (none above 24).

The code is in `js/plausible.js`, with tests in `tests/plausible.mjs`.
