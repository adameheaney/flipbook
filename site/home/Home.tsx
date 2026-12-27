import { useRef } from 'react';
import { ArrowDown } from 'lucide-react';
import { Back } from '../shared/Back';
import { Facts } from './Facts';
import { Flippy, type FlippyHandle } from '../shared/Flippy';
import { Get, Page } from '../shared/Page';
import { Paint } from './Paint';
import { Repo } from './Repo';
import { Asked, Have } from './Rest';
import { Tour } from './Tour';
import './home.css';

export function Home({ at }: { at?: number }) {
  const flippy = useRef<FlippyHandle>(null);
  const repo = useRef<HTMLElement>(null);
  return (
    <Page now="home">
      <section className="site-hero" data-part="hero">
        <Paint />
        <div>
          <h1>Flip through designs<br />your AI agent makes.</h1>
          <p>Ask the agent you already use for a screen, get up to four working designs, and keep the one you like. They can use your app’s own colors and components.</p>
        </div>
        <Get />
      </section>
      <Facts />
      <section className="site-lead" data-part="lead">
        <Flippy awake={false} />
        <h2>Scroll to design a screen</h2>
        <p>You’ll go from a look to finished code, the way it works in the app.</p>
        <button type="button" onClick={() => repo.current!.scrollIntoView()}><ArrowDown aria-hidden />Skip this</button>
      </section>
      <Tour at={at} flippy={flippy} />
      <Repo still={at !== undefined} box={repo} />
      <Have />
      <Asked />
      <section className="site-close" data-part="close">
        <div>
          <Back of="close" />
          <Flippy awake={false} />
          <h2>No accounts or payment,<br />completely free</h2>
          <p>There is no sign-up, no paid plan, no trial and nothing locked.</p>
          <Get />
        </div>
      </section>
    </Page>
  );
}
