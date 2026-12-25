import type { Site } from '../../directionCatalog';
import { Copy, Plug } from '../icons';
import { useCopy } from '../shell/context';
import { Button, Dialog } from '../ui';
import { OutLink } from './IdeaDialog';
import { ShotOrLetter } from './Pictures';
import { checkedOn, searchAsk, setupAsk } from './sites';

export function SiteDialog({ site, close }: { site: Site; close: () => void }) {
  const copy = useCopy();
  return (
    <Dialog
      open
      title={site.name}
      onClose={close}
      actions={
        <>
          {site.setup && <Button icon={Plug} onClick={() => void copy(setupAsk(site))}>{`Copy ${site.setup.kind} setup`}</Button>}
          <Button look="main" icon={Copy} onClick={() => void copy(searchAsk(site))}>Copy for your agent</Button>
        </>
      }
    >
      <div className="fb-about">
        <div className="fb-media" role="group" aria-label={site.name} tabIndex={-1} ref={(el) => el?.setAttribute('autofocus', '')}>
          <span aria-hidden="true"><ShotOrLetter image={site.image} name={site.name} /></span>
        </div>
        <p>{site.line}</p>
        <ul className="fb-traits">{site.needs.map((n) => <li key={n}>{n}</li>)}</ul>
        <OutLink href={site.link} />
        <h3>Try asking</h3>
        <p>{`${site.ask}.${site.hand ? ' Make it on the site first, then paste the request and add what you made.' : ''}`}</p>
        <h3>Cost</h3>
        <p>{site.cost}</p>
        <h3>Using what you find</h3>
        <p>{site.terms}</p>
        {site.setup && (
          <>
            <h3>{site.setup.kind === 'MCP' ? 'Your agent can search it' : 'Your agent can learn it'}</h3>
            <p>{`${site.setup.kind === 'MCP' ? 'It has an MCP' : 'It is a skill'} your agent can add for you.${site.setup.needs ? ` Needs: ${site.setup.needs}` : ''}`}</p>
          </>
        )}
        <p className="fb-checked">{`Checked on ${checkedOn(site.checked)}. Costs and terms can change, so look on the site.`}</p>
      </div>
    </Dialog>
  );
}
