import { OrderedSet, Segmentation } from 'molstar/lib/mol-data/int.js';
import { Bond, Model, StructureElement, StructureProperties, Unit } from 'molstar/lib/mol-model/structure.js';
import { SecondaryStructureType } from 'molstar/lib/mol-model/structure/model/types.js';
import { SecondaryStructureProvider } from 'molstar/lib/mol-model-props/computed/secondary-structure.js';
import { ModelSecondaryStructure } from 'molstar/lib/mol-model-formats/structure/property/secondary-structure.js';

const names = {
  ALA: 'Alanine', ARG: 'Arginine', ASN: 'Asparagine', ASP: 'Aspartate', CYS: 'Cysteine',
  GLN: 'Glutamine', GLU: 'Glutamate', GLY: 'Glycine', HIS: 'Histidine', ILE: 'Isoleucine',
  LEU: 'Leucine', LYS: 'Lysine', MET: 'Methionine', PHE: 'Phenylalanine', PRO: 'Proline',
  SER: 'Serine', THR: 'Threonine', TRP: 'Tryptophan', TYR: 'Tyrosine', VAL: 'Valine',
  SEC: 'Selenocysteine', PYL: 'Pyrrolysine', MSE: 'Selenomethionine',
  DA: 'Adenine', DT: 'Thymine', DG: 'Guanine', DC: 'Cytosine', DI: 'Inosine',
  A: 'Adenine', U: 'Uracil', G: 'Guanine', C: 'Cytosine', I: 'Inosine',
  HEM: 'Heme group', CIT: 'Citric acid', ATP: 'ATP', ADP: 'ADP'
};
const elements = { C: 'Carbon', N: 'Nitrogen', O: 'Oxygen', S: 'Sulfur', P: 'Phosphorus', FE: 'Iron', MG: 'Magnesium', CA: 'Calcium', ZN: 'Zinc', H: 'Hydrogen' };

export function residueName(code) {
  return names[code] || code;
}

function firstLocation(loci) {
  const part = loci.elements[0];
  if (!part || !Unit.isAtomic(part.unit) || !OrderedSet.size(part.indices)) return null;
  return StructureElement.Location.create(loci.structure, part.unit, part.unit.elements[OrderedSet.getAt(part.indices, 0)]);
}

function residueNumber(location) {
  return String(StructureProperties.residue.auth_seq_id(location)) + StructureProperties.residue.pdbx_PDB_ins_code(location);
}

function residueLabel(location) {
  const code = StructureProperties.atom.label_comp_id(location);
  const chain = StructureProperties.chain.auth_asym_id(location) || StructureProperties.chain.label_asym_id(location);
  return `${residueName(code)} ${residueNumber(location)} · Chain ${chain}`;
}

// Mol* reports a bond as two directed links. Pick its first endpoint for
// residue actions, but describe both atom names in the inspection readout.
export function inspectLoci(picked, representation) {
  if (Bond.isLoci(picked) && picked.bonds.length) {
    const bond = picked.bonds[0];
    const loci = Bond.toFirstStructureElementLoci(picked);
    const a = firstLocation(loci);
    if (!a || !Unit.isAtomic(bond.bUnit)) return null;
    const b = StructureElement.Location.create(bond.bStructure, bond.bUnit, bond.bUnit.elements[bond.bIndex]);
    const sameResidue = a.unit === b.unit && a.unit.residueIndex[a.element] === b.unit.residueIndex[b.element];
    const atomA = StructureProperties.atom.label_atom_id(a);
    const atomB = StructureProperties.atom.label_atom_id(b);
    const endpoint = sameResidue ? atomB : `${atomB} (${residueLabel(b)})`;
    return { loci, location: a, label: `${residueLabel(a)}\nBond ${atomA} – ${endpoint}` };
  }
  if (!StructureElement.Loci.is(picked)) return null;
  const location = firstLocation(picked);
  if (!location) return null;
  let label = residueLabel(location);
  const showsAtoms = representation?.label !== 'Cartoon' && representation?.label !== 'Gaussian Surface';
  if (showsAtoms && picked.elements.length === 1 && OrderedSet.size(picked.elements[0].indices) === 1) {
    const symbol = StructureProperties.atom.type_symbol(location);
    label += `\n${elements[symbol.toUpperCase()] || symbol} atom ${StructureProperties.atom.label_atom_id(location)}`;
  }
  return { loci: picked, location, label };
}

function chainKey(model, asymId) {
  return `${model.id}/${asymId}`;
}

// The deposited sequence includes unresolved termini and internal gaps.
// Coordinate rows supply exact author numbering, insertion codes and picks.
function chainRow(location, color, sequence) {
  const model = location.unit.model;
  const entityId = StructureProperties.chain.label_entity_id(location);
  const poly = model.sourceData.data?.db?.entity_poly;
  let canonical = '';
  for (let i = 0; i < (poly?._rowCount || 0); i++) {
    if (poly.entity_id.value(i) === entityId) {
      canonical = poly.pdbx_seq_one_letter_code_can.value(i).replace(/\s/g, '');
      break;
    }
  }
  const residues = Array.from({ length: sequence.length }, (_, i) => {
    const code = sequence.compId.value(i);
    const reported = sequence.code.value(i);
    const letter = reported === 'X' && canonical.length === sequence.length ? canonical[i] : reported;
    return { code, letter, name: residueName(code), seqId: sequence.seqId.value(i), number: '', observed: false, secondary: null };
  });
  const labelChainId = StructureProperties.chain.label_asym_id(location);
  const chainId = StructureProperties.chain.auth_asym_id(location) || labelChainId;
  return {
    key: chainKey(model, labelChainId), chainId, labelChainId, kind: sequence.kind, color,
    description: StructureProperties.entity.pdbx_description(location).join(', '), copies: 0, residues
  };
}

