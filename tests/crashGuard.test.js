import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Boundary, Guard } from '../src/preview/crashGuard.ts';

function boundary(example) {
  const told = [];
  const b = new Boundary({ example, tell: ({ said }) => told.push(said), children: 'first' });
  const queued = [];
  b.setState = (change) => queued.push(change);
  const redraw = (children = b.props.children) => {
    const before = b.props;
    b.props = { ...before, children };
    Object.assign(b.state, queued.shift());
    b.componentDidUpdate(before);
  };
  return { b, told, redraw };
}

test('a crash the guard caught is told once, never first as a design that draws', () => {
  const { b, told, redraw } = boundary('basic');
  const guard = new Guard({});
  guard.context = b.crashed;
  guard.componentDidCatch(new Error('boom'));
  b.componentDidMount();
  assert.deepEqual(told, []);
  redraw();
  assert.deepEqual(told, ['boom']);
});

test('a design that draws again after a crash is told as drawn', () => {
  const { b, told, redraw } = boundary('basic');
  b.crashed(new Error('boom'));
  b.componentDidMount();
  redraw();
  redraw('fixed');
  redraw();
  assert.deepEqual(told, ['boom', '']);
});
