import { useRef, useState } from 'react';
import { ArrowDown } from 'lucide-react';
import { Back } from '../shared/Back';
import { Facts } from './Facts';
import { Flippy, type FlippyHandle } from '../shared/Flippy';
import { Intro } from './Intro';
import { Get, Page } from '../shared/Page';
import { Paint } from './Paint';
import { Repo } from './Repo';
import { Asked, Have } from './Rest';
import { Tour } from './Tour';
import './home.css';

export function Home() {
  const [arriving, setArriving] = useState(true);
  const logo = useRef<FlippyHandle>(null);
  const flippy = useRef<FlippyHandle>(null);
  const repo = useRef<HTMLElement>(null);
  return (
    <>
      <Page now="home" logo={logo} arriving={arriving}>
        <section className="site-hero" data-part="hero">
          <Paint />
          <div>
            <h1>A window into<br />your app’s design system.</h1>
            <p>See your colors, components and screens in one place, and work on them with any agent until your app looks like one app.</p>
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
        <Tour flippy={flippy} />
        <Repo box={repo} />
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
      <Intro guide={logo} onDone={() => setArriving(false)} />
    </>
  );
}
