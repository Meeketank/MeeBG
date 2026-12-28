# MeeBG

Free background remover. Runs fully in the browser with an open model (isnet via @imgly/background-removal, onnxruntime-web). No sign-in, no watermark, images never leave the device.

- `npm ci`, then `npm run dev` or `npm run build` (the `predev`/`prebuild` step copies the model and wasm from `@imgly/background-removal-data` into `public/imgly`, about 139 MB, gitignored).
- `npm run typecheck`, `npm test`, and `node scripts/e2e.mjs` (headless Chromium on `samples/`, needs a build first; set `PW_ROOT` to a global node_modules that has playwright).
- `node scripts/e2e-full.mjs` clicks every control on desktop, `node scripts/e2e-phone.mjs` does the same by touch in an iPhone-sized window (portrait photo with EXIF rotation, 24 MP photo, a bad file). Both need `/tmp/assets` test pictures or `ASSETS=<folder>`. Real Safari is not covered.
- Deploy on Vercel: `vercel.json` sets the cross-origin isolation headers that allow multi-threaded inference.

## Deploy on Vercel
Import the repo, no settings needed (`vercel.json` has the build command and headers). The build copies about 140 MB of model files into the output; this is fine for Git deploys, but the CLI source-upload limit on Hobby is 100 MB, so deploy from Git. Set the three-to-six app links in `src/apps.ts` (`live: true` once an app is published).

## MeeBuilds account, privacy and terms

- `/account` is the optional shared sign-in (Google through Firebase project `meeket-in`, profile in Firestore `users/{uid}`, followed live so edits in any MeeBuilds Application show in all). It is served WITHOUT the COOP/COEP headers (see `vercel.json`), because Google's sign-in popup does not work under them. The editor never loads Firebase.
- Google Analytics (stream G-EHF6Y3CWCE) loads from `public/analytics.js` on every page: cross-origin script with `crossorigin`, so it passes the editor's COEP; skipped on localhost and with Do Not Track. The policy says so. Not checked: EU-style cookie consent. `meebg.meeket.in` must be in Firebase Authentication, Authorized domains.
- Privacy and terms are generated from `scripts/legal.mjs`. Only the owner can supply: address, governing law and a lawyer's review. Legal name is Meeket Tank and contact is meebg@meeket.in, both given by the owner.
- `node scripts/e2e-account.mjs` tests the page, headers, links and policy pages. Real Google sign-in is not testable headlessly.

- `node scripts/e2e-extra.mjs` covers Refine edge, Keep inside (lasso), 8x and wheel zoom, and offline use. `public/sw.js` saves app files and the cutout model after the first visit so MeeBG opens with no connection; it does not register under automated tests unless the address has `?sw=1`.
