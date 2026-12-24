import { to } from '../pages';
import { Back } from '../shared/Back';
import { Flippy } from '../shared/Flippy';
import { Page } from '../shared/Page';
import './missing.css';

export const Missing = () => (
  <Page now="missing">
    <section className="site-close site-missing" data-part="missing">
      <div>
        <Back of="close" />
        <Flippy />
        <h1>This page isn’t here</h1>
        <p>The address may be mistyped, or the page has moved.</p>
        <a href={to('home')} className="site-btn">Go to the home page</a>
      </div>
    </section>
  </Page>
);
