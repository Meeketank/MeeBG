# MeeBG

Free background remover. Runs fully in the browser with an open model (isnet via @imgly/background-removal, onnxruntime-web). No sign-in, no watermark, images never leave the device.

- `npm ci`, then `npm run dev` or `npm run build` (the `predev`/`prebuild` step copies the model and wasm from `@imgly/background-removal-data` into `public/imgly`, about 139 MB, gitignored).
- `npm run typecheck`, `npm test`, and `node scripts/e2e.mjs` (headless Chromium on `samples/`, needs a build first; set `PW_ROOT` to a global node_modules that has playwright).
- Deploy on Vercel: `vercel.json` sets the cross-origin isolation headers that allow multi-threaded inference.

## Deploy on Vercel
Import the repo, no settings needed (`vercel.json` has the build command and headers). The build copies about 140 MB of model files into the output; this is fine for Git deploys, but the CLI source-upload limit on Hobby is 100 MB, so deploy from Git. Set the three-to-six app links in `src/apps.ts` (`live: true` once an app is published).
