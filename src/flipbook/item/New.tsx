import { useSyncExternalStore } from 'react';
import { Plus } from '../icons';
import { openPopover, useDoor, useTools } from '../shell/context';
import { Field, Popover } from '../ui';
import { newAsk } from './newAsk';
import { ForAgent, useToAgent } from '../shell/ForAgent';

const NEW_EXAMPLES = {
  scene: 'A settings page, where people change their name and password. Give me three directions.',
  component: 'A date picker for choosing a delivery day. Give me two directions.',
};

export type NewNoun = keyof typeof NEW_EXAMPLES;

export function useNewAsk(noun: NewNoun) {
  const toAgent = useToAgent();
  const { drafts } = useTools();
  const draft = `new-${noun}`;
  const text = useSyncExternalStore(drafts.subscribe, () => drafts.get<string>(draft)) ?? '';
  const send = () => void toAgent(newAsk(noun, text)).then((copied) => copied && drafts.set(draft, null));
  return {
    field: <Field label="Say what you need. Your agent takes it from there." rows={5} value={text} placeholder={NEW_EXAMPLES[noun]} onChange={(words) => drafts.set(draft, words)} />,
    button: (done: () => void) => (
      <ForAgent look="main" disabled={!text.trim()} onClick={() => {
        send();
        done();
      }} />
    ),
  };
}

export function New({ noun }: { noun: NewNoun }) {
  const { field, button } = useNewAsk(noun);
  useDoor(`new-${noun}`, () => openPopover(`New ${noun}`));
  return (
    <Popover label={`New ${noun}`} icon={Plus} title={`New ${noun}`}>
      {(close) => <>{field}{button(close)}</>}
    </Popover>
  );
}
