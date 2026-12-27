# Versions and releases

How Flipbook's versions are numbered, where their changes are written, and how a release is made. Back to the [README](../README.md).

## What the numbers mean

A version is three numbers, such as `0.1.0`. When one goes up, the numbers after it go back to 0.

| Goes up | When | Example |
| --- | --- | --- |
| The last | Only fixes | 0.1.0 to 0.1.1 |
| The middle | Something is new, or works differently | 0.1.1 to 0.2.0 |
| The first | Flipbook is no longer a beta. After that, when an update asks people to do something to keep working | 0.9.0 to 1.0.0 |

- **Only numbers.** The app's update button ignores a version such as `0.2.0-rc1`. "Beta" is in the words around the number, never in it.
- **Release when there is something worth updating for**, not on a schedule: everyone who has Flipbook sees the update button.
- **A published version never changes.** A mistake is fixed in the next one.

## Where changes are written

Once, in `site/changelog/versions.ts`, newest first. The website's Changelog shows it, and the release on GitHub gets the same words inside `.github/release-notes.md`. Write for someone who uses Flipbook: what they can do now, not which code changed. Use **New**, **Better**, **Fixed** and **Good to know**, and leave out a group with nothing in it. This is the only record of changes: the docs describe Flipbook as it is today.

## Make a release

1. On a branch, add the new version as the first entry in `site/changelog/versions.ts`.
2. Run `npm run release -- 0.2.0`. It writes the version to both `package.json` files, their lock files and `.flipbook/app/config.json`, and stops if the number is not newer or has no finished entry. The website and the app read it from there.
3. Merge that into `main`, then push the tag on the merged commit: `git tag v0.2.0 origin/main`, then `git push origin v0.2.0`.
4. GitHub builds and tries all four installers, then drafts the release ([The installers](desktop-app.md#the-installers)). If one fails for no reason of ours, run the failed job again.
5. Install one from the draft and try it.
6. In a clean checkout of the tagged commit, on the computer with the main key, run `npm run sign -- release 0.2.0`. Read what it shows, then approve it ([Signing](#signing)). It publishes the release, which puts it on the download links, and signs it, so the update button appears within about six hours.
7. Put the new installer sizes in `site/release.ts` if they changed (for the first release, also set `OUT` to `true`), then [publish the website](website.md#publish-it), so its changelog has the new version.

Until step 6 nobody else sees anything. Do not publish a draft on GitHub by hand: apps ignore a version that is not signed. To change a draft, merge the change, move the tag to it and push it again with `git push --force origin v0.2.0`: the draft is replaced. A published release is not.

## Signing

The app does not trust GitHub. It believes only what one of two keys signed, and their public halves are in `desktop/keys.js`, inside every copy of the app. The private halves are never on GitHub, in Actions or in this repository. A tag whose `desktop/keys.js` is empty makes no release.

**The keys**

- `npm run sign -- keys` makes them, once, before the first release. It asks for a folder on a USB stick for the backup key and a passphrase of at least 16 characters for each, then writes `desktop/keys.js`. Commit that file.
- The main key is `.flipbook-signing/main.key.json` in your home folder, on one computer only. Keep its passphrase in a password manager.
- The backup key helps only when it is not stolen together with the main one: a USB stick kept offline, with its passphrase apart from it, is the safest.
- Each key file is locked with its passphrase (scrypt and AES-256-GCM). When a file with the passphrase is beside it (`main.passphrase.txt` for `main.key.json`), the script reads that instead of asking. Then whoever can read that folder can sign, and a backup key kept there too does not help once it is stolen with the main one.

**Signing a release** (`npm run sign -- release 0.2.0`) checks these before it signs, and stops when one is wrong:

- The checkout is clean and is that version. Its commit is the one the release must come from.
- The draft holds the four installers and nothing else, and GitHub's attestation says `installers.yml` built each one from that commit and tag, on GitHub's own computers. That shows which code and workflow ran, not that nothing else got into the build: a bad package in the lock files would pass.
- It then shows the commits since the last release you signed, the notes and the fingerprints. **Read the commits: one you do not know is the sign that something is wrong.** Look at them on GitHub or with `git log -p` before you pull and run anything, because the script itself comes from the checkout.

**Approving it.** In a terminal, type the passphrase, or `yes` when it is in a file. Outside one, as when an agent runs it, the script signs nothing the first time: it shows everything and ends with a code for exactly that. The same command with `--yes <code>` signs it. An agent asks Flipbook's maker first, each time, and shows what will go out.

Then it signs, checks that the files on GitHub are still the same, publishes, checks them once more and only then offers the update. If it stops halfway, run it again. The script uses only Node, `git` and `gh`, never a package from npm.

**News** is a file called `news.json` in this folder (ignored by git), or any file you name:

```json
{ "text": "I made Example, a paid tool for icons.", "link": { "label": "See it", "url": "https://example.com/" }, "until": "2027-03-01" }
```

`npm run sign -- news` shows what people will see, and posts it once you approve. `npm run sign -- news --clear` takes it down. The text is one line of at most 90 characters, the label at most 24, `link` can be left out, and the end date is within a year. The signature covers the address of a link, not the page behind it, so keep that site on another account than this repository. News is rare, is something people who use Flipbook would want, and says when it costs money.

**If the main key is lost or stolen,** run `npm run sign -- retire` with the backup key. Each app that sees it stops trusting the main key for good. The script refuses the main key from then on: add `--backup <file>`. Then give the next version two new keys: empty both in `desktop/keys.js`, move the old key files away and run `npm run sign -- keys`. Sign that release twice, once as usual for the new keys, and once for the copies people have, with the old backup key: `npm run sign -- release 0.3.0 --keys 0.2.0 --backup <old file>`, where `0.2.0` is a version that has the old keys. **If both are lost,** existing copies can never be offered an update again.

The signed files are `release.json` and `news.json` on the `signed` branch, in one folder for each pair of keys. Each has a number that goes up, also kept in `.flipbook-signing/last.json`, so an old file put back is refused. A copy that has never seen a newer one cannot know it is old.

`node scripts/release.mjs --notes` prints the notes the release will get. `tests/release.test.js` checks that every place names the same version and that the changelog starts with it.
