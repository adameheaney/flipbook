# The website

Flipbook's own website is in `site/`: Home, Compare, Pricing, Download, six pages of documentation, a changelog and a page for an address that does not exist. It is built with Vite and React and saved as finished HTML, so a page can be read before its scripts arrive, and any host for plain files can serve it. It is not part of the app or of the package. Back to the [README](../README.md).

It is at https://useflipbook.app. `OUT` in `site/release.ts` says whether a version can be downloaded: while it is `false`, the site says the downloads are coming soon and links to none. The address, the repository link, the downloads and the prompt for agents are set in `site/release.ts`. The prompt sends an agent to [its own steps](install-with-an-agent.md), so those can change without publishing the site again.

## Work on it

| Script | What it does |
| --- | --- |
| `npm run site:dev` | The site at http://127.0.0.1:5210/, reloading as you edit |
| `npm run site:build` | Builds it into `site/dist/` (gitignored): `scripts/build-site.mjs` builds the pages, then fills each with its HTML |
| `npm run site:preview` | That build at http://127.0.0.1:5211/ |

Look at a change on the built site too. There the browser takes over HTML that was drawn on your computer, so a page must first draw the same thing for everyone. What depends on the visitor, such as which system they use, is set after the first draw.

## What is where

| Path | Holds |
| --- | --- |
| `site/release.ts` | Every launch detail: the site's address, whether a version is out, the repository and license links, the prompt for agents, the download links and sizes, and the Cloudflare token that counts visits |
| `site/pages.ts` | Each page's address, title and description, and the tags in its head |
| `site/publish.ts` | What is still missing before the site can be published |
| `site/shared/` | What pages share: the header, footer and buttons (`Page.tsx`, `shared.css`), the moving tiles behind each opening (`Stack.tsx`) and the footer’s name (`Tiles.tsx`), the pill controls (`Pick.tsx`), the pile of notes that flips (`Pile.tsx`), the logos of other products (`Logos.tsx`, and `AgentLogos.tsx` for pages that show only agents), Flippy and the example app |
| `site/home/`, `compare/`, `pricing/`, `download/`, `changelog/`, `missing/` | One folder per page, with its own CSS |
| `site/home/film/` | The film of the app on Home, once in light and once in dark, with the first picture of each |
| `site/docs/` | The documentation: all its text in `content.ts`, drawn by one `Docs.tsx`. Each page also has an `index.html`, whose `data-page` says which one it is |
| `site/changelog/versions.ts` | What changed in each version, also used for the release on GitHub ([Versions and releases](releases.md)) |
| `site/public/` | The browser tab icon and `card.png`, the picture a shared link shows |

The site says Flipbook is a beta in the header, the footer, the title of Download, one of its questions, the Help page of the documentation and beside every version in the changelog. `.github/release-notes.md` and the title of the draft in `installers.yml` say it too. Change them all when it no longer is.

The documentation is for people using Flipbook, and says only what they need. Each page ends with a link to the page here that has the detail. When Flipbook changes, change both.

The colors come from `src/flipbook/tokens.generated.css` and the version from `package.json`. Light or dark follows the visitor's computer, and so does the film on Home. The two films show the same steps at the same moments, so changing the theme while one plays goes on from the same place, and the chapters in `site/home/Clip.tsx` fit both. Record both again when the app they show has changed much.

From 768 pixels wide, `shared.css` sets the root text size to 80%, so the whole site is drawn at four fifths of its design size. Sizes are therefore written in `rem`, and a script that needs pixels multiplies by `unit()` from `site/shared/unit.ts`. Phones keep the full size.

The tiles behind each opening are drawn about fifteen times a second and those in the footer about thirty, whatever the screen’s rate, because their colors change slowly. Neither is drawn while it is out of view, and the opening of Home also stops while the notes cover it.

On a computer, the notes on Home slide over each other as you scroll, and the screens under them drift. On phones, touch screens and for someone who asked for less motion, nothing moves with the scroll: the notes are a still stack, and on phones the screens are a row to swipe. `STILL` in `site/home/still.ts` says when, and `site/home/home.css` repeats it.

On phones, the film shows the whole app and has a **Full screen** button, which opens Safari's own player on an iPhone. Compare puts the chosen tool and Flipbook in two columns, and the header shows the symbol without the name so that Compare, Docs and GitHub fit. Below 352 pixels GitHub is only in the footer.

The pages were designed in Flipbook, and each has a scene in `.flipbook/pages/` that is linked to its code here: `Website` to `home/Home.tsx`, and `WebsiteCompare`, `WebsitePricing`, `WebsiteDownload`, `WebsiteChangelog` and `WebsiteDocs` to the page of that name. Open this repository in Flipbook to see them. `site/` is the only copy of the code, so a change there shows in the scene. The page for an address that does not exist has no scene.

- Some pages take optional props that only the scenes use, to start at one moment: `at` on Home, `tool` on Compare, `plan` and `chosen` on Pricing, `system` and `way` on Download and `versions` on Changelog. The site itself passes none of them.
- `.flipbook/app/preview.tsx` sets the theme and skips the opening animation, except in the scene of Home that shows it. `.flipbook/app/config.json` holds the version the scenes show, which `npm run release` writes.
- The earlier versions of the designs (`.flipbook/versions/`) and the activity log (`.flipbook/decisions.jsonl`) are gitignored, because this repository is public. **Compare with the design** therefore works only on a computer that has those versions.

The Flipbook symbol is read from `.flipbook/components/FlipbookSymbol/`, so a newly approved symbol reaches the site by itself.

The opening animation plays when the site is opened or refreshed, on whichever page that is. It does not play when moving between its pages, or going back and forward, and never for someone who asked their computer for less motion. If the scripts do not load, its cover goes away by itself after five seconds; with scripts turned off it never shows.

`tests/site.test.js` checks that every link goes somewhere real, that every page has a title, a description and one main heading, that the documentation lists all its pages, and that the publishing build refuses unfinished details.

## Publish it

Start **Publish the website** by hand on the Actions tab (`.github/workflows/site.yml`). Nothing else starts it, so a change to `site/` is live only after that. It runs `npm run site:build -- --publish`, which stops and lists what is missing while there is a placeholder, while a download names another version than `package.json`, while GitHub Pages would serve the site at another address than `SITE`, or while the repository, the license or, with `OUT` on, a download or the release of this version does not answer.

After publishing the first release ([Make a release](releases.md#make-a-release)), put the sizes GitHub prints for each installer in `site/release.ts`, set `OUT` to `true` and publish the site again.

**Visits.** The published site counts visits with Cloudflare Web Analytics, which uses no cookies. Its script is `COUNTER` in `site/pages.ts`, with the public token `VISITS` from `site/release.ts`. Only the publishing build adds it, so working on the site and previewing it count nothing. The numbers are in Adam's Cloudflare account, under **Web Analytics**. The Help page of the documentation tells visitors.

**The address.** `useflipbook.app` is registered at GoDaddy and set as the custom domain in the repository's settings, under **Pages**, which also makes its certificate. Its DNS has GitHub's four `A` and four `AAAA` records for `@`, and a `CNAME` from `www` to `adameheaney.github.io`. A `.app` address opens over HTTPS only, so without the certificate nobody can open the site.
