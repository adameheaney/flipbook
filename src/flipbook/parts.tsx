import { useState } from 'react';
import type { ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/figtree/index.css';
import '@fontsource-variable/outfit/index.css';
import './tokens.generated.css';
import './base.css';
import './ui/ui.css';
import './parts.css';
import { Button, Chip, Dialog, Dot, Field, IconButton, Kbd, Menu, Note, Row, SearchField, Segments, Switch, TextLink, Toaster, createToasts } from './ui';
import { BookOpen, Check, Compass, ExternalLink, Laptop, ListChecks, Moon, Plus, RefreshCw, Smartphone, Sun, Tablet, Trash2, Undo2, X } from './icons';

const toasts = createToasts();
const nothing = () => {};
const LONG = `Use Flipbook: fix these in my design, and tell me before you change how anything looks.\n\n${Array.from({ length: 24 }, (_, i) => `- Line ${i + 1}: the text on the card is hard to read on its background.`).join('\n')}`;

const Part = ({ name, about, children }: { name: string; about: string; children: ReactNode }) => (
  <section>
    <header>
      <h2>{name}</h2>
      <p>{about}</p>
    </header>
    <div>{children}</div>
  </section>
);
const Line = ({ gray, children }: { gray?: boolean; children: ReactNode }) => <div className="parts-line" data-ground={gray ? 'gray' : 'panel'}>{children}</div>;

const SIZES = [
  { id: 'phone', label: 'Phone', note: '390', icon: Smartphone },
  { id: 'tablet', label: 'Tablet', note: '768', icon: Tablet },
  { id: 'laptop', label: 'Laptop', note: '1440', icon: Laptop },
];

function Buttons({ gray }: { gray?: boolean }) {
  return (
    <Line gray={gray}>
      <Button look="main" onClick={nothing}>Open folder</Button>
      <Button onClick={nothing}>Copy it</Button>
      <Button look="approve" icon={Check} onClick={nothing}>Approve A</Button>
      <Button look="danger" icon={X} onClick={nothing}>Dismiss</Button>
      <Button busy>Connecting</Button>
      <Button disabled>Approve</Button>
    </Line>
  );
}

function Parts() {
  const [dark, setDark] = useState(false);
  const [show, setShow] = useState<'one' | 'all'>('one');
  const [theme, setTheme] = useState<'light' | 'dark'>('light');
  const [size, setSize] = useState('laptop');
  const [chip, setChip] = useState('hover');
  const [guide, setGuide] = useState(true);
  const [name, setName] = useState('');
  const [folder, setFolder] = useState('C:\\Repos\\the-margin');
  const [find, setFind] = useState('Button');
  const [ask, setAsk] = useState(false);
  const [row, setRow] = useState('brief');
  const [smile, setSmile] = useState(0);
  const now = SIZES.find((s) => s.id === size)!;
  const turn = (on: boolean) => {
    setDark(on);
    document.documentElement.dataset.theme = on ? 'dark' : 'light';
  };
  const sizes = SIZES.map((s) => ({ ...s, checked: s.id === size, run: () => setSize(s.id) }));
  return (
    <main>
      <div className="parts-top">
        <Note size={56} smile={smile} />
        <h1>Basic components</h1>
        <Segments label="Theme" value={dark ? 'dark' : 'light'} onChange={(v) => turn(v === 'dark')} options={[{ id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }]} />
      </div>
      <Part name="Button" about="One main button per screen. On the gray page the plain ones turn white.">
        <Buttons />
        <Buttons gray />
        <Line>
          <Button size="lg" look="main">Start something new</Button>
          <Button size="lg">Bring an app I have</Button>
          <TextLink href="#agents">Use a different agent</TextLink>
        </Line>
      </Part>
      <Part name="Icon button" about="Always has a name, shown when you point at it or reach it with the keyboard.">
        <Line>
          <IconButton label="New" icon={Plus} hint="N" />
          <IconButton label="Pressed" icon={Compass} pressed />
          <IconButton label="Not now" icon={Undo2} disabled />
        </Line>
        <Line gray>
          <IconButton label="Draw again" icon={RefreshCw} />
          <IconButton label="Open in its own tab" icon={ExternalLink} />
        </Line>
      </Part>
      <Part name="Tabs and choices" about="One of a few. Arrow keys move between them.">
        <Line>
          <Segments label="Show" value={show} onChange={setShow} options={[{ id: 'one', label: 'One at a time' }, { id: 'all', label: 'All' }]} />
        </Line>
        <Line gray>
          <Segments label="Design theme" value={theme} onChange={setTheme} options={[{ id: 'light', label: 'Light', icon: Sun }, { id: 'dark', label: 'Dark', icon: Moon }]} />
        </Line>
        <Line>
          {['Hover', 'Focus visible', 'Pressed', 'Loading', 'Disabled'].map((x) => <Chip key={x} on={chip === x.toLowerCase()} onClick={() => setChip(x.toLowerCase())}>{x}</Chip>)}
        </Line>
      </Part>
      <Part name="Switch" about="For a setting that takes effect at once.">
        <Line>
          <Switch label="Design guide" on={guide} onChange={setGuide} />
          <Switch label="Off for now" on={false} onChange={nothing} disabled />
        </Line>
      </Part>
      <Part name="Fields" about="A label on top, help or what went wrong below.">
        <div className="parts-fields">
          <Field label="Name" value={name} onChange={setName} placeholder="The Margin" help="You can change it later." />
          <Field label="Where is it now?" value={folder} onChange={setFolder} error="There is no folder there." />
          <Field label="What should it feel like?" value="" onChange={nothing} rows={3} placeholder="A printed journal that happens to be on a screen." />
          <SearchField label="Find a component" value={find} onChange={setFind} />
        </div>
      </Part>
      <Part name="Menu" about="Opens under its button. Arrow keys, first letters and Escape all work.">
        <Line gray>
          <Menu label="Size" text={now.label} icon={now.icon} items={sizes} />
        </Line>
        <Line>
          <Menu label="New" icon={Plus} items={[{ id: 'copy', label: 'Copy the request', icon: BookOpen, run: nothing }, { id: 'none', label: 'Nothing here yet', disabled: true, run: nothing }, { id: 'gone', label: 'Delete round', icon: Trash2, danger: true, run: () => setAsk(true) }]} />
        </Line>
      </Part>
      <Part name="List row" about="What the column beside the navigation is made of.">
        <div className="parts-rows">
          <Row title="Product" note="What it is and who for" icon={BookOpen} current={row === 'product'} action={<IconButton label="Copy" icon={ExternalLink} onClick={nothing} />} onClick={() => setRow('product')} />
          <Row title="Design brief" note="How it should look and feel" icon={Compass} current={row === 'brief'} onClick={() => setRow('brief')} />
          <Row title="Rules" note="6 your agent always follows" icon={ListChecks} current={row === 'rules'} end={<Dot label="New" />} onClick={() => setRow('rules')} />
          <Row title="Feed" current={row === 'feed'} end={<Kbd>1</Kbd>} onClick={() => setRow('feed')} />
        </div>
      </Part>
      <Part name="Dialog" about="Only for something that needs a yes. Escape or a click outside closes it.">
        <Line>
          <Button look="danger" icon={Trash2} onClick={() => setAsk(true)}>Delete round</Button>
        </Line>
        <Dialog open={ask} title="Delete this round?" onClose={() => setAsk(false)} actions={<><Button onClick={() => setAsk(false)}>Keep it</Button><Button look="danger" onClick={() => { setAsk(false); toasts.show({ text: 'Round deleted', action: { label: 'Undo', run: nothing } }); }}>Delete</Button></>}>
          <p>Its three designs go with it. You can undo this.</p>
        </Dialog>
      </Part>
      <Part name="Message" about="Says what just happened. It waits while you point at it.">
        <Line>
          <Button onClick={() => toasts.show({ text: 'Copied. Paste it in your agent’s chat' })}>Plain</Button>
          <Button onClick={() => toasts.show({ text: 'Address copied', detail: 'http://127.0.0.1:5199/mcp' })}>With what was copied</Button>
          <Button onClick={() => toasts.show({ text: 'Copied. Paste it in your agent’s chat', detail: LONG })}>Copied, a long one</Button>
          <Button onClick={() => toasts.show({ text: 'Dismissed', action: { label: 'Undo', run: nothing } })}>With Undo</Button>
          <Button onClick={() => toasts.show({ text: 'Couldn’t save that. Nothing changed.', bad: true, action: { label: 'Try again', run: nothing } })}>Went wrong</Button>
        </Line>
      </Part>
      <Part name="The note" about="The logo first, a small companion second. It nods when a design is approved.">
        <Line>
          <Note size={76} smile={smile} />
          <Note size={76} asleep />
          <Button onClick={() => setSmile((n) => n + 1)}>Nod</Button>
        </Line>
      </Part>
      <Toaster toasts={toasts} />
    </main>
  );
}

document.documentElement.dataset.theme = 'light';
createRoot(document.getElementById('root')!).render(<Parts />);
