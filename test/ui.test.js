import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { setImmediate } from 'node:timers/promises';
import { JSDOM } from 'jsdom';

// Exercise the production React bundle against a deterministic clock. Record
// the orientation of each shin draw instead of requiring a GPU or webcam.
test('React round controls and one-sided kicks work in the built app', async t => {
  const html = await readFile(new URL('../index.html', import.meta.url), 'utf8');
  const dom = new JSDOM(html, { url: 'http://localhost:4173/' });
  t.after(() => dom.window.close());
  const { window } = dom;
  const { document } = window;
  const find = selector => document.querySelector(selector);
  let frame, now = performance.now();
  let kicks = [];
  const stack = [];
  let direction = 1;
  const context = new Proxy({
    save() { stack.push(direction); },
    restore() { direction = stack.pop(); },
    scale(x) { direction *= Math.sign(x); },
    createRadialGradient() { return { addColorStop() {} }; },
    drawImage(sprite) {
      if (sprite.src === './assets/kick.png') kicks.push(direction);
    },
  }, { get: (object, key) => object[key] ?? (() => {}) });
  window.HTMLCanvasElement.prototype.getContext = () => context;
  window.HTMLCanvasElement.prototype.getBoundingClientRect = () =>
    ({ left: 0, top: 0, width: 900, height: 480 });
  window.HTMLDialogElement.prototype.showModal = function () { this.open = true; };
  window.HTMLDialogElement.prototype.close = function () { this.open = false; };
  Object.assign(globalThis, {
    document, window, localStorage: window.localStorage,
    HTMLSelectElement: window.HTMLSelectElement, HTMLButtonElement: window.HTMLButtonElement,
    AbortController: window.AbortController, devicePixelRatio: 1,
    matchMedia: () => ({ matches: false }),
    ResizeObserver: class { observe() {} disconnect() {} },
    Image: class { complete = true; naturalWidth = 900; naturalHeight = 600; },
    requestAnimationFrame(callback) { frame = callback; return 1; },
    cancelAnimationFrame() { frame = null; },
  });
  const tick = async (ms = 30) => {
    kicks = [];
    frame(now += ms);
    await setImmediate();
    assert.equal(stack.length, 0);
  };
  const choose = async (selector, value) => {
    const input = find(selector);
    input.value = value;
    input.dispatchEvent(new window.Event('change', { bubbles: true }));
    await tick();
    assert.equal(input.value, value);
  };
  const key = code => document.body.dispatchEvent(new window.KeyboardEvent('keydown', { code, bubbles: true }));
  const click = async selector => { find(selector).click(); await tick(); };
  const entry = find('script[type="module"]').src;
  await import('..' + new URL(entry).pathname);
  for (let i = 0; i < 20 && !frame; i++) await setImmediate();
  await tick();
  assert.equal(find('#division').options.length, 11);
  assert.equal(find('#fighter').options.length, 3);
  assert.equal(find('#camera-label').textContent, 'Enable camera');
  await choose('#division', 'Welterweight');
  await choose('#fighter', 'Islam Makhachev');
  assert.equal(find('#partner').textContent, 'Inside work');
  assert.equal(find('#portrait').alt, 'Islam Makhachev');
  await choose('#mode', '180');
  assert.equal(find('#timer').textContent, '3:00');
  await choose('#mode', 'fight');
  await click('[data-target=head]');
  assert.match(find('#range').textContent, /head/);
  for (let i = 0; i < 6; i++) await click('[data-step=back]');
  assert.match(find('#range').textContent, /Out of reach/);
  await click('#keyboard');
  assert.equal(find('#fighter').disabled, true);
  assert.equal(find('#coach').hidden, true);
  assert.deepEqual(kicks, []);
  key('KeyX');
  await tick(110);
  assert.deepEqual(kicks, [1]);
  await tick(230);
  await tick(220);
  assert.deepEqual(kicks, []);
  await click('[data-action=kick][data-side=left]');
  await tick(140);
  assert.deepEqual(kicks, [-1]);
  assert.match(find('#score').textContent, /2 moves/);
  await click('#pause');
  assert.equal(find('#match-title').textContent, 'Paused');
  await click('#match-action');
  assert.equal(find('#match-overlay').hidden, true);
  await click('#help');
  assert.equal(find('#controls').open, true);
  await click('#close-help');
  await click('#leave');
  assert.equal(find('#fighter').disabled, false);
  await choose('#mode', '60');
  await click('[data-move=left]');
  assert.equal(find('#coach').hidden, false);
  assert.match(find('#score').textContent, /1 move/);
  key('KeyP');
  await tick();
  assert.equal(find('#pause').textContent, 'Resume');

  await t.test('looking down, losing feet and overlapping webcam kicks never draw two legs', async () => {
    const { ArenaRenderer } = await import('../src/render.js');
    const { Fight } = await import('../src/combat.js');
    const renderer = new ArenaRenderer(find('#scene'), find('.arena-art'));
    const fight = new Fight();
    const draw = (legs, expected) => {
      kicks = [];
      renderer.paint(fight, [], false, now += 50, { x: 0, y: 1 }, legs);
      assert.deepEqual(kicks, expected);
    };
    draw(null, []);
    draw([0, 0], []);
    for (const hand of ['right', 'left']) {
      renderer.previewMove({ type: 'kick', hand, aim: 0.5 }, 'body', now);
      draw([0.55, 0.72], [hand === 'right' ? 1 : -1]);
      draw(hand === 'right' ? [0.5, null] : [null, 0.5], []);
    }
    draw(null, []);
    renderer.dispose();
  });
});
