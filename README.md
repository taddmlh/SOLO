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
