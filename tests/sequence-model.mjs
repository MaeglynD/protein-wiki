import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { CIF } from 'molstar/lib/mol-io/reader/cif.js';
import { trajectoryFromMmCIF } from 'molstar/lib/mol-model-formats/structure/mmcif.js';
import { Bond, Structure, StructureElement, StructureSymmetry } from 'molstar/lib/mol-model/structure.js';
import { OrderedSet } from 'molstar/lib/mol-data/int.js';
import { SequenceModel, inspectLoci } from '../src/sequence-model.js';

async function load(id) {
  const bytes = await readFile(new URL(`../public/structures/${id}.bcif`, import.meta.url));
  const parsed = await CIF.parseBinary(bytes).run();
  const trajectory = await trajectoryFromMmCIF(parsed.result.blocks[0]).run();
  const assembly = await StructureSymmetry.buildAssembly(Structure.ofModel(trajectory.representative), '1').run();
  return new SequenceModel(assembly);
}

const p53 = await load('1TUP');
const protein = p53.rows.find(row => row.chainId === 'A');
assert.equal(protein.labelChainId, 'C');
assert.equal(protein.residues[0].number, '94');
assert.equal(protein.residues[196].observed, false);
assert.equal(protein.residues[196].number, '290');
assert.equal(p53.loci(protein.key, 196), null);
assert.ok(StructureElement.Loci.areEqual(p53.loci(protein.key, 197, 195), p53.loci(protein.key, 195)));
assert.ok(protein.residues.some(residue => residue.secondary === 'sheet'));
const dna = p53.rows.find(row => row.kind === 'DNA');
assert.ok(dna.residues.every(residue => 'ACGT'.includes(residue.letter)));

// An insertion is a separate position even when it shares its integer number.
const antibody = await load('1IGT');
const heavy = antibody.rows.find(row => row.chainId === 'B');
const inserted = heavy.residues.findIndex(residue => residue.number === '52A');
assert.ok(inserted > 0);
const residue = antibody.loci(heavy.key, inserted);
assert.ok(!StructureElement.Loci.areEqual(residue, antibody.loci(heavy.key, inserted - 1)));
const whole = inspectLoci(residue);
assert.match(whole.label, /52A · Chain B$/);
assert.deepEqual(antibody.position(whole.location), { key: heavy.key, index: inserted });

// Bond picks identify both atoms and still resolve to one residue for actions.
const { unit, indices } = residue.elements[0];
const first = OrderedSet.getAt(indices, 0);
const second = OrderedSet.getAt(indices, 1);
const bond = Bond.Location(residue.structure, unit, first, residue.structure, unit, second);
const picked = inspectLoci(Bond.Loci(residue.structure, [bond]));
assert.match(picked.label, /52A · Chain B\nBond N – CA$/);
assert.deepEqual(antibody.position(picked.location), { key: heavy.key, index: inserted });
assert.equal(OrderedSet.size(picked.loci.elements[0].indices), 1);

// Assembly operators replicate atom indices, not the deposited sequence.
const capsid = await load('1CWP');
const coat = capsid.rows.find(row => row.chainId === 'A');
assert.equal(coat.copies, 60);
assert.equal(capsid.loci(coat.key, 40), null);
const copies = capsid.loci(coat.key, 41, 45);
assert.equal(new Set(copies.elements.map(part => part.unit.id)).size, 60);
assert.ok(StructureElement.Loci.areEqual(copies, capsid.loci(coat.key, 45, 41)));
console.log('Sequence mapping, assembly ranges, missing residues and pick labels passed.');
