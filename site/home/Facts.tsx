import { Code, FolderGit2, IdCard, LogIn, Plug, Terminal, Wallet } from 'lucide-react';
import { Named } from '../shared/Logos';

const FACTS = [
  ['repo', 'Works with your existing repo', 'Link the folder your React app is in. Your components and menu are already there, so designs come quicker.', FolderGit2],
  ['price', 'Zero payments, ever', 'No paid plan, no trial, nothing locked.', Wallet],
  ['tools', 'Bring your own skills and MCP servers', 'Whatever your agent already uses, it can use when it designs here.', Plug, ['Mobbin', 'craftwork.design', 'Impeccable', 'Taste']],
  ['harness', 'Any harness', 'These, or whichever one you use.', Terminal, ['Claude Code', 'T3', 'Hermes', 'Antigravity']],
  ['plan', 'Use your subscriptions', 'It runs on the plan you already pay for. No API key.', IdCard, ['Claude', 'ChatGPT']],
  ['account', 'No account', 'No sign-up and no login. Download it and open it.', LogIn],
  ['source', 'Source available', 'Read the code, change it, share it.', Code],
] as const;

export const Facts = () => (
  <section className="site-in site-facts" data-part="facts" aria-label="The key facts">
    <dl>
      {FACTS.map(([id, name, about, Icon, products]) => (
        <div key={id} data-fact={id}>
          <dt><Icon aria-hidden />{name}</dt>
          <dd>{products && <ul>{products.map((of) => <li key={of}><Named of={of} /></li>)}</ul>}<p>{about}</p></dd>
        </div>
      ))}
    </dl>
  </section>
);
