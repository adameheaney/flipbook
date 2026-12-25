# Security

**Please don't report a security problem in a public issue.** [Report it privately](https://github.com/adameheaney/flipbook/security/advisories/new) instead. Only the people who maintain Flipbook can read it.

Say what someone could do with it, how to make it happen, and which version and computer you used. You'll get an answer there. Flipbook is a beta kept up by one person, so we can't promise how fast.

Only the [latest version](https://github.com/adameheaney/flipbook/releases/latest) gets fixes.

## What counts

Flipbook runs code that your agent writes, and keeps it apart from Flipbook and from your files. A way around that is a security problem. So is a web page that can use or change Flipbook while it's open on your computer, and a way to make the app show an update or news that Flipbook's maker didn't sign ([Signing](docs/releases.md#signing)).

[How designs are kept apart](docs/limitations.md#how-designs-are-kept-apart) lists what a design can and can't do. What it says a design can still do is known, but tell us if it's worse than it says.
