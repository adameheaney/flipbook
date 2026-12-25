import { Button, Dialog, Field } from '../ui';
import { foundAsk, type Found } from './sites';
import { ForAgent, useToAgent } from '../shell/ForAgent';

type Props = { found: Found; put: (found: Found) => void; close: () => void; done: () => void };

export function FoundDialog({ found, put, close, done }: Props) {
  const toAgent = useToAgent();
  const ready = Boolean(found.what.trim() && found.found.trim());
  const send = async () => {
    if (ready && (await toAgent(foundAsk(found)))) done();
  };
  return (
    <Dialog open title="Use something you found" onClose={close} actions={<><Button onClick={close}>Cancel</Button><ForAgent look="main" disabled={!ready} onClick={() => void send()} /></>}>
      <Field label="What do you want from it?" value={found.what} onChange={(what) => put({ ...found, what })} placeholder="A header background for the sign-in page" maxLength={300} autoFocus onEnter={() => void send()} />
      <Field label="Paste its link, code or prompt" rows={8} value={found.found} onChange={(text) => put({ ...found, found: text })} help="Your agent rebuilds it in your tokens and shows it as options." onEnter={() => void send()} />
    </Dialog>
  );
}
