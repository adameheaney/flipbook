import * as S from '../store.js';

const codeIn = (files) => [files, ...S.dependenciesOf(files).values()];

export function drawnWith(files, spec) {
  const shell = S.previewShell(spec);
  const code = [...codeIn(files), ...(shell ? codeIn(S.readCode(S.artifactDir('shell', shell.name))) : [])];
  return S.tokenValues([...new Set(code.flatMap((c) => [...S.usedTokenNames(c)]))].sort());
}

export function tokensSince(run) {
  if (run.kind === 'tokens' || run.approved || S.isDismissed(run)) return {};
  const found = run.variants.filter((v) => v.status === 'ready' && v.drawnWith).map((v) => [v.id, S.tokenChanges(v.drawnWith)]);
  return Object.fromEntries(found.filter(([, changes]) => changes.length));
}
