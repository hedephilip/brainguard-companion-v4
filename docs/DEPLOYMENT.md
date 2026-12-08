# Deployment

The app is static. There is nothing to build, compile or install.

## Local

```bash
npm run serve          # http://127.0.0.1:8765
PORT=9000 npm run serve
```

`tools/serve.mjs` is a dependency-free static server with correct MIME types for `.js`, `.webmanifest` and `.svg`. Opening `index.html` directly from the filesystem will **not** work: ES modules and the service worker both require an origin.

## GitHub Pages

1. Push the repository.
2. Settings → Pages → Source: *Deploy from a branch* → branch `main`, folder `/ (root)`.
3. Wait for the first build; the app appears at `https://<user>.github.io/<repo>/`.

`.nojekyll` is not required because no path starts with an underscore, but adding an empty one avoids surprises if the layout changes.

## Any static host

Upload the repository root. Required files:

```text
index.html
manifest.webmanifest
sw.js
src/**
```

Requirements: HTTPS (the service worker will not register otherwise), correct MIME type for `.webmanifest` (`application/manifest+json`), and no rewriting of `.js` to `text/plain`.

## Headers

Recommended response headers, all optional but cheap:

```text
Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'none'; form-action 'none'; base-uri 'none'; frame-ancestors 'none'
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Permissions-Policy: camera=(), geolocation=(), microphone=(self), accelerometer=(self)
```

`connect-src 'none'` is accurate: the app makes no network calls. If a future change adds one, the policy will break loudly in development, which is the point.

## Cache behaviour

`sw.js` uses a versioned cache name (`brainguard-4.0.0`). To ship an update, bump `VERSION` in `sw.js`; the activate handler deletes every other cache. Without a bump, users keep the old shell.

The fetch handler is network-first with a cache fallback, so an online user always gets the deployed file and an offline user gets the last good one.

## Verification before publishing

```bash
npm test          # 105 tests
npm run verify    # every referenced asset exists, no remote calls, no placeholders
```

Then load the deployed URL, complete onboarding, and confirm the service worker appears in DevTools → Application → Service Workers with the current version.

## Known hosting constraints

- **`localStorage` is per-origin.** Moving the app to a new domain does not move the data. Users must export before migrating.
- **Private windows** may refuse persistent storage; the app detects a failed write and shows a banner.
- **Subpath hosting** works because every reference is relative. Do not introduce absolute `/` paths.
