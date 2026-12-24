export const Changed = ({ what, how }: { what: string; how: 'changed' | 'gone' }) => (
  <p role="alert" className="fb-doc-changed">This {what} {how === 'gone' ? 'was deleted' : 'changed'} while you were writing, so nothing is saved yet.</p>
);
