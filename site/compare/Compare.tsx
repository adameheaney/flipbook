import { Back } from '../shared/Back';
import { Flippy } from '../shared/Flippy';
import { Flips, Kept, Match } from './Live';
import { Get, Page } from '../shared/Page';
import { Tools } from './Tools';
import './compare.css';

export function Compare({ accent, tool }: { accent?: number; tool?: number }) {
  return (
    <Page now="compare">
      <section className="site-open" data-part="opening">
        <Back of="board" />
        <div className="site-in">
          <div>
            <h1>What makes Flipbook different</h1>
            <p>There’s no canvas to learn. You ask your own agent for a screen, flip through up to four designs of it, and pick one before any of your app’s code changes.</p>
            <p>It’s quick, because it uses the code already on your computer: your own components, inside your app’s own menu.</p>
            <p><b>Completely free. No account.</b></p>
          </div>
          <Flips />
        </div>
      </section>
      <section className="site-in site-job" data-part="job">
        <h2>It does one job</h2>
        <div>
          <p>Figma is made for designers and design teams. Lovable and v0 are for creating whole apps. Flipbook is only for design done by your agent and guided by you.</p>
          <p>It’s completely free, with no paid plan, and there’s no account to make. To start, download it, connect your agent and ask for a screen. If you can describe what you want, you can use it.</p>
        </div>
      </section>
      <Kept />
      <Tools tool={tool} />
      <Match accent={accent} />
      <section className="site-in site-limits" data-part="limits">
        <h2>What Flipbook can’t do</h2>
        <ul>
          <li><b>Draw by hand.</b> There are no drawing tools. You ask, compare and comment.</li>
          <li><b>Work as a team.</b> It’s for one person on one computer. You can send a design as a file, but not work on it together.</li>
          <li><b>Run your app.</b> It doesn’t build, host or publish anything.</li>
          <li><b>Link components that aren’t React.</b> For other apps, your agent makes stand-ins.</li>
        </ul>
      </section>
      <section className="site-close" data-part="close">
        <div>
          <Back of="close" />
          <Flippy awake={false} />
          <h2>Try it on your own app</h2>
          <p>Completely free, with no account to make.</p>
          <Get />
        </div>
      </section>
    </Page>
  );
}
