import assert from 'node:assert/strict';
globalThis.document = {documentElement:{dataset:{}}};
const {SequencePanel, overviewScroll, overviewWindow} = await import('../src/sequence-panel.js');

// Six rows with a partially filled final row, across all panel heights.
for (const columns of [20, 40]) {
  const length = 5 * columns + Math.floor(columns * .68);
  for (const rows of [2, 3, 4, 5]) {
    const height = rows * 29, maxScroll = (6 - rows) * 29;
    const last = overviewWindow(maxScroll, height, length, columns);
    assert.equal(last.start, (6 - rows) * columns / length);
    assert.equal(last.end, 1);
    assert.equal(overviewScroll(1, .5, height, length, columns), maxScroll);
    assert.equal(overviewScroll(0, .5, height, length, columns), 0);

    // A dragged point stays fixed even as the partial last row enters view.
    for (const scroll of [0, 8, 29, maxScroll - 22.75, maxScroll - .25, maxScroll]) {
      const {start, end} = overviewWindow(scroll, height, length, columns);
      for (const grip of [0, .1, .5, .85, 1]) {
        const point = start + (end - start) * grip;
        assert.ok(Math.abs(overviewScroll(point, grip, height, length, columns) - scroll) < 1e-8);
      }
    }
    const fits = rows * columns - 1;
    assert.deepEqual(overviewWindow(0, height, fits, columns), {start:0, end:1});
    assert.equal(overviewScroll(.8, .5, height, fits, columns), 0);
  }
}
const height = 5 * 29, columns = 40;
// A five-row list with one extra row on a display with fractional scaling.
const panel = Object.create(SequencePanel.prototype);
panel.list = {scrollTop:28 + 2/3, clientHeight:height};
panel.columns = columns;
panel.cursor = 200;
panel.keepCursorInView();
assert.equal(panel.cursor, 200, 'the bottom row remains keyboard accessible');
assert.equal(panel.scrollOffset, 29);
panel.list.scrollTop = 14.25;
assert.equal(panel.scrollOffset, 14.25, 'dragging preserves partial scroll positions');
assert.deepEqual(overviewWindow(0, height, 8, columns), {start:0, end:1});
assert.equal(overviewScroll(.8, .5, height, 8, columns), 0);
const middle = overviewScroll(.5, .5, height, 50000, columns);
const bounds = overviewWindow(middle, height, 50000, columns);
assert.equal((bounds.start + bounds.end) / 2, .5);
console.log('Sequence overview bounds, click centering and drag offsets passed.');
