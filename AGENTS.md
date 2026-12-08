# Agent guidance

Follow the current issue and [Schubidu/engineering-standards](https://github.com/Schubidu/engineering-standards). Inspect the standards before implementing or reviewing. Prefer KISS and DRY. No unrequested frameworks, remote inference, telemetry, audio/transcript uploads, credentials or model weights in Git.

Use npm, pin dependencies and commit a generated lockfile. Verify the SDK and model licenses before distributing them. Keep model assets optional, versioned and bounded. Model selection follows measured accuracy, real transfer size, latency and resource consumption on actual devices, not model marketing.

Run npm run check and npm run build; review exact current SHA. Do not claim device/offline acceptance from syntax or unit tests. Do not merge automatically.
