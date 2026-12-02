import assert from 'node:assert/strict';
import {loadThumbnail} from '../src/thumbnails.js';

const classes = new Set();
const box = { classList: {
  add: name => classes.add(name),
  remove: (...names) => names.forEach(name => classes.delete(name)),
  toggle: (name, active) => active ? classes.add(name) : classes.delete(name)
} };
const card = { closest: () => box, style: {} };
loadThumbnail(card, { id: '6GQT', remote: true, assembly: '2' });
assert.equal(card.src, 'https://cdn.rcsb.org/images/structures/pdb/6gqt_assembly-2.jpeg');
assert(classes.has('remote'));
card.onerror();
assert.equal(card.src, 'https://www.ebi.ac.uk/pdbe/static/entry/6gqt_assembly_2_chain_front_image-200x200.png');
card.onload();
assert(classes.has('ready'));
assert(!classes.has('remote'));

loadThumbnail(card, { id: '4HHB', assembly: '1' });
assert.equal(card.src, '/thumbs/4HHB.png');
assert(!classes.has('ready'));
card.onerror();
assert.match(card.src, /pdb\/4hhb_assembly-1\.jpeg$/);
card.onerror();
card.onerror();
assert(classes.has('failed'));
assert.equal(card.onerror, null);
loadThumbnail(card, { id: '4HHB', assembly: '1' });
card.onload();
assert(!classes.has('failed'));
assert(classes.has('ready'));

const loadingImage = { closest: () => null, style: {}, classList: box.classList };
loadThumbnail(loadingImage, { id: '8ONV', remote: true });
loadingImage.onerror();
assert.match(loadingImage.src, /8onv_assembly_1_chain_front_image-800x800\.png$/);
loadingImage.onerror();
assert.match(loadingImage.src, /8onv_deposited_chain_front_image-800x800\.png$/);
loadingImage.onload();
assert.equal(loadingImage.style.visibility, '');
console.log('PASS archive thumbnail URLs, fallback, retry and loading previews');