function indicesForRange(spans, from, to) {
  // Most ranges (including those with unmodeled residues) occupy one
  // contiguous interval of atom indices within their assembly unit.
  const intervals = [];
  for (const { index, start, end } of spans) {
    if (index < from || index > to) continue;
    const previous = intervals[intervals.length - 1];
    if (previous?.end === start) previous.end = end;
    else intervals.push({ start, end });
  }
  if (intervals.length === 0) return null;
  if (intervals.length === 1) return OrderedSet.ofBounds(intervals[0].start, intervals[0].end);
  const indices = [];
  for (const { start, end } of intervals) {
    for (let i = start; i < end; i++) indices.push(i);
  }
  return OrderedSet.ofSortedArray(indices);
}

function fillMissingNumbers(model, records) {
  const scheme = model.sourceData.data?.frame?.categories.pdbx_poly_seq_scheme;
  const chain = scheme?.getField('asym_id');
  const seq = scheme?.getField('seq_id');
  const number = scheme?.getField('pdb_seq_num');
  const insertion = scheme?.getField('pdb_ins_code');
  if (!chain || !seq || !number) return;
  for (let i = 0; i < scheme.rowCount; i++) {
    const record = records.get(chainKey(model, chain.str(i)));
    const residue = record?.row.residues[record.sequence.index(seq.int(i))];
    if (residue && !residue.observed && number.str(i)) {
      residue.number = number.str(i) + (insertion?.str(i) || '');
    }
  }
}

export class SequenceModel {
  constructor(structure, colors = new Map()) {
    this.structure = structure;
    this.byKey = new Map();
    const byElements = new WeakMap();
    const l = StructureElement.Location.create(structure);
    const assignments = SecondaryStructureProvider.get(structure.root).value;
    for (const unit of structure.units) {
      if (!Unit.isAtomic(unit)) continue;
      // Symmetry operators share the atom table and its unit-relative indices.
      let groups = byElements.get(unit.elements);
      if (!groups) {
        groups = [];
        const hierarchy = unit.model.atomicHierarchy;
        const chains = Segmentation.transientSegments(hierarchy.chainAtomSegments, unit.elements);
        const residues = Segmentation.transientSegments(hierarchy.residueAtomSegments, unit.elements);
        const secondary = assignments?.get(unit.invariantId) || (Model.hasSecondaryStructure(unit.model) && ModelSecondaryStructure.Provider.get(unit.model));
        l.unit = unit;
        while (chains.hasNext) {
          const chain = chains.move();
          l.element = unit.elements[chain.start];
          const entity = StructureProperties.entity.key(l);
          const sequence = unit.model.sequence.byEntityKey[entity]?.sequence;
          if (!sequence || !['protein', 'DNA', 'RNA'].includes(sequence.kind)) continue;
          const key = chainKey(unit.model, StructureProperties.chain.label_asym_id(l));
          let record = this.byKey.get(key);
          if (!record) {
            const row = chainRow(l, colors.get(StructureProperties.chain.auth_asym_id(l)), sequence);
            record = { row, sequence, groups: [], operators: new Set() };
            this.byKey.set(key, record);
          }
          const spans = [];
          residues.setSegment(chain);
          while (residues.hasNext) {
            const residue = residues.move();
            l.element = unit.elements[residue.start];
            const index = sequence.index(StructureProperties.residue.label_seq_id(l));
            const entry = record.row.residues[index];
            if (!entry) continue;
            entry.observed = true;
            entry.number = residueNumber(l);
            if (secondary && sequence.kind === 'protein') {
              const flags = secondary.type[secondary.getIndex(residue.index)];
              entry.secondary = SecondaryStructureType.is(flags, SecondaryStructureType.Flag.Helix) ? 'helix'
                : SecondaryStructureType.is(flags, SecondaryStructureType.Flag.Beta) ? 'sheet' : 'coil';
            }
            spans.push({ index, start: residue.start, end: residue.end });
          }
          const group = { record, spans, units: [] };
          record.groups.push(group);
          groups.push(group);
        }
        byElements.set(unit.elements, groups);
      }
      for (const group of groups) {
        group.units.push(unit);
        group.record.operators.add(unit.conformation.operator.name);
      }
    }
    for (const model of structure.models) fillMissingNumbers(model, this.byKey);
    this.rows = Array.from(this.byKey.values(), ({ row, operators }) => {
      row.copies = operators.size;
      return row;
    }).sort((a, b) => a.chainId.localeCompare(b.chainId, undefined, { numeric: true }) || a.labelChainId.localeCompare(b.labelChainId));
  }

  position(location) {
    if (!location) return null;
    const key = chainKey(location.unit.model, StructureProperties.chain.label_asym_id(location));
    const record = this.byKey.get(key);
    const index = record?.sequence.index(StructureProperties.residue.label_seq_id(location));
    return Number.isInteger(index) && record.row.residues[index]?.observed ? { key, index } : null;
  }

  loci(key, start, end = start) {
    const record = this.byKey.get(key);
    if (!record || !Number.isInteger(start) || !Number.isInteger(end)) return null;
    const from = Math.min(start, end), to = Math.max(start, end);
    const elements = [];
    for (const group of record.groups) {
      const indices = indicesForRange(group.spans, from, to);
      if (indices) for (const unit of group.units) elements.push({ unit, indices });
    }
    return elements.length ? StructureElement.Loci(this.structure, elements) : null;
  }
}
