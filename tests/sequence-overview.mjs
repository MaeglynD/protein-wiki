import assert from 'node:assert/strict';
globalThis.document = {documentElement:{dataset:{}}};
const {overviewScroll, overviewWindow} = await import('../src/sequence-panel.js');

// 227 residues wrap to six rows of forty, with 27 in the final row.
const length = 227, columns = 40, height = 3 * 29;
const last = overviewWindow(87, height, length, columns);
assert.equal(last.start, 120 / 227);
assert.equal(last.end, 1);
assert.equal(overviewScroll(1, .5, height, length, columns), 87);
assert.equal(overviewScroll(0, .5, height, length, columns), 0);

// The grabbed point should map right back to the same scroll position,
// including when a fraction of the final row is visible.
for (const scroll of [0, 8, 29, 58, 64.25, 86.75, 87]) {
  const {start, end} = overviewWindow(scroll, height, length, columns);
  for (const grip of [0, .1, .5, .85, 1]) {
    const point = start + (end - start) * grip;
    assert.ok(Math.abs(overviewScroll(point, grip, height, length, columns) - scroll) < 1e-8);
  }
}
assert.deepEqual(overviewWindow(0, height, 8, columns), {start:0, end:1});
assert.equal(overviewScroll(.8, .5, height, 8, columns), 0);
const middle = overviewScroll(.5, .5, height, 50000, columns);
const bounds = overviewWindow(middle, height, 50000, columns);
assert.equal((bounds.start + bounds.end) / 2, .5);
console.log('Sequence overview bounds, click centering and drag offsets passed.');
