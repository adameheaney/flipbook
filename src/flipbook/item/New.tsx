import { useState } from 'react';
import { Copy, Plus } from '../icons';
import { useCopy } from '../shell/context';
import { Button, Field, Popover } from '../ui';
import { newAsk } from './newAsk';

export function New({ noun, example }: { noun: string; example: string }) {
  const copy = useCopy();
  const [text, setText] = useState('');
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
