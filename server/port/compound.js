const el = (part, attrs = {}, ...kids) => ({ part, attrs, kids: kids.flat().filter(Boolean) });

export function composeParts(name, parts, { overlay = false } = {}) {
  const bySuffix = new Map(parts.map((p) => [p.suffix, p]));
  const has = (s) => bySuffix.has(s);
  const first = (...list) => list.find(has);
  const some = (s, attrs, ...kids) => (s && has(s) ? el(s, attrs, ...kids) : null);
  const label = first('Title', 'Heading');
  const note = first('Description', 'Subtitle');
  const body = first('Body', 'Panel');
  const foot = first('Footer', 'Actions');
  const header = () => {
    const inside = [some(label, {}, 'Team access'), some(note, {}, 'Choose who can see this project.')].filter(Boolean);
    return has('Header') ? [el('Header', {}, inside.length ? inside : 'Team access')] : inside;
  };
  const items = (attrs = () => ({})) => {
    if (!has('Item')) return [];
    const item = (value, text) => el('Item', attrs(value), text);
    return [some('Label', {}, 'Project'), item('rename', 'Rename'), item('share', 'Share'), some('Separator'), item('archive', 'Archive')];
  };
  const inside = () => [...header(), some(body, {}, 'Everyone on the team can open it.'), ...items(), some(foot, {}, 'Updated today')].filter(Boolean);
  const filled = (list, text) => (list.length ? list : [text]);
  const value = (v) => ({ value: v });
  const panel = first('Content', 'Panel');

  const shape = () => {
    if (has('Row') && has('Cell')) {
      const cells = (kind, texts) => el('Row', {}, texts.map((t) => el(kind, {}, t)));
      const rows = [cells('Cell', ['Website', 'Active']), cells('Cell', ['Mobile app', 'Paused'])];
      return { kids: [some('Header', {}, cells(has('Head') ? 'Head' : 'Cell', ['Project', 'Status'])), ...(has('Body') ? [el('Body', {}, rows)] : rows)] };
    }
    if (has('List') && has('Trigger') && panel) {
      const tabs = [['overview', 'Overview'], ['activity', 'Activity']];
      return { attrs: { defaultValue: 'overview' }, kids: [el('List', {}, tabs.map(([v, t]) => el('Trigger', value(v), t))), ...tabs.map(([v, t]) => el(panel, value(v), `${t} of the project.`))] };
    }
    if (/Accordion|Disclosure/.test(name) && has('Item') && has('Trigger') && panel) {
      const rows = [['access', 'Who has access?'], ['billing', 'How is it billed?']];
      return { attrs: { type: 'single', collapsible: true, defaultValue: 'access' }, kids: rows.map(([v, t]) => el('Item', value(v), el('Trigger', {}, t), el(panel, {}, 'Everyone on the team.'))) };
    }
    if (has('Trigger') && has('Value') && has('Content') && has('Item')) {
      return { kids: [el('Trigger', {}, el('Value', { placeholder: 'Choose an action' })), el('Content', {}, items(value))] };
    }
    if (has('Content') && (has('Trigger') || overlay)) return { opens: !/Alert/.test(name), kids: [some('Trigger', {}, 'Open'), el('Content', {}, filled(inside(), 'Everyone on the team can open it.'))] };
    if (/(Radio|Toggle)Group$/.test(name) && has('Item')) {
      return { attrs: { ...(/Toggle/.test(name) ? { type: 'single' } : {}), defaultValue: 'week' }, kids: [['day', 'Day'], ['week', 'Week']].map(([v, t]) => el('Item', { ...value(v), 'aria-label': t }, /Toggle/.test(name) ? t : null)) };
    }
    if (has('Fallback')) return { kids: [el('Fallback', {}, 'AB')] };
    const kids = [...header(), some('Content', {}, 'Everyone on the team can open it.'), some(body, {}, 'Everyone on the team can open it.'), ...(has('List') && has('Item') ? [el('List', {}, items())] : items()), some('Action', {}, 'Undo'), some(foot, {}, 'Updated today')].filter(Boolean);
    return kids.length ? { kids } : null;
  };

  const complete = (node) => {
    if (typeof node === 'string') return true;
    const p = bySuffix.get(node.part);
    const missing = (p.props || []).some((x) => x.optional === false && x.name !== 'children' && !(x.name in node.attrs));
    return !missing && node.kids.every(complete);
  };
  const got = shape();
  const drawn = got && { attrs: got.attrs || {}, opens: Boolean(got.opens), kids: got.kids.filter(Boolean) };
  const fits = drawn && drawn.kids.every(complete);
  return { body: fits ? drawn : null, provider: has('Provider') && complete(el('Provider')), viewport: has('Viewport') && complete(el('Viewport')) };
}

const attrText = ([k, v]) => (v === true ? ` ${k}` : ` ${k}="${v}"`);

export function partsJsx(name, nodes, indent = '') {
  return nodes
    .map((n) => {
      if (typeof n === 'string') return `${indent}${n}`;
      const open = `${name}${n.part}${Object.entries(n.attrs).map(attrText).join('')}`;
      if (!n.kids.length) return `${indent}<${open} />`;
      if (n.kids.length === 1 && typeof n.kids[0] === 'string') return `${indent}<${open}>${n.kids[0]}</${name}${n.part}>`;
      return `${indent}<${open}>\n${partsJsx(name, n.kids, `${indent}  `)}\n${indent}</${name}${n.part}>`;
    })
    .join('\n');
}

export const partNames = (nodes) => [...new Set(nodes.flatMap((n) => (typeof n === 'string' ? [] : [n.part, ...partNames(n.kids)])))];
