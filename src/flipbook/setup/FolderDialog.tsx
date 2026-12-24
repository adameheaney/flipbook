import { useCallback, useEffect, useRef, useState } from 'react';
import { startingWith, typedFolder } from '../../folderPath';
import { ChevronRight, Folder, HardDrive, House } from '../icons';
import { undoSaid } from '../shell/undoing';
import { useTools } from '../shell/context';
import { Button, Dialog, Field } from '../ui';
import { readSaid } from '../ui/failed';
import { trailOf, type Listing } from './folders';

type FolderDialogProps = { open: boolean; title: string; line: string; action: string; start: string; onPick: (path: string) => Promise<string>; onClose: () => void };

const PAUSE = 200;

export function FolderDialog({ open, title, line, action, start, onPick, onClose }: FolderDialogProps) {
  const { api } = useTools();
  const [at, setAt] = useState<Listing | null>(null);
  const [text, setText] = useState('');
  const [prefix, setPrefix] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const asked = useRef(0);
  const typing = useRef<ReturnType<typeof setTimeout>>(undefined);
  const list = useRef<HTMLUListElement>(null);

  const read = useCallback((dir: string) => api.get<Listing>(`folders?path=${encodeURIComponent(dir)}`), [api]);
  const show = useCallback((next: Listing, starts = '') => {
    setAt(next);
    setPrefix(starts);
    setError('');
  }, []);
  const browse = useCallback(
    async (dir: string, focus = false) => {
      const mine = ++asked.current;
      clearTimeout(typing.current);
      try {
        const next = await read(dir);
        if (mine !== asked.current) return;
        show(next);
        setText(next.path);
        if (focus) requestAnimationFrame(() => (list.current?.querySelector('button') ?? list.current)?.focus());
      } catch (e) {
        if (mine === asked.current) setError(readSaid(e));
      }
    },
    [read, show],
  );
  const follow = async (typed: string) => {
    const want = typedFolder(typed);
    if (!want) return;
    const mine = ++asked.current;
    const next = await read(want.exact).then(
      (found) => ({ found, starts: '' }),
      () => read(want.parent).then((found) => ({ found, starts: want.prefix }), () => null),
    );
    if (next && mine === asked.current) show(next.found, next.starts);
  };
  useEffect(() => {
    if (!open) return;
    setAt(null);
    setError('');
    setBusy(false);
    const mine = ++asked.current;
    void read(start).then(
      (next) => {
        if (mine !== asked.current) return;
        show(next);
        setText(next.path);
      },
      () => void (mine === asked.current && browse('')),
    );
    return () => {
      asked.current++;
      clearTimeout(typing.current);
    };
  }, [open, start, read, show, browse]);

  const pick = async () => {
    const path = text.trim();
    if (!path || busy) return;
    setBusy(true);
    setError('');
    const problem = await onPick(path).catch(undoSaid);
    setBusy(false);
    if (problem) setError(problem);
  };
  const steps = trailOf(at?.path ?? '');
  const rows = !at ? [] : at.path ? startingWith(at.folders, prefix).map((f) => ({ ...f, icon: Folder })) : at.places.map((p) => ({ ...p, icon: p.kind === 'home' ? House : HardDrive }));
  return (
    <Dialog
      open={open}
      title={title}
      onClose={onClose}
      actions={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button look="main" busy={busy} disabled={!text.trim()} onClick={() => void pick()}>{action}</Button>
        </>
      }
    >
      <div className="fb-folders">
        <p>{line}</p>
        <nav aria-label="Where you are">
          <button type="button" aria-current={!steps.length || undefined} onClick={() => void browse('')}>Computer</button>
          {steps.map((s, i) => (
            <span key={s.path}>
              <ChevronRight aria-hidden />
              <button type="button" aria-current={i === steps.length - 1 || undefined} onClick={() => void browse(s.path)}>{s.name}</button>
            </span>
          ))}
        </nav>
        <ul ref={list} tabIndex={-1} aria-label={at?.path ? `Folders in ${at.name}` : 'Places on this computer'} aria-busy={!at || undefined}>
          {rows.map(({ path, name, icon: Face }) => (
            <li key={path}>
              <button type="button" onClick={() => void browse(path, true)}>
                <Face aria-hidden />
                <span>{name}</span>
              </button>
            </li>
          ))}
          {at && !rows.length && <li>{prefix ? `Nothing in ${at.name} starts with “${prefix}”.` : `No folders inside ${at.name}.`}</li>}
        </ul>
        <Field
          label="Folder"
          value={text}
          spellCheck={false}
          error={error}
          onChange={(v) => {
            setText(v);
            setError('');
            clearTimeout(typing.current);
            typing.current = setTimeout(() => void follow(v), PAUSE);
          }}
          onEnter={() => void pick()}
        />
      </div>
    </Dialog>
  );
}
