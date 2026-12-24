import { test } from 'node:test';
import assert from 'node:assert/strict';
import { IMAGE_MAX_BYTES, imageProblem, imageUrl, pinnedPick, titleFromFile, uploadName } from '../src/board.ts';

const PINS = [
  { id: 'pricing', kind: 'find', title: 'Pricing table', note: 'quiet dividers', link: 'https://www.mobbin.com/screens/1', source: 'Mobbin', image: 'pricing.png' },
  { id: 'linear', kind: 'pick', pick: 'linear', type: 'reference', title: 'Linear', line: 'Dense lists and a neutral chrome.', note: '' },
  { id: 'menu', kind: 'find', title: 'Command menu', note: '' },
  { id: 'old', kind: 'pick', pick: 'yr-old', type: 'reference', title: 'Our old app', note: '', missing: true },
];

test('a direction knows whether it is pinned', () => {
  assert.equal(pinnedPick(PINS, 'linear').id, 'linear');
  assert.equal(pinnedPick(PINS, 'pricing'), undefined);
});

test('an image is refused before it is sent when it is the wrong type, empty or over 5 MB', () => {
  assert.equal(imageProblem({ name: 'shot.PNG', size: 10 }), '');
  assert.equal(imageProblem({ name: 'mark.svg', size: 10 }), '');
  assert.match(imageProblem({ name: 'notes.pdf', size: 10 }), /png, jpg, webp, gif or svg/);
  assert.match(imageProblem({ name: 'shot.png', size: 0 }), /empty/);
  assert.match(imageProblem({ name: 'shot.png', size: IMAGE_MAX_BYTES + 1 }), /5 MB/);
  assert.equal(imageProblem({ name: 'shot.png', size: IMAGE_MAX_BYTES }), '');
});

test('a pasted image gets a name from its type, and a file keeps its own', () => {
  assert.equal(uploadName({ name: 'Stripe pricing.jpeg', type: 'image/jpeg' }), 'Stripe pricing.jpeg');
  assert.equal(uploadName({ name: '', type: 'image/png' }), 'pasted.png');
  assert.equal(uploadName({ name: 'blob', type: 'image/svg+xml' }), 'pasted.svg');
  assert.equal(uploadName({ name: 'notes.pdf', type: 'application/pdf' }), 'notes.pdf');
});

test('a title is guessed from a real file name and not from a pasted one', () => {
  assert.equal(titleFromFile('stripe-pricing_table.png'), 'Stripe pricing table');
  assert.equal(titleFromFile('image.png'), '');
  assert.equal(titleFromFile('pasted.png'), '');
  assert.equal(titleFromFile('Screenshot 2026 12 21.png'), '');
});

test('an image address escapes its name', () => {
  assert.equal(imageUrl('a b.png'), '/api/board/image/a%20b.png');
});

