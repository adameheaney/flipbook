import { useEffect, useState, useSyncExternalStore } from 'react';
import { useAgents } from '../agents/Agents';
import { lastHeard } from '../agents/connect';
import { isDescribed } from '../setup/product';
import { useProduct } from '../setup/useProduct';
import { holding } from '../system/saved';
import { useSystems } from '../system/useSystems';
import { placeOf } from '../shell/address';
import { go } from '../shell/useAddress';
import { useLive, useTools } from '../shell/context';
import { Sheets, Trouble } from '../shell/States';
import { Button, Chip, Field, TextLink } from '../ui';
import { ASKED, askPhase, askedHere, stillAsked, type Asked } from './asked';
import { ForAgent, useToAgent } from '../shell/ForAgent';

type Asks = { title: string; line: string; ideas: string[]; say: (idea: string) => string };
const three = (x: string) => `${x}. Give me three directions.`;

export const FIRST_ASKS: Record<FirstKind, Asks> = {
  activity: { title: 'What should we design first?', line: 'Start with the screen people will see most.', ideas: ['The home page', 'The sign-in page', 'The settings page'], say: three },
  scenes: { title: 'No scenes yet', line: 'A scene is a whole page of your product, filled with real content.', ideas: ['The home page', 'The sign-in page', 'The page for one post'], say: three },
  components: { title: 'No components yet', line: 'Small pieces your scenes share. Your agent can also make them as a scene needs them.', ideas: ['A button', 'A text field', 'A card for one post'], say: (x) => `${x}, with every state. Give me three directions.` },
  shells: { title: 'No app shell yet', line: 'The frame around every scene: the header, the menu, the footer.', ideas: ['A bar across the top', 'A menu down the side'], say: (x) => `An app shell with ${x[0].toLowerCase()}${x.slice(1)}. Give me two directions.` },
};

const FOR_AN_APP: Record<string, string> = {
  'Redesign a screen': 'Redesign my home page and keep everything it does. Give me three directions.',
  'Add a new screen': 'Design a new settings page. Give me three directions.',
  'Try a new look for a component': 'Try a new look for my button, with every state. Give me three directions.',
};
const APP_ASKS: Asks = { title: 'What should we design first?', line: 'Your agent draws it with the components you linked.', ideas: Object.keys(FOR_AN_APP), say: (x) => FOR_AN_APP[x] };

export type FirstKind = 'activity' | 'scenes' | 'components' | 'shells';
const HELD = { components: 'component', shells: 'shell' } as const;

export function FirstAsk({ kind, linked }: { kind: FirstKind; linked?: boolean }) {
  const toAgent = useToAgent();
  const { data: saved } = useSystems();
  const offered = kind !== 'activity' && kind !== 'scenes' && holding(saved?.systems, HELD[kind]).length > 0;
  const { drafts, live, toasts } = useTools();
  const { runs, project } = useLive();
  const product = useProduct(false);
  const about = Boolean(linked) && !isDescribed(project!.product);
  const asked = askedHere(stillAsked(useSyncExternalStore(drafts.subscribe, () => drafts.get<Asked>(ASKED)), runs), kind);
  const { data: agents } = useAgents(Boolean(asked));
  const [text, setText] = useState(asked?.text ?? '');
  const over = () => drafts.set(ASKED, null);
  useEffect(
    () => () => {
      const left = drafts.get<Asked>(ASKED);
      if (left && !stillAsked(left, live.get().runs)) drafts.set(ASKED, null);
    },
    [drafts, live],
  );
  const { title, line, ideas, say } = linked ? APP_ASKS : FIRST_ASKS[kind];
  const ask = async () => {
    if (!(await toAgent(`Use Flipbook: ${text.trim()}`))) return;
    drafts.set(ASKED, { kind, text, at: Date.now(), waited: 0 });
    if (about && product.words.trim() && !(await product.save())) toasts.show({ text: 'Copied, but the line about your app wasn’t saved. Add it in Direction', bad: true });
  };
  if (asked) {
    const heard = lastHeard(agents);
    const quiet = askPhase(asked, heard, Date.now()) === 'quiet';
    return (
      <div className="fb-first" data-asked>
        <div>
          <section data-ground="panel" role={quiet ? undefined : 'status'}>
            {quiet ? (
              <Trouble title="Your agent went quiet" line="Nothing has come in for a while. Check its chat first, it may be waiting for an answer from you.">
                <Button look="main" onClick={over}>Ask again</Button>
                <Button onClick={() => drafts.set(ASKED, { ...asked, waited: Date.now() })}>Keep waiting</Button>
              </Trouble>
            ) : (
              <>
                <Sheets />
                <p>{heard > asked.at ? 'Your agent is on it. You can look away.' : 'Paste it in your agent’s chat. The designs land here.'}</p>
                <TextLink onClick={over}>Ask for something else</TextLink>
              </>
            )}
          </section>
        </div>
      </div>
    );
  }
  return (
    <div className="fb-first" data-kind={kind} data-about={about || undefined}>
      <div>
        <section data-ground="panel">
          <h1>{title}</h1>
          <p>{line}</p>
          <Field label="What to design" rows={3} value={text} onChange={setText} placeholder="Say what you need, or start from one of these" />
          <div className="fb-first-ideas">
            {ideas.map((x) => <Chip key={x} on={text === say(x)} onClick={() => setText(say(x))}>{x}</Chip>)}
          </div>
          {about && <Field label="What your app is and who it’s for (optional)" value={product.words} error={product.error} onChange={(words) => product.set({ words })} />}
          <ForAgent look="main" disabled={!text.trim()} onClick={() => void ask()} />
          {offered && <TextLink onClick={() => go(placeOf('saved'))}>Or add some from a design system you saved</TextLink>}
        </section>
      </div>
    </div>
  );
}
