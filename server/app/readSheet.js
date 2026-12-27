const NAME_CHAR = /[\w-]|[^\x00-\x7f]/;
const SPACE = /[ \t\r\n\f]/;
const LINE_END = /[\r\n\f]/;
const CLOSES = { '(': ')', '[': ']', '{': '}' };

const unread = (text, at, why) => new Error(`cannot be read with certainty at line ${text.slice(0, at).split(/\r\n|[\r\n\f]/).length}: ${why}.`);

function quotesClose(text) {
  let open = '';
  for (const c of text) if (open ? c === open : c === '"' || c === "'") open = open ? '' : c;
  return !open;
}

function* tokensOf(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const word = (from) => {
    let end = from;
    for (;;) {
      if (text[end] === '\\') {
        const next = text[end + 1];
        if (!next || LINE_END.test(next) || (next === '/' && text[end + 2] === '*')) throw unread(text, end, 'a backslash there can mean two things');
        end += 2;
      } else if (text[end] && NAME_CHAR.test(text[end])) end += 1;
      else return end;
    }
  };
  const string = (from) => {
    for (let end = from + 1; ; end += text[end] === '\\' ? 2 : 1) {
      if (end >= text.length || LINE_END.test(text[end]) || (text[end] === '\\' && (!text[end + 1] || LINE_END.test(text[end + 1])))) throw unread(text, from, 'a quote is not closed on its line');
      if (text[end] === text[from]) return end;
    }
  };
  while (i < text.length) {
    const at = i;
    const c = text[i];
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      if (end < 0) throw unread(text, at, 'a comment is not closed');
      i = end + 2;
      yield { type: 'space', at };
    } else if (SPACE.test(c)) {
      i += 1;
      yield { type: 'space', at };
    } else if (c === '"' || c === "'") {
      const end = string(i);
      i = end + 1;
      yield { type: 'string', value: text.slice(at + 1, end), at };
    } else if (c === '@') {
      let end = i + 1;
      while (text[end] && NAME_CHAR.test(text[end])) end += 1;
      if (text[end] === '\\' || text.startsWith('/*', end)) throw unread(text, at, 'the name of an @ rule has a backslash or a comment inside or right after it');
      i = end;
      yield { type: 'at', value: text.slice(at + 1, end).toLowerCase(), at };
    } else if (c === '\\' || NAME_CHAR.test(c)) {
      i = word(i);
      const value = text.slice(at, i);
      if (value.toLowerCase() !== 'url' || text[i] !== '(') {
        yield { type: 'word', value, at };
        continue;
      }
      let start = i + 1;
      while (text[start] && SPACE.test(text[start])) start += 1;
      if (text[start] === '"' || text[start] === "'") {
        const end = string(start);
        let close = end + 1;
        while (text[close] && SPACE.test(text[close])) close += 1;
        if (text[close] !== ')') throw unread(text, at, 'a url() holds more than one quoted address');
        i = close + 1;
        yield { type: 'url', value: text.slice(start + 1, end), clean: true, at };
      } else {
        const end = text.indexOf(')', i);
        const inner = end < 0 ? '' : text.slice(i + 1, end).trim();
        if (end < 0 || /[\\(){}\r\n\f]|\/\*/.test(inner) || !quotesClose(inner)) throw unread(text, at, 'a url() without quotes holds a character that needs them');
        i = end + 1;
        yield { type: 'url', value: inner, clean: inner !== '' && !/["'\s]/.test(inner), at };
      }
    } else {
      i += 1;
      yield { type: 'sign', value: c, at };
    }
  }
}

export function readSheet(text) {
  const rules = [];
  const urls = [];
  const composes = [];
  let importsByName = false;
  const open = [];
  let active = [];
  let statement = [];
  const end = (block) => {
    for (const rule of active) rule.block = block;
    const [first] = statement;
    if (!block && /^(?:composes|compose-with)$/i.test(first?.value ?? '') && first.type === 'word') composes.push(...statement.filter((t) => t.type === 'string' || t.type === 'url').map((t) => t.value));
    active = [];
    statement = [];
  };
  for (const token of tokensOf(text)) {
    const { type, value, at } = token;
    if (type === 'sign' && /[;{}]/.test(value) && /[([]/.test(open.at(-1) ?? '')) throw unread(text, at, `"${value}" stands inside brackets that are still open`);
    if (type === 'sign' && value === ';') end(false);
    else if (type === 'sign' && value === '{') {
      end(true);
      open.push(value);
    } else if (type === 'sign' && value === '}') {
      end(false);
      if (open.pop() !== '{') throw unread(text, at, 'there is a } too many');
    } else {
      if (value === '(' && type === 'sign' && statement.at(-1)?.value?.toLowerCase() === 'import' && statement.at(-2)?.value === ':') importsByName = true;
      if (type === 'sign' && CLOSES[value]) open.push(value);
      else if (type === 'sign' && /[)\]]/.test(value) && CLOSES[open.pop()] !== value) throw unread(text, at, `"${value}" closes nothing`);
      for (const rule of active) rule.tokens.push(token);
      if (type === 'at') {
        const first = !statement.length;
        if (first && !value) throw unread(text, at, 'an @ stands without a name');
        const rule = { name: value, first, tokens: [], block: false };
        rules.push(rule);
        active.push(rule);
      }
      if (type === 'url') urls.push(value);
      if (type !== 'space') statement.push(token);
    }
  }
  if (open.length) throw unread(text, text.length, `a "${open.at(-1)}" is not closed`);
  end(false);
  return { rules, urls, composes, importsByName };
}
