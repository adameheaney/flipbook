import { ROOT, put, resetRoot } from './setup.js';
import { test, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import * as S from '../server/store.js';
import { crampedOnPhone, phoneRoom } from '../server/checks/phoneRoom.js';

beforeEach(resetRoot);

function shell(contentWidths) {
  S.createArtifact('shell', 'Frame');
  S.saveSpec('shell', 'Frame', { ...S.getArtifact('shell', 'Frame').spec, status: 'approved', default: true, contentWidths });
  put('shells/Frame/Frame.tsx', 'export const Frame = ({ children }) => children;\n');
  S.saveChecks('shell', 'Frame', [], true);
}
const scene = (spec = {}) => {
  put('runs/r1/a/spec.json', JSON.stringify({ name: 'Home', kind: 'page', states: [], ...spec }));
  return { id: 'r1', kind: 'page', name: 'Home' };
};
const A = [{ id: 'a' }];

test('only a phone with less than 60% left for the page counts', () => {
  assert.equal(phoneRoom({ 390: 126 }), 126);
  assert.equal(phoneRoom({ 390: 142 }), 142);
  assert.equal(phoneRoom({ 390: 354 }), null);
  assert.equal(phoneRoom({ 1440: 1176 }), null);
  assert.equal(phoneRoom(undefined), null);
});

test('a scene drawn in a shell that crowds a phone says so, with the shell to change', () => {
  assert.ok(ROOT);
  shell({ 390: 126, 1440: 1176 });
  const said = crampedOnPhone(scene(), A);
  assert.match(said, /^a: on a phone the app shell Frame, as its own example draws it, leaves a page 126 of the 390 pixels across\. /);
  assert.match(said, /kind "shell"/);
  assert.equal(crampedOnPhone({ ...scene(), approved: 'a' }, A), '', 'a decided round is not told what to do before approval');
  S.createArtifact('page', 'Home');
  S.saveSpec('page', 'Home', { ...S.getArtifact('page', 'Home').spec, shell: 'none' });
  assert.equal(crampedOnPhone(scene(), A), '', 'the person drew it on its own');
});

test('a shell that changed since it was measured says nothing until it is measured again', () => {
  shell({ 390: 126 });
  put('shells/Frame/Frame.tsx', 'export const Frame = ({ children }) => <main>{children}</main>;\n');
  assert.equal(crampedOnPhone(scene(), A), '');
});

test('nothing is said once the shell leaves room, or before it was measured', () => {
  shell({ 390: 358 });
  assert.equal(crampedOnPhone(scene(), A), '');
  S.saveSpec('shell', 'Frame', { ...S.getArtifact('shell', 'Frame').spec, contentWidths: undefined });
  assert.equal(crampedOnPhone(scene(), A), '');
});

test('a round of a shell is judged by each option, and a component never', () => {
  const run = { id: 'r1', kind: 'shell', name: 'Frame' };
  const said = crampedOnPhone(run, [{ id: 'a', contentWidths: { 390: 126 } }, { id: 'b', contentWidths: { 390: 390 } }]);
  assert.match(said, /^a: on a phone/);
  assert.doesNotMatch(said, /b: on a phone/);
  assert.equal(crampedOnPhone({ id: 'r1', kind: 'component', name: 'Tag' }, A), '');
});
