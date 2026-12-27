# Contact+ - Contact Hub By Rank+: the directory plugin

Visitors of an EmDash site press one button and see every way to reach you: phone, chat, directions, opening hours, orders and your form. For one branch or many.

It comes in two packages. A site uses one of them.

- **This repository** holds the plugin for EmDash's plugin directory, which runs in EmDash's sandbox. How to set it up: [`registry/README.md`](registry/README.md).
- [`emdash-contact-hub-npm`](https://github.com/rankplusai/emdash-contact-hub-npm) holds the npm package `@rankplus/emdash-contact-hub`, for developers.

## What is where

| Folder | What it holds |
| --- | --- |
| `registry/` | The plugin: its manifest, its code and the texts of its page in the directory. |
| `core/` | The code both packages share. It is the same in both repositories. |
| `contactplus-hub-by-rankplus/` | The files the panel is generated from: its script, styles, lists and translations. |

The panel's script and styles are minified in the published plugin. Their readable source is in `contactplus-hub-by-rankplus/assets/` and `core/shell/shell.js`.

## Build and test

It is developed with Node.js 24 and npm 11.

```sh
npm ci
npm test
npm run typecheck
npm run build
```

The build writes `registry/dist/`. To check the manifest and make the archive that the directory takes:

```sh
cd registry
npx emdash-plugin validate
npx emdash-plugin bundle
```

After a change in `contactplus-hub-by-rankplus/`, run `npm run wp`, which needs PHP 7.4 or later, and then the tests.

## Security

Report a security problem through [our contact page](https://www.rankplus.io/en/contact/), not in a public issue.

## License

GPL-2.0-or-later. The full text is in [`LICENSE`](LICENSE).

Made by [Rank+](https://www.rankplus.io/).
