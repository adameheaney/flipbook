import { Back } from '../shared/Back';
import { Flippy } from '../shared/Flippy';
import { Get, Page } from '../shared/Page';
import { Plans, Same } from './Plans';
import { Asked, Why } from './Rest';
import './pricing.css';

export function Pricing() {
  return (
    <Page now="pricing">
      <Plans />
      <Same />
      <Why />
      <Asked />
      <section className="site-close" data-part="close">
        <div>
          <Back of="close" />
          <Flippy awake={false} />
          <h2>Yours for $0</h2>
          <p>No card, no account and no trial to cancel.</p>
          <Get />
        </div>
      </section>
    </Page>
  );
}
