import fs from 'node:fs';
import path from 'node:path';
import { getRoot } from './root.js';
import { forget, readText, writeText } from './files.js';

const productFile = () => path.join(getRoot(), 'product.md');
export const getProduct = () => readText(productFile()) ?? '';
const productText = (text) => String(text || '').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n');
export const saveProduct = (text) => saveMarkdown(productFile(), text);
const markdownKnown = new Map();

const markdownOnDisk = (file) => {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
};

export function noteMarkdown(file) {
  markdownKnown.set(file, markdownOnDisk(file));
}

export function markdownChanged(file) {
  const text = markdownOnDisk(file);
  if (markdownKnown.has(file) && markdownKnown.get(file) === text) return false;
  const first = !markdownKnown.has(file);
  markdownKnown.set(file, text);
  return !first || Boolean(text);
}

function saveMarkdown(file, text) {
  const body = typeof text === 'string' ? productText(text) : '';
  if (!body.trim()) {
    fs.rmSync(file, { force: true });
    forget(file);
    markdownKnown.set(file, '');
    return;
  }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const written = body.endsWith('\n') ? body : body + '\n';
  writeText(file, written);
  markdownKnown.set(file, written);
}

const designBriefFile = () => path.join(getRoot(), 'design-brief.md');
export const getDesignBrief = () => readText(designBriefFile()) ?? '';
export const saveDesignBrief = (text) => saveMarkdown(designBriefFile(), text);
export const designBriefChangeLines = (before, after) => markdownChangeLines(before, after, 'the design brief');
export const productChangeLines = (before, after) => markdownChangeLines(before, after, 'the product description');

function markdownChangeLines(before, after, what) {
  const was = productText(before).trimEnd();
  const now = productText(after).trimEnd();
  if (was === now) return [];
  const lines = (text) => text.split('\n').map((l) => l.trim()).filter(Boolean);
  const a = lines(was);
  const b = lines(now);
  if (a.join('\n') === b.join('\n')) return [`Changes ${what}: formatting only`];
  if (!a.length) return [`Adds ${what}`];
  if (!b.length) return [`Removes ${what}`];
  const left = new Map();
  for (const l of a) left.set(l, (left.get(l) || 0) + 1);
  let added = 0;
  for (const l of b) {
    if (left.get(l)) left.set(l, left.get(l) - 1);
    else added += 1;
  }
  const removed = [...left.values()].reduce((n, c) => n + c, 0);
  const count = (n, word) => `${n} ${n === 1 ? 'line' : 'lines'} ${word}`;
  const parts = [added ? count(added, 'added') : '', removed ? count(removed, 'removed') : ''].filter(Boolean);
  return [`Changes ${what}${parts.length ? `: ${parts.join(', ')}` : ''}`];
}

export const hasProductText = (text = getProduct()) => Boolean(String(text ?? '').replace(/^\uFEFF?\s*#[ \t]+[^\n]*\n?/, '').trim());
