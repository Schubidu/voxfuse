# VoxFuse – speech benchmark (PoC 0.0.2)

Three profiles of the Moonshine WASM engine (Tiny DE, Tiny DE with technical keyterms, Tiny EN), four fixed language tests. No second engine yet. Whisper Tiny quantized is a candidate, not an implemented feature. No automatic language switching.

## Run locally

Node 22+, npm. `npm install`, `npm run check`, `npm run dev`. http://localhost:8080. Mobile requires HTTPS. Runtime assets come from the pinned SDK (0.1.6); model assets from official Moonshine CDN. Check actual package availability, CORS/COEP and hosting file sizes before deployment.

## Test procedure

1. Select profile and check runtime. A temporary worker initializes WASM and reads the model manifest. Runtime itself can be large.
2. Explicitly approve model download only if declared model size is at most 50 MB. This is not a hard network-transfer limit and excludes runtime. DE profiles use the same model.
3. Select a language case, read the reference aloud, stop, wait for the last final line, then save. Repeat across profiles. JSON export contains references and transcripts, not audio. Results are in memory until reload.
4. WER is word edit distance / reference word count, normalized for casing and punctuation. First text timing is from start request, including microphone activation. Load timing includes cache/download. Manual reading is not a controlled benchmark; later replay identical PCM fixtures.

## Pending validation

SDK installation, build, browser inference, runtime/transfer/RAM sizes, finalization and cleanup, cache reuse, actual iOS/iPadOS device tests, 30-minute stability, offline behavior and licenses. No production deployment. No claims of reliable code-switching yet. The initial local PoC passed syntax and WER tests, but repository HEAD must be verified independently.

Sources: https://github.com/moonshine-ai/moonshine/tree/main/language-bindings/wasm
