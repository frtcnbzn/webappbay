# WebAppBay

A curated catalog of web apps that install in one click, built on the
[Web Install API](https://wicg.github.io/install-element) (`navigator.install()`, Chrome/Edge 158+).

Plain static site, no build step.

```
node scripts/dev.mjs        # http://localhost:8080
node scripts/validate.mjs   # check every catalog entry (add --fix to fill manifestId)
node scripts/make-icons.mjs # regenerate icons/
```

## Adding an app

Add an entry to `public/data/apps.json`, then run `node scripts/validate.mjs --fix`.
The manifest must be served over HTTPS with a JSON content type, with no
redirects, and its `start_url` must share the manifest's origin. If the manifest
has no `id`, the validator fills in `manifestId` for you.

## Deploy

Cloudflare Workers static assets, connected to this repo. Only `public/` is
served (see `wrangler.jsonc`); deploy command is `npx wrangler deploy`.
