import { Check } from 'lucide-react';
import { Clip } from './Clip';
import { Get } from '../shared/Page';
import { Stack } from '../shared/Stack';

const FACTS = ['Free', 'No account', 'Source available', 'Runs on your computer'];

export const Hero = ({ still }: { still: boolean }) => (
  <section className="site-home-hero" data-part="hero">
    <Stack />
    <div data-words data-room>
      <h1>Flipbook is a free workspace for your app’s design. It lives in your project.</h1>
      <ul>{FACTS.map((x) => <li key={x}><i><Check aria-hidden /></i>{x}</li>)}</ul>
      <p>It keeps your colors, components, screens and design rules in one place. Your own AI agent designs from them, and you pick the designs to keep.</p>
      <p>There’s no canvas and no design software to learn. It’s for people who care how their app looks but never trained as designers.</p>
      <Get />
    </div>
    <Clip still={still} />
  </section>
);
