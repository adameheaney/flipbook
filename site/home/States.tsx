import { useLayoutEffect, useRef, useState } from 'react';
import { Check, MapPin, Package, PackageOpen, Printer, WifiOff } from 'lucide-react';

type Id = 'normal' | 'loading' | 'empty' | 'error' | 'long';
const STATES: { id: Id; name: string; about: string }[] = [
  { id: 'normal', name: 'Normal', about: 'An order that’s paid and ready to pack.' },
  { id: 'loading', name: 'Loading', about: 'The connection is slow, so the order isn’t here yet.' },
  { id: 'empty', name: 'Empty', about: 'A new order with nothing in it.' },
  { id: 'error', name: 'Error', about: 'The order couldn’t be opened.' },
  { id: 'long', name: 'Long names', about: 'A customer and products with very long names.' },
];
const ITEMS = [
  { name: 'Stoneware mug', long: 'Hand-thrown stoneware mug with a speckled moss green glaze', note: 'Moss green', count: 4, price: '$112.00', tint: '#b9d0ae' },
  { name: 'Linen apron', long: 'Heavyweight washed linen apron with crossed back straps', note: 'Natural, one size', count: 2, price: '$128.00', tint: '#ead9bb' },
  { name: 'Oak serving board', long: 'Large oak serving board, oiled by hand, with a leather loop', note: 'Large', count: 1, price: '$96.00', tint: '#dcb184' },
  { name: 'Beeswax candles', long: 'Hand-dipped beeswax dinner candles from the Willamette Valley', note: 'Pack of six', count: 2, price: '$36.00', tint: '#efcf72' },
];
const STEPS = [['Paid', 'Dec 12, 9:41 AM'], ['Pack it', 'Nine things to pack'], ['Ship it', 'Buy a label'], ['Delivered', 'About 3 days']];

function Order({ id }: { id: Id }) {
  const long = id === 'long';
  if (id === 'empty' || id === 'error') {
    const Icon = id === 'empty' ? PackageOpen : WifiOff;
    return (
      <div data-message>
        <i><Icon /></i>
        <h3>{id === 'empty' ? 'Nothing to pack yet' : 'The order didn’t open'}</h3>
        <p>{id === 'empty' ? 'Add the first product to order #1049.' : 'Check your connection, then try again.'}</p>
        <b data-button>{id === 'empty' ? 'Add a product' : 'Try again'}</b>
      </div>
    );
  }
  if (id === 'loading') return (
    <div data-loading>
      <s /><div>{STEPS.map(([x]) => <s key={x} />)}</div>
      <div><s /><s /></div>
    </div>
  );
  return (
    <div>
      <header><h3>Order #1048</h3><em>Paid</em><em data-wait>Unfulfilled</em><span><b data-button="quiet"><Printer />Print slip</b><b data-button><Check />Mark as fulfilled</b></span></header>
      <ol>{STEPS.map(([name, note], i) => <li key={name}><i>{i ? i + 1 : <Check />}</i><b>{name}</b><span>{note}</span></li>)}</ol>
      <div>
        <section>
          <h4 role="presentation">Nine things to pack</h4>
          <ul>{ITEMS.map((x) => <li key={x.name}><i style={{ background: x.tint }}><Package /></i><p><b>{long ? x.long : x.name}</b>{x.note}</p><span>{x.count} ×</span><b>{x.price}</b></li>)}</ul>
        </section>
        <section>
          <h4 role="presentation">Customer</h4>
          <p><b>{long ? 'Maximiliana Featherstonehaugh-Wolverhampton' : 'Ada Lovelace'}</b>{long ? 'First order' : '4 orders so far'}</p>
          <p><MapPin />{long ? 'Apartment 1204, 48 Northwest Old Germantown Road, Portland, OR 97231' : '12 Mill Lane, Portland, OR 97209'}</p>
        </section>
      </div>
    </div>
  );
}

export function States() {
  const [order, setOrder] = useState([0, 1, 2, 3, 4]);
  const [phone, setPhone] = useState(false);
  const [dark, setDark] = useState(false);
  const pile = useRef<HTMLDivElement>(null);
  const left = useRef<number | null>(null);
  const pick = (i: number) => {
    if (i === order[0]) return;
    left.current = order[0];
    setOrder([i, ...order.slice(1).filter((x) => x !== i), order[0]]);
  };
  useLayoutEffect(() => {
    if (left.current === null) return;
    const sheets = [...pile.current!.children] as HTMLElement[];
    sheets.forEach((x) => x.getAnimations().forEach((a) => a.id === 'flip' && a.cancel()));
    const sheet = sheets[left.current];
    left.current = null;
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const steps = Array.from({ length: 25 }, (_, i) => {
      const t = i / 24;
      const out = Math.sin(Math.PI * t);
      return { offset: t, translate: `${out * 56}% ${-Math.sin(Math.PI * 2 * t) * 3}%`, zIndex: t < 0.5 ? 9 : 0 };
    });
    sheet.animate(steps, { id: 'flip', duration: 520, easing: 'cubic-bezier(0.45, 0.05, 0.3, 1)' });
  }, [order]);
  return (
    <section className="site-home-states" data-part="states">
      <h2>See more than the perfect version</h2>
      <p>A real page is sometimes slow, empty or broken. Your agent draws those moments too, so you can look at them before anything is built.</p>
      <form onSubmit={(e) => e.preventDefault()}>
        <fieldset>
          <legend>What to show</legend>
          {STATES.map(({ id, name }, i) => <label key={id}><input type="radio" name="state" checked={i === order[0]} onChange={() => pick(i)} /><span>{name}</span></label>)}
        </fieldset>
        <fieldset data-size>
          <legend>Size</legend>
          {['Laptop', 'Phone'].map((x, i) => <label key={x}><input type="radio" name="size" checked={phone === !!i} onChange={() => setPhone(!!i)} /><span>{x}</span></label>)}
        </fieldset>
        <fieldset>
          <legend>Theme</legend>
          {['Light', 'Dark'].map((x, i) => <label key={x}><input type="radio" name="theme" checked={dark === !!i} onChange={() => setDark(!!i)} /><span>{x}</span></label>)}
        </fieldset>
      </form>
      <p role="status">{STATES[order[0]].about}</p>
      <div ref={pile} inert aria-hidden="true" data-phone={phone || undefined} data-dark={dark || undefined}>
        {STATES.map(({ id }, i) => {
          const place = order.indexOf(i);
          return <article key={id} data-place={place} style={{ zIndex: 5 - place }}><div data-bar><b>NG</b>Northwind Goods</div><Order id={id} /></article>;
        })}
      </div>
      <p>Flipbook also draws each new design in the background and looks for problems, such as cut-off text and covered buttons. Your agent reads what it found and can fix it.</p>
    </section>
  );
}
