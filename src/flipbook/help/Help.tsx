import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { ReactNode } from 'react';
import type { DesignGuide } from '../../api';
import type { BriefPreview } from '../../helpTypes';
import type { Artifact } from '../../types';
import { DocHead } from '../direction/Heads';
import { Copy, ExternalLink } from '../icons';
import { addressOf, placeOf } from '../shell/address';
import { commitAsk } from '../shell/asks';
import { useCopy, useLive, useTools } from '../shell/context';
import { inDesktop } from '../shell/desktop';
import { spoken } from '../shell/places';
import { TryAgain } from '../shell/States';
import { useAnswer } from '../shell/useAnswer';
import { Button, Kbd, Menu, TextLink } from '../ui';
import { reportLink, type About } from './report';
import { FIXES, STEPS, TOGETHER, TOLD, WORDS, WRITE_KEYS, designKeys, toolsText, type AgentText, type Step } from './words';
import { ForAgent, useToAgent } from '../shell/ForAgent';

export type HelpTab = 'how' | 'together' | 'told' | 'fix' | 'words' | 'keys';
type PageProps = { at: string; onList?: () => void };

function Fold({ title, open = false, children }: { title: string; open?: boolean; children: ReactNode }) {
  const box = useRef<HTMLDetailsElement>(null);
  const [seen, setSeen] = useState(open);
  useEffect(() => {
    if (open) box.current?.scrollIntoView({ block: 'start' });
  }, [open]);
  return (
    <details ref={box} className="fb-answer" open={open} onToggle={(e) => e.currentTarget.open && setSeen(true)}>
      <summary>{title}</summary>
      {seen && <div>{children}</div>}
    </details>
  );
}

const Steps = ({ list }: { list: Step[] }) => (
  <ol className="fb-steps">
    {list.map((s) => (
      <li key={s.title}>
        <h2>{s.title}</h2>
        <div>
          <small>{s.who}</small>
          <p>{s.text}</p>
        </div>
      </li>
    ))}
  </ol>
);

const How = ({ onList }: PageProps) => (
  <>
    <DocHead title="How a round works" line="Your own agent is the designer. You ask in its chat, and pick here." onList={onList} />
    <Steps list={STEPS} />
  </>
);

function Together({ onList }: PageProps) {
  const { workspace } = useLive();
  const toAgent = useToAgent();
  return (
    <>
      <DocHead title="Working with someone" line="Your design system is plain files, so you share it the way you share code." onList={onList} />
      <Steps list={TOGETHER} />
      {workspace?.current.path && <ForAgent onClick={() => void toAgent(commitAsk)} />}
      <header className="fb-doc-part">
        <h2>Someone without Flipbook</h2>
        <p>Open a design or a flow, choose Share, then Save as a file. It opens in any browser.</p>
      </header>
    </>
  );
}

type AnswerProps<T> = { now: { data: T | null; error: string; load: () => Promise<void> }; children: (data: T) => ReactNode };
function Answer<T>({ now, children }: AnswerProps<T>) {
  if (now.data) return children(now.data);
  if (!now.error) return <p role="status">Reading it</p>;
  return (
    <div role="alert">
      <p>This couldn’t be read. {now.error}</p>
      <TryAgain main={false} then={now.load} />
    </div>
  );
}

function Verbatim({ about, text }: { about: ReactNode; text: string }) {
  const copy = useCopy();
  return (
    <>
      <p>{about}</p>
      <div className="fb-verbatim-do">
        <Button icon={Copy} onClick={() => void copy(text, 'Copied')}>Copy it</Button>
      </div>
      <pre className="fb-verbatim" tabIndex={0}>{text}</pre>
    </>
  );
}

function Guide() {
  const guide = useAnswer<DesignGuide>('design-guide', 'product');
  return (
    <Answer now={guide}>
      {(g) => (
        <Verbatim
          text={g.text}
          about={
            <>
              {!g.on ? 'Turned off, so no round carries it.' : g.source === 'workspace' ? 'Yours, from design-guide.md in the workspace. Every design round carries it.' : 'Flipbook’s own. Every design round carries it, and your direction wins over it.'}{' '}
              <TextLink href={addressOf(placeOf('settings'))}>Change it in Settings</TextLink>
            </>
          }
        />
      )}
    </Answer>
  );
}

function BriefOf({ item }: { item: Artifact }) {
  const brief = useAnswer<BriefPreview>(`help/brief?kind=${encodeURIComponent(item.kind)}&name=${encodeURIComponent(item.name)}`);
  return <Answer now={brief}>{(b) => <Verbatim about={b.note} text={b.text} />}</Answer>;
}

function Brief({ items }: { items: Artifact[] }) {
  const [pick, setPick] = useState('');
  const keyOf = (a: Artifact) => `${a.kind}/${a.name}`;
  const item = items.find((a) => keyOf(a) === pick) ?? items[0];
  const menu = <Menu label="The brief for" text={spoken(item.name)} items={items.map((a) => ({ id: keyOf(a), label: spoken(a.name), checked: a === item, run: () => setPick(keyOf(a)) }))} />;
  return <><div>{menu}</div><BriefOf key={keyOf(item)} item={item} /></>;
}

