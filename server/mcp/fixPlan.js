export const SPLIT_FROM = 12;
const EACH = 8;
const MOST_GROUPS = 4;
export const SHARED_BY = 3;

export const sharedCauses = (causes) => causes.filter((c) => c.setup && c.names.length >= SHARED_BY);

export function tellOnce() {
  let told = { setup: null, causes: new Set() };
  return {
    fresh: (causes, setup) => sharedCauses(causes).some((c) => told.setup !== setup || !told.causes.has(c.cause)),
    said: (causes, setup) => {
      if (told.setup !== setup) told = { setup, causes: new Set() };
      for (const c of sharedCauses(causes)) told.causes.add(c.cause);
    },
  };
}

export function fixGroups(items) {
  if (items.length < SPLIT_FROM) return [];
  const count = Math.min(MOST_GROUPS, Math.ceil(items.length / EACH));
  const sorted = [...items].sort((a, b) => a.near.localeCompare(b.near) || a.name.localeCompare(b.name));
  return Array.from({ length: count }, (_, i) => sorted.slice(Math.floor((i * sorted.length) / count), Math.floor(((i + 1) * sorted.length) / count)).map((x) => x.name));
}

export function splitWork(items, root) {
  const groups = fixGroups(items);
  if (!groups.length) return null;
  const at = root.replace(/\\/g, '/');
  return {
    how: 'If you can start helper agents, give each one group and the text in tellEach, all at the same time. If you cannot, work through the groups yourself, one at a time. Fix app/ yourself, never in a helper: it is shared by all of them.',
    groups,
    tellEach: `Fix how these components of the app draw in Flipbook: <the names of the group>. For each, read ${at}/components/<Name>/<Name>.demo.tsx (${at}/pages/<Name>/ for a scene), spec.json beside it and the app's file that spec.json names under link. In spec.json write a real description (one sentence on what it is for and when to use it) and examples with values from the app's own world, taken from how the app uses it, with every prop the component needs to draw. Use the same values in <Name>.demo.tsx, which also draws the element around it that its styles read, such as a background. Edit only those two files of your own components: never <Name>.tsx, the app, another component or ${at}/app/. Then call flipbook_library with action "status" and your names in ids, and fix what it lists until they draw. Do not call it with action "add". When one needs something in ${at}/app/ (a provider, an answer for a request, a stand-in), do not write it: end with a list of those, by name and what is missing.`,
  };
}
