# The website

Flipbook's own website is in `site/`: Home, Compare, Pricing, Download, six pages of documentation, a changelog and a page for an address that does not exist. It is built with Vite and React and saved as finished HTML, so a page can be read before its scripts arrive, and any host for plain files can serve it. It is not part of the app or of the package. Back to the [README](../README.md).

It is not published yet. The address, the repository link, the downloads and the prompt for agents are set in `site/release.ts`. The prompt sends an agent to [its own steps](install-with-an-agent.md), so those can change without publishing the site again.

## Work on it

| Script | What it does |
| --- | --- |
| `npm run site:dev` | The site at http://127.0.0.1:5210/flipbook/, reloading as you edit |
| `npm run site:build` | Builds it into `site/dist/` (gitignored): `scripts/build-site.mjs` builds the pages, then fills each with its HTML |
| `npm run site:preview` | That build at http://127.0.0.1:5211/flipbook/ |

Look at a change on the built site too. There the browser takes over HTML that was drawn on your computer, so a page must first draw the same thing for everyone. What depends on the visitor, such as which system they use, is set after the first draw.

## What is where

| Path | Holds |
| --- | --- |
| `site/release.ts` | Every launch detail: the site's address, the repository and license links, the prompt for agents, the download links and sizes |
| `site/pages.ts` | Each page's address, title and description, and the tags in its head |
| `site/publish.ts` | What is still missing before the site can be published |
| `site/shared/` | What pages share: the header, footer and buttons (`Page.tsx`, `shared.css`), the logos of other products, Flippy and the example app |
| `site/home/`, `compare/`, `pricing/`, `download/`, `changelog/`, `missing/` | One folder per page, with its own CSS |
| `site/docs/` | The documentation: all its text in `content.ts`, drawn by one `Docs.tsx`. Each page also has an `index.html`, whose `data-page` says which one it is |
| `site/changelog/versions.ts` | What changed in each version, also used for the release on GitHub ([Versions and releases](releases.md)) |
| `site/public/` | The browser tab icon and `card.png`, the picture a shared link shows |

The site says Flipbook is a beta in the header, the footer, the title of Download, one of its questions, the Help page of the documentation and beside every version in the changelog. `.github/release-notes.md` and the title of the draft in `installers.yml` say it too. Change them all when it no longer is.

The documentation is for people using Flipbook, and says only what they need. Each page ends with a link to the page here that has the detail. When Flipbook changes, change both.

The colors come from `src/flipbook/tokens.generated.css` and the version from `package.json`. Light or dark follows the visitor's computer.

The pages were designed in Flipbook, and their designs are not in this repository: `site/` is the only copy of the code here. The Flipbook symbol is read from `.flipbook/components/FlipbookSymbol/`, so a newly approved symbol reaches the site by itself.

The opening animation on Home plays once per browser tab, and never for someone who asked their computer for less motion. If the scripts do not load, its cover goes away by itself after five seconds; with scripts turned off it never shows.

`tests/site.test.js` checks that every link goes somewhere real, that every page has a title, a description and one main heading, that the documentation lists all its pages, and that the publishing build refuses unfinished details.

## Publish it

1. Publish a release with all four installers ([The installers](desktop-app.md#the-installers)): follow [Make a release](releases.md#make-a-release) and publish the draft it makes. The download links answer only after that. Put the sizes GitHub prints for each installer in `site/release.ts`, and update [The desktop app](desktop-app.md), [Known limitations](limitations.md) and the README, which say there is no download yet.
2. Publish from this repository. GitHub Pages serves a site under the name of the repository that publishes it, which is why `SITE` ends in `/flipbook/`.
3. Fill in `site/release.ts`. If the site gets its own address, change `SITE`, keeping the `/` at the end: the paths in every page follow it.
4. Run `npm run site:build -- --publish`. It stops and lists what is missing while there is a placeholder, while a download names another version than `package.json`, or while the repository, the license, a download or the release of this version does not answer.
5. In the repository's settings, set GitHub Pages to publish from GitHub Actions. Then start **Publish the website** by hand on the Actions tab (`.github/workflows/site.yml`). Nothing else starts it. It also stops when GitHub Pages would serve the site at another address than `SITE`.
