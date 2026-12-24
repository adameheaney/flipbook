class JsonTextError extends Error {
  constructor(text, at, what, firstLine = 1) {
    const { line, column } = placeOf(text, at, firstLine);
    super(`${what} at line ${line}, column ${column}, here: ${excerptAt(text, at)}`);
    this.at = at;
    this.line = line;
    this.column = column;
  }
}

function placeOf(text, at, firstLine = 1) {
  const before = text.slice(0, at);
  const line = before.split('\n').length + firstLine - 1;
  return { line, column: at - (before.lastIndexOf('\n') + 1) + 1 };
}

function excerptAt(text, at) {
  const start = text.lastIndexOf('\n', at - 1) + 1;
  const endOfLine = text.indexOf('\n', at);
  const end = endOfLine < 0 ? text.length : endOfLine;
  const from = Math.max(start, at - 30);
  const to = Math.min(end, at + 30);
  const shown = text.slice(from, to).replace(/\r/g, '');
  return `${from > start ? '...' : ''}${shown}${to < end ? '...' : ''}`.trim() || '(end of the text)';
}

const NUMBER = /-?(?:0|[1-9]\d*)(?:\.\d+)?(?:[eE][+-]?\d+)?/y;
const WORDS = [['true', true], ['false', false], ['null', null]];

export function readJsonText(text, { firstLine = 1 } = {}) {
  const src = String(text);
  const dropped = [];
  let i = 0;
  const fail = (what, at = i) => {
    throw new JsonTextError(src, at, what, firstLine);
  };
  const space = () => {
    while (i < src.length && /[ \t\n\r]/.test(src[i])) i++;
  };
  const string = () => {
    const start = i;
    i++;
    while (i < src.length && src[i] !== '"') {
      if (src[i] === '\\') i++;
      else if (src.charCodeAt(i) < 0x20) fail('A string has a raw line break or control character');
      i++;
    }
    if (i >= src.length) fail('A string is not closed', start);
    i++;
    try {
      return JSON.parse(src.slice(start, i));
    } catch {
      return fail('A string has a bad escape', start);
    }
  };
  const value = (where) => {
    space();
    const c = src[i];
    if (c === '{') return object(where);
    if (c === '[') return array(where);
    if (c === '"') return string();
    if (src.startsWith('undefined', i)) {
      dropped.push({ path: where, ...placeOf(src, i, firstLine) });
      i += 'undefined'.length;
      return undefined;
    }
    for (const [word, v] of WORDS) {
      if (src.startsWith(word, i)) {
        i += word.length;
        return v;
      }
    }
    NUMBER.lastIndex = i;
    const m = NUMBER.exec(src);
    if (m) {
      i += m[0].length;
      return Number(m[0]);
    }
    if (i >= src.length) return fail('The text ends where a value should be');
    return fail(c === "'" ? 'A string uses single quotes, and JSON needs double quotes' : 'A value is not valid JSON');
  };
  const object = (where) => {
    const out = {};
    i++;
    space();
    if (src[i] === '}') {
      i++;
      return out;
    }
    for (;;) {
      space();
      if (src[i] !== '"') fail(src[i] === '}' ? 'A comma comes before the closing }' : 'A property name is not in double quotes');
      const key = string();
      space();
      if (src[i] !== ':') fail('A property name is not followed by :');
      i++;
      const v = value(where ? `${where}.${key}` : key);
      if (v !== undefined) Object.defineProperty(out, key, { value: v, enumerable: true, writable: true, configurable: true });
      space();
      if (src[i] === ',') {
        i++;
        continue;
      }
      if (src[i] === '}') {
        i++;
        return out;
      }
      fail('A comma or } is missing');
    }
  };
  const array = (where) => {
    const out = [];
    i++;
    space();
    if (src[i] === ']') {
      i++;
      return out;
    }
    for (let at = 0; ; at++) {
      space();
      if (src[i] === ']') fail('A comma comes before the closing ]');
      const v = value(`${where}[${at}]`);
      if (v !== undefined) out.push(v);
      space();
      if (src[i] === ',') {
        i++;
        continue;
      }
      if (src[i] === ']') {
        i++;
        return out;
      }
      fail('A comma or ] is missing');
    }
  };
  const result = value('');
  space();
  if (i < src.length) fail('There is more after the end of the JSON');
  return { value: result, dropped };
}
