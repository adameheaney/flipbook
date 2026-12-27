import './setup.js';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { opensOutside } from '../desktop/appLinks.js';
import { askHit } from '../src/flipbook/search/find.ts';
import { AGENT_APPS, JUST_COPY, agentLabel, appOf, copiedLine, createAgentApp } from '../src/flipbook/shell/agentApps.ts';

const kept = (start = null) => {
  let value = start;
  return { getItem: () => value, setItem: (_key, next) => void (value = next), value: () => value };
};

test('until an app is chosen, the buttons copy and say so', () => {
  const store = createAgentApp(kept());
  assert.equal(store.get(), null);
  assert.equal(agentLabel(appOf(store.get())), 'Copy for your agent');
  assert.equal(copiedLine(null), 'Copied. Paste it in your agent’s chat');
});

test('a chosen app names the button and the message, and is kept', () => {
  const box = kept();
  const store = createAgentApp(box);
  let heard = 0;
  store.subscribe(() => heard++);
  store.set('chatgpt');
  assert.equal(heard, 1);
  assert.equal(createAgentApp(box).get(), 'chatgpt');
  const app = appOf(store.get());
  assert.equal(agentLabel(app), 'Copy and open in ChatGPT');
  assert.equal(copiedLine(app, ', and it draws the next round'), 'Copied. Paste it in ChatGPT, and it draws the next round');
});

test('just copying is a choice of its own, and opens nothing', () => {
  const store = createAgentApp(kept(JUST_COPY));
  assert.equal(store.get(), JUST_COPY);
  assert.equal(appOf(store.get()), null);
});

test('a kept app Flipbook no longer knows counts as none', () => assert.equal(createAgentApp(kept('gone')).get(), null));

test('a browser that keeps nothing still has the choice until it closes', () => {
  const store = createAgentApp({ getItem: () => null, setItem: () => { throw new Error('full'); } });
  store.set('claude');
  assert.equal(store.get(), 'claude');
});

test('the desktop app opens each of those apps by its bare link, and no other link but the web’s', () => {
  for (const { link } of AGENT_APPS) assert.ok(opensOutside(link), link);
  assert.ok(opensOutside('https://example.com'));
  for (const url of ['codex://new?prompt=hello', 'claude://code/new', 'file:///C:/Windows', 'vscode://file/x', 'javascript:alert(1)', '']) assert.equal(opensOutside(url), false, url);
});

test('the desktop app is packed with the list of links', () => assert.match(fs.readFileSync('desktop/pack.mjs', 'utf8'), /desktop\/appLinks\.js/));

test('Search says which app asking opens', () => {
  assert.equal(askHit('a card').hits[0].note, 'Copies it, ready to paste in its chat');
  assert.equal(askHit('a card', 'ChatGPT').hits[0].note, 'Copies it and opens ChatGPT');
});
