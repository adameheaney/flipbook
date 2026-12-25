import { useState } from 'react';
import { Copy, Plus } from '../icons';
import { openPopover, useCopy, useDoor } from '../shell/context';
import { Button, Field, Popover } from '../ui';
import { newAsk } from './newAsk';

export function New({ noun, example }: { noun: 'scene' | 'component'; example: string }) {
  const copy = useCopy();
  const [text, setText] = useState('');
  useDoor(`new-${noun}`, () => openPopover(`New ${noun}`)?.showPopover());
  return (
    <Popover label={`New ${noun}`} icon={Plus} title={`New ${noun}`}>
      {(close) => (
        <>
          <Field label="Say what you need. Your agent takes it from there." rows={5} value={text} placeholder={example} onChange={setText} />
          <Button look="main" icon={Copy} disabled={!text.trim()} onClick={() => {
            void copy(newAsk(noun, text)).then((copied) => copied && setText(''));
            close();
          }}>Copy for your agent</Button>
        </>
      )}
    </Popover>
  );
}