function Told({ at, onList }: PageProps) {
  const { project } = useLive();
  const text = useAnswer<AgentText>('help/agent');
  const items = [...project!.artifacts].sort((a, b) => a.name.localeCompare(b.name));
  return (
    <>
      <DocHead title="What your agent is told" line="With your request, it gets these. Change one and the next round follows it." onList={onList} />
      {TOLD.map((t) => (
        <section key={t.title}>
          <h2><TextLink href={t.href}>{t.title}</TextLink></h2>
          <div className="fb-words"><p>{t.text}</p></div>
        </section>
      ))}
      <header className="fb-doc-part">
        <h2>Word for word</h2>
        <p>What Flipbook itself says to your agent.</p>
      </header>
      <Fold title="When it connects"><Answer now={text}>{(t) => <Verbatim about="It gets this before it calls anything." text={t.instructions} />}</Answer></Fold>
      <Fold title="The tools it can use"><Answer now={text}>{(t) => <Verbatim about={`All ${t.tools.length}, with what each says about itself.`} text={toolsText(t.tools)} />}</Answer></Fold>
      {items.length > 0 && <Fold title="The brief for a design"><Brief items={items} /></Fold>}
      <Fold title="The design guide" open={at === 'guide'}><Guide /></Fold>
      <Fold title="How to write a design"><Answer now={text}>{(t) => <Verbatim about="It comes with every design round. When the answer would get too long, your agent is told to ask for it." text={t.format} />}</Answer></Fold>
      <Fold title="How to write tokens"><Answer now={text}>{(t) => <Verbatim about="It comes with every round of tokens." text={t.tokens} />}</Answer></Fold>
    </>
  );
}

function Fixes({ at, onList }: PageProps) {
  const copy = useCopy();
  const about = useAnswer<About>('help/about');
  return (
    <>
      <DocHead title="When something’s wrong" line="What you see, and what to do." onList={onList} />
      {FIXES.map((f) => (
        <Fold key={f.id} title={f.title} open={f.id === at}>
          <p>{f.see}</p>
          <ul>{f.does.map((d) => <li key={d}>{d}</li>)}</ul>
          {(f.go || f.say) && (
            <div className="fb-verbatim-do">
              {f.go && <TextLink href={f.go.href}>{f.go.label}</TextLink>}
              {f.say && <Button icon={Copy} onClick={() => void copy(f.say!)}>Copy what to say</Button>}
            </div>
          )}
        </Fold>
      ))}
      <header className="fb-doc-part">
        <h2>Still stuck?</h2>
        <p>Tell us on GitHub. The form has your Flipbook version and kind of computer filled in. Nothing is sent until you send it there, and everyone can read it.</p>
      </header>
      <a className="fb-btn" data-look="plain" data-size="md" href={reportLink(about.data, inDesktop())} target="_blank" rel="noreferrer"><ExternalLink aria-hidden />Report a problem</a>
    </>
  );
}

const Words = ({ onList }: PageProps) => (
  <>
    <DocHead title="Words" line="What Flipbook means by them." onList={onList} />
    {WORDS.map((w) => (
      <section key={w.word}>
        <h2>{w.word}</h2>
        <div className="fb-words"><p>{w.text}</p></div>
      </section>
    ))}
  </>
);

const KeyList = ({ list }: { list: [string[], string][] }) => (
  <dl className="fb-keys">
    {list.map(([keys, label]) => (
      <div key={label}>
        <dt>{keys.map((k) => <Kbd key={k}>{k}</Kbd>)}</dt>
        <dd>{label}</dd>
      </div>
    ))}
  </dl>
);

function Keys({ onList }: PageProps) {
  const { shortcuts, singleKeys } = useTools();
  const singles = useSyncExternalStore(singleKeys.subscribe, singleKeys.get);
  const list = useSyncExternalStore(shortcuts.subscribe, shortcuts.get).filter((s) => s.label);
  return (
    <>
      <DocHead title="Keys" line={singles ? 'They work anywhere, except while you type.' : 'Keys that work on their own are off, in Settings, App. These still work.'} onList={onList} />
      <KeyList list={list.map((s) => [s.keys.replace('Escape', 'Esc').split('+'), s.label])} />
      <h2 className="fb-keys-title">While you look at a design</h2>
      <KeyList list={designKeys(singles)} />
      <h2 className="fb-keys-title">While you write</h2>
      <KeyList list={WRITE_KEYS} />
    </>
  );
}

const PAGES = { how: How, together: Together, told: Told, fix: Fixes, words: Words, keys: Keys };

export function HelpPage({ tab, at, onList }: PageProps & { tab: HelpTab }) {
  const Shown = PAGES[tab];
  return <article className="fb-doc fb-help" data-ground="panel"><Shown at={at} onList={onList} /></article>;
}
