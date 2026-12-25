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
2. Run `npm run release -- 0.2.0`. It writes the version to both `package.json` files and their lock files, and stops if the number is not newer or has no finished entry. The website and the app read it from there.
3. Merge that into `main`, then push the tag on the merged commit: `git tag v0.2.0 origin/main`, then `git push origin v0.2.0`.
4. GitHub builds and tries all four installers, then drafts the release ([The installers](desktop-app.md#the-installers)). If one fails for no reason of ours, run the failed job again.
5. Install one from the draft, read the notes, and publish it. That puts it on the download links, and the update button appears within about six hours.
6. Put the new installer sizes in `site/release.ts` if they changed (for the first release, also set `OUT` to `true`), then [publish the website](website.md#publish-it), so **What's new** in the app finds the new version there.

Until step 5 nobody else sees anything. To change a draft, merge the change, move the tag to it and push it again with `git push --force origin v0.2.0`: the draft is replaced. A published release is not.

`node scripts/release.mjs --notes` prints the notes the release will get. `tests/release.test.js` checks that every place names the same version and that the changelog starts with it.
