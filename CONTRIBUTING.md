# Contributing

Thanks for helping! The most useful contributions are new apps, better translations and bug fixes.

## Suggest an app

Open a pull request that adds one entry to `data/apps.json` (see the README for the fields), then run:

```
npm run validate -- --fix
npm run sync
npm run build
```

An app is accepted when its manifest passes `npm run validate` (HTTPS, no redirect, JSON
content type, same-origin `start_url`, name and icons), it is publicly usable without
being gated behind an invite, and it is not harmful or deceptive.

## Translations

UI strings live in `src/i18n/<lang>.json`. Keep every key present (the build fails otherwise).
App descriptions in `data/apps.json` may add a `desc.<lang>` entry; without one the English text is shown.

## Licensing of contributions

By contributing you agree that your code is released under the MIT license and your
data/translations under CC BY 4.0 (see `LICENSING.md`).
