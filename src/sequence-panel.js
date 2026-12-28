import {hasKeyboardFocus} from './ui.js';
import {icon} from './icons.js';

const rowHeight = 29;
const panelDuration = 300;
const panelEase = 'cubic-bezier(.34,0,.22,1)';
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const count = value => value.toLocaleString();

// Translate the wrapped rows into positions along the linear sequence. The
// last row may contain fewer residues than every row before it.
function residueAtRow(row, length, columns) {
  const last = Math.ceil(length / columns) - 1;
  if (row <= last) return row * columns;
  return last * columns + Math.min(1, row - last) * (length - last * columns);
}

export function overviewWindow(scroll, height, length, columns) {
  return {
    start: residueAtRow(scroll / rowHeight, length, columns) / length,
    end: residueAtRow((scroll + height) / rowHeight, length, columns) / length
  };
}

export function overviewScroll(position, grip, height, length, columns) {
  const max = Math.max(0, Math.ceil(length / columns) * rowHeight - height);
  // Interpolate on either side of the point where the last row enters the
  // viewport. This keeps a grabbed point fixed as the window changes width.
  const split = Math.max(0, max - rowHeight);
  const at = scroll => {
    const {start, end} = overviewWindow(scroll, height, length, columns);
    return start + (end - start) * grip;
  };
  const [lo, hi] = position <= at(split) ? [0, split] : [split, max];
  if (hi === lo) return lo;
  return lo + (hi - lo) * clamp((position - at(lo)) / (at(hi) - at(lo)), 0, 1);
}

function residueLabel(residue) {
  const author = residue.number && String(residue.number) !== String(residue.seqId)
    ? ` · PDB ${residue.number}` : '';
  return `${residue.name || residue.code} ${residue.seqId}${author}`;
}

export class SequencePanel {
  constructor(panel, toggle, stage, onLayout, onIsolate) {
    this.panel = panel;
    this.toggle = toggle;
    this.stage = stage;
    this.onLayout = onLayout;
    this.onIsolate = onIsolate;
    this.chains = [];
    panel.innerHTML = `<div class="sequence-sheet">
      <div class="sequence-heading">
        <div class="sequence-identity"><h2 id="sequence-title">Sequence</h2>
          <div class="sequence-chain"><i aria-hidden="true"></i><select id="sequence-chain" aria-label="Sequence chain"></select></div>
          <div class="sequence-description"></div>
        </div>
        <div class="sequence-header-action"><span class="sequence-length"></span>
          <div class="sequence-actions" role="group" aria-label="Selection actions" aria-hidden="true" inert>
            <button type="button" class="sequence-focus">${icon('focus')}<span>Focus</span></button>
            <button type="button" class="sequence-isolate">Isolate</button>
          </div>
        </div>
      </div>
      <div class="sequence-map"><div class="sequence-bands" aria-hidden="true"></div><i class="sequence-range" aria-hidden="true"></i><i class="sequence-view" aria-hidden="true"></i>
        <input type="range" min="0" step="1" value="0" aria-label="Navigate sequence overview" aria-controls="sequence-residues">
      </div>
      <div id="sequence-residues" class="sequence-list" role="listbox" tabindex="0" aria-label="Residues" aria-multiselectable="true" aria-describedby="sequence-help"><div class="sequence-rows" role="presentation"></div></div>
      <span id="sequence-help" class="sequence-sr">Use arrow keys to browse, Space to select, or hold Shift to extend. You can also drag across residues. The sequence header lets you focus or isolate the selection. Escape clears the selection and resets the view.</span>
      <span class="sequence-announcement sequence-sr" role="status"></span></div>`;
    const get = selector => panel.querySelector(selector);
    this.sheet = get('.sequence-sheet');
    this.select = get('select');
    this.list = get('.sequence-list');
    this.list.style.setProperty('--sequence-row-height', rowHeight + 'px');
    this.rows = get('.sequence-rows');
    this.track = get('.sequence-map');
    this.map = this.track.querySelector('input');
    this.view = get('.sequence-view');
    this.bands = get('.sequence-bands');
    this.countLabel = get('.sequence-length');
    this.actions = get('.sequence-actions');
    this.focusButton = get('.sequence-focus');
    this.isolateButton = get('.sequence-isolate');
    this.focusButton.onclick = () => this.stage()?.focusSelected();
    this.isolateButton.onclick = () => {
      const range = this.selectionBounds;
      if (!range || !this.onIsolate || this.stage()?.busy) return;
      const [start, end] = range, residues = this.chain.residues;
      const subject = start === end ? residueLabel(residues[start]) : `Residues ${residues[start].seqId}–${residues[end].seqId}`;
      this.onIsolate(`${subject} · ${this.select.selectedOptions[0].textContent}`);
    };
    this.announcement = get('.sequence-announcement');
    toggle.addEventListener('click', () => this.setOpen(!this.open, true));
    this.select.onchange = () => this.showChain(this.chains[this.select.selectedIndex]);
    this.map.oninput = () => this.scrollOverview(Number(this.map.value) * rowHeight);
    this.map.onkeydown = event => {
      if (event.key !== 'PageUp' && event.key !== 'PageDown') return;
      event.preventDefault();
      this.scrollOverview(this.scrollOffset + (event.key === 'PageDown' ? 1 : -1) * this.list.clientHeight);
    };
    this.track.onpointerdown = event => this.grabOverview(event);
    this.track.onpointermove = event => this.moveOverview(event);
    this.track.onpointerleave = () => this.track.removeAttribute('data-grabbable');
    this.track.onpointerup = event => {
      if (event.pointerId === this.mapDrag?.id) {
        this.moveOverview(event);
        this.releaseOverview();
      }
    };
    this.track.onlostpointercapture = this.track.onpointercancel = () => this.releaseOverview();
    this.list.addEventListener('scroll', () => {
      if (!this.drag && !hasKeyboardFocus(this.list)) this.preview(null);
      this.renderRows();
    }, {passive:true});
    this.list.addEventListener('wheel', () => this.preview(null), {passive:true});
    this.list.addEventListener('pointerdown', event => this.pointerDown(event));
    this.list.addEventListener('pointermove', event => this.pointerMove(event));
    this.list.addEventListener('pointerup', event => this.pointerUp(event));
    this.list.addEventListener('pointercancel', () => this.endDrag());
    this.list.addEventListener('lostpointercapture', () => this.endDrag());
    this.list.addEventListener('pointerleave', () => { if (!this.drag) this.preview(null); });
    this.list.addEventListener('keydown', event => this.keydown(event));
    this.list.addEventListener('focus', () => {
      if (!hasKeyboardFocus(this.list)) return;
      this.keepCursorInView();
      this.preview(this.cursor);
    });
    this.list.addEventListener('blur', () => { if (!this.drag) this.preview(null); });
    this.resize = new ResizeObserver(() => {
      if (!this.open || !this.chain) return;
      this.layout();
      this.onLayout();
    });
    this.resize.observe(this.list);
  }

  setData(chains, emptyMessage = 'No sequence available') {
    this.endDrag();
    this.chains = chains || [];
    this.chain = null;
    this.range = null;
    this.anchor = null;
    this.pick = null;
    this.picked = null;
    this.hover = null;
    this.panel.setAttribute('aria-busy', String(chains == null));
    this.panel.toggleAttribute('data-empty', !this.chains.length);
    const ids = new Map();
    for (const chain of this.chains) ids.set(chain.chainId, (ids.get(chain.chainId) || 0) + 1);
    this.select.replaceChildren(...this.chains.map(chain => {
      const shared = ids.get(chain.chainId) > 1;
      const label = `Chain ${chain.chainId}${shared ? ' · ' + chain.labelChainId : ''}`;
      const option = new Option(label, chain.key);
      option.dataset.searchText = chain.chainId;
      return option;
    }));
    if (this.chains.length) {
      this.showChain(this.chains[0]);
    } else {
      this.select.syncChoice?.();
      this.rows.replaceChildren();
      // Retain the outgoing row height while loading so the dock stays in place.
      if (chains != null) this.rows.style.removeProperty('height');
      this.bands.replaceChildren();
      this.list.removeAttribute('aria-activedescendant');
      this.track.removeAttribute('data-scrollable');
      this.panel.querySelector('.sequence-description').textContent = '';
      this.announcement.textContent = '';
      this.countLabel.textContent = chains == null ? '' : emptyMessage;
      this.refresh();
    }
    this.setEnabled(this.enabled);
  }

  setEnabled(enabled) {
    this.enabled = enabled;
    this.toggle.disabled = !this.open && !enabled;
    this.panel.inert = !this.open || (!!this.chain && !enabled);
  }

  setBrowsing(browsing) {
    this.browsing = browsing;
    this.updateVisibility();
  }

  setOpen(open, focus = false, animate = true) {
    this.wantsOpen = open;
    this.browsing = false;
    this.updateVisibility(focus, animate);
  }

  updateVisibility(focus = false, animate = true) {
    const open = !!this.wantsOpen && !this.browsing;
    if (open === !!this.open) return;
    this.open = open;
    this.endDrag();
    const panel = this.panel;
    const mobileExit = !open && innerWidth <= 680 && !panel.closest('.world').classList.contains('immersive');
    const playbackRate = open ? 1 : mobileExit ? -2 : -1;
    const bar = panel.parentElement.querySelector('#context-bar');
    const barTop = bar && !bar.hidden ? bar.getBoundingClientRect().top : null;
    this.contextShift?.cancel();
    if (!open && (focus || panel.contains(document.activeElement))) this.toggle.focus({preventScroll:true});
    panel.classList.toggle('sequence-leaving', !open && animate);
    panel.hidden = !open && !animate;
    this.setEnabled(this.enabled);
    this.toggle.setAttribute('aria-expanded', String(open));
    panel.closest('.world').classList.toggle('sequence-open', open);
    if (open && this.chain) {
      this.layout();
      this.revealPick();
      if (focus) this.list.focus({preventScroll:true});
    } else {
      this.preview(null);
    }
    if (animate) {
      // The slot takes its destination size immediately. Move the context bar
      // from its current visual position without disturbing its own fade.
      if (barTop !== null) {
        const delta = barTop - bar.getBoundingClientRect().top;
        const time = this.transition?.currentTime;
        const remaining = time == null ? panelDuration : open ? panelDuration - time : time;
        if (Math.abs(delta) > .5) this.contextShift = bar.animate(
          [{translate:`0 ${delta}px`}, {translate:'0 0'}], {duration:remaining / Math.abs(playbackRate), easing:panelEase}
        );
      }
      if (!this.transition) {
        const motion = this.sheet.animate([
          {opacity:0, transform:'translateY(8px)', clipPath:'inset(100% -40px -32px)'},
          {opacity:1, transform:'translateY(0)', clipPath:'inset(-32px -40px -32px)'}
        ], {duration:panelDuration, easing:panelEase, fill:'both'});
        if (!open) motion.currentTime = panelDuration;
        this.transition = motion;
      }
      const motion = this.transition;
      motion.updatePlaybackRate(playbackRate);
      motion.finished.then(() => {
        if (this.transition !== motion || this.open !== open) return;
        panel.hidden = !open;
        panel.classList.remove('sequence-leaving');
        this.transition = null;
        motion.cancel();
      }).catch(() => {});
    } else {
      this.transition?.cancel();
      this.transition = null;
    }
    this.onLayout();
  }

  showChain(chain, preserveStructurePick = false) {
    if (!chain || chain === this.chain) return;
    this.endDrag();
    if (this.chain) {
      this.preview(null);
      this.clear(!preserveStructurePick);
    }
    this.chain = chain;
    this.select.value = chain.key;
    this.select.syncChoice?.();
    this.panel.style.setProperty('--chain-color', '#' + (chain.color ?? 0x799988).toString(16).padStart(6, '0'));
    this.observedCounts = new Uint32Array(chain.residues.length + 1);
    chain.residues.forEach((r, i) => { this.observedCounts[i + 1] = this.observedCounts[i] + Number(r.observed); });
    this.panel.querySelector('.sequence-description').textContent =
      [chain.description, chain.copies > 1 ? `${chain.copies} assembly copies` : ''].filter(Boolean).join(' · ');
    const length = chain.residues.length;
    const unit = chain.kind === 'protein' ? 'amino acid' : 'nucleotide';
    this.countLabel.textContent = `${count(length)} ${unit}${length === 1 ? '' : 's'}`;
    this.announcement.textContent = '';
    this.cursor = 0;
    this.anchor = null;
    this.range = null;
    this.pick = null;
    this.hover = null;
    this.list.scrollTop = 0;
    this.columns = 0;
    this.window = '';
    this.createMap();
    if (!this.panel.hidden) this.layout();
    this.refresh();
    if (this.open) this.rows.animate([{opacity:.35}, {opacity:1}], {duration:180, easing:'ease-out'});
  }

  createMap() {
    const runs = [];
    const residues = this.chain.residues;
    for (const residue of residues) {
      const type = residue.observed ? residue.secondary || 'observed' : 'missing';
      const last = runs.at(-1);
      if (last?.type === type) last.length++;
      else runs.push({type, length:1});
    }
    this.bands.replaceChildren(...runs.map(({type, length}) => {
      const band = document.createElement('span');
      band.className = 'seq-' + type;
      band.style.flexGrow = String(length);
      return band;
    }));
  }

  get scrollOffset() {
    // At fractional display scales a 29px row can scroll to 28.67px.
    // Correct subpixel drift at row boundaries without snapping a drag.
    const scroll = this.list.scrollTop;
    const boundary = Math.round(scroll / rowHeight) * rowHeight;
    return Math.abs(scroll - boundary) < .5 ? boundary : scroll;
  }

  layout() {
    const oldColumns = this.columns;
    const groupWidth = this.list.clientWidth <= 440 ? 147 : 180;
    const columns = Math.max(10, Math.floor((this.list.clientWidth - 44) / groupWidth) * 10);
    if (columns !== oldColumns) {
      const first = Math.floor(this.scrollOffset / rowHeight) * oldColumns;
      this.columns = columns;
      this.rows.style.setProperty('--groups', columns / 10);
      this.list.scrollTop = Math.floor(first / columns) * rowHeight;
    }
    this.renderRows();
  }

  renderRows() {
    if (!this.chain || this.panel.hidden || !this.columns) return;
    const residues = this.chain.residues;
    const total = Math.ceil(residues.length / this.columns);
    this.rows.style.height = total * rowHeight + 'px';
    const height = this.list.clientHeight;
    if (!height) return;
    const maxScroll = Math.max(0, total * rowHeight - height);
    const scroll = clamp(this.scrollOffset, 0, maxScroll);
    const first = Math.floor(scroll / rowHeight);
    const visible = Math.ceil(height / rowHeight);
    const start = Math.max(0, first - 1), end = Math.min(total, first + visible + 1);
    const windowKey = [this.columns, start, end].join('/');
    if (this.window !== windowKey) {
      this.window = windowKey;
      const fragment = document.createDocumentFragment();
      for (let row = start; row < end; row++) {
        const line = document.createElement('div');
        line.className = 'sequence-row';
        line.setAttribute('role','presentation');
        line.style.top = row * rowHeight + 'px';
        const offset = row * this.columns;
        const tick = document.createElement('span');
        tick.className = 'sequence-tick';
        tick.textContent = residues[offset].seqId;
        tick.setAttribute('aria-hidden','true');
        line.append(tick);
        for (let group = offset; group < Math.min(offset + this.columns, residues.length); group += 10) {
          const block = document.createElement('div');
          block.className = 'sequence-ten';
          block.setAttribute('role','presentation');
          for (let i = group; i < Math.min(group + 10, residues.length); i++) {
            const residue = residues[i];
            const cell = document.createElement('span');
            cell.id = 'seq-res-' + i;
            cell.className = 'sequence-letter' + (residue.observed ? '' : ' unresolved');
            cell.dataset.index = i;
            cell.textContent = residue.letter;
            cell.setAttribute('role','option');
            cell.setAttribute('aria-posinset', i + 1);
            cell.setAttribute('aria-setsize', residues.length);
            cell.setAttribute('aria-label', residueLabel(residue) + (residue.observed ? '' : ', unresolved'));
            block.append(cell);
          }
          line.append(block);
        }
        fragment.append(line);
      }
      this.rows.replaceChildren(fragment);
      this.markCells();
    }
    this.map.max = Math.ceil(maxScroll / rowHeight);
    this.map.value = scroll === maxScroll ? this.map.max : Math.floor(scroll / rowHeight);
    this.map.disabled = maxScroll === 0;
    const lastVisible = Math.min(residues.length, Math.ceil((scroll + height) / rowHeight) * this.columns) - 1;
    this.map.setAttribute('aria-valuetext', `Residues ${residues[first * this.columns].seqId} to ${residues[lastVisible].seqId} of ${count(residues.length)}`);
    this.viewport = overviewWindow(scroll, height, residues.length, this.columns);
    const {start: left, end: right} = this.viewport;
    this.view.style.left = 100 * left + '%';
    this.view.style.width = 100 * (right - left) + '%';
    this.track.toggleAttribute('data-compact', (right - left) * this.track.clientWidth < 12);
    this.track.toggleAttribute('data-scrollable', maxScroll > 0);
  }

  scrollOverview(scroll) {
    this.list.scrollTop = scroll;
    this.cursor = Math.floor(this.scrollOffset / rowHeight) * this.columns;
    this.renderRows();
    this.markCells();
  }

  grabOverview(event) {
    if (!event.isPrimary || event.button !== 0 || this.map.disabled) return;
    event.preventDefault();
    this.map.focus({preventScroll:true});
    const box = this.track.getBoundingClientRect();
    const point = (event.clientX - box.left) / box.width;
    const pad = (event.pointerType === 'touch' ? 8 : 3) / box.width;
    if (point < this.viewport.start - pad || point > this.viewport.end + pad) {
      this.scrollOverview(overviewScroll(point, .5, this.list.clientHeight, this.chain.residues.length, this.columns));
    }
    const {start, end} = this.viewport;
    const grabPoint = clamp(point, start, end);
    this.mapDrag = {id:event.pointerId, grip:(grabPoint - start) / (end - start), offset:point - grabPoint};
    this.track.setPointerCapture(event.pointerId);
    this.track.setAttribute('data-dragging', '');
  }

  moveOverview(event) {
    if (!this.mapDrag && !this.map.disabled && event.pointerType !== 'touch') {
      const box = this.view.getBoundingClientRect();
      this.track.toggleAttribute('data-grabbable', event.clientX >= box.left - 3 && event.clientX <= box.right + 3);
      return;
    }
    if (this.mapDrag?.id !== event.pointerId) return;
    const box = this.track.getBoundingClientRect();
    const point = (event.clientX - box.left) / box.width - this.mapDrag.offset;
    this.scrollOverview(overviewScroll(point, this.mapDrag.grip, this.list.clientHeight, this.chain.residues.length, this.columns));
  }

  releaseOverview() {
    if (!this.mapDrag) return;
    const {id} = this.mapDrag;
    this.mapDrag = null;
    this.track.removeAttribute('data-dragging');
    if (this.track.hasPointerCapture(id)) this.track.releasePointerCapture(id);
  }

  get selectionBounds() {
    if (this.range) return this.range;
    if (this.picked && this.picked.key === this.chain?.key) return [this.picked.index, this.picked.index];
    return null;
  }

  markCells() {
    const range = this.selectionBounds;
    for (const cell of this.rows.querySelectorAll('[data-index]')) {
      const i = Number(cell.dataset.index);
      cell.setAttribute('aria-selected', String(!!range && i >= range[0] && i <= range[1]));
      cell.classList.toggle('range-start', range?.[0] === i);
      cell.classList.toggle('range-end', range?.[1] === i);
      cell.classList.toggle('under-pointer', this.hover === i || this.pick === i);
      cell.classList.toggle('structure-pick', this.picked?.key === this.chain.key && this.picked.index === i);
      cell.classList.toggle('cursor', this.cursor === i);
    }
    if (this.rows.querySelector('#seq-res-' + this.cursor)) this.list.setAttribute('aria-activedescendant','seq-res-' + this.cursor);
    else this.list.removeAttribute('aria-activedescendant');
  }

  refresh() {
    this.markCells();
    const range = this.selectionBounds;
    const indicator = this.panel.querySelector('.sequence-range');
    indicator.hidden = !range;
    const focusedAction = this.actions.contains(document.activeElement) ? document.activeElement : null;
    this.actions.inert = !range;
    this.actions.setAttribute('aria-hidden', String(!range));
    this.countLabel.setAttribute('aria-hidden', String(!!range));
    if (range) {
      const residues = this.chain.residues;
      const [start, end] = range, size = end - start + 1;
      indicator.style.left = (100 * start / residues.length) + '%';
      indicator.style.width = (100 * size / residues.length) + '%';
      const mapped = this.observedCounts[end + 1] - this.observedCounts[start];
      this.focusButton.disabled = !mapped;
      this.isolateButton.disabled = !mapped || !this.onIsolate;
      const subject = size === 1 ? residueLabel(residues[start]) : `residues ${residues[start].seqId} to ${residues[end].seqId}`;
      const copies = this.range && this.chain.copies > 1 ? `, all ${this.chain.copies} assembly copies` : '';
      const target = `${subject}, chain ${this.chain.chainId}${copies}${mapped ? '' : ', no coordinates available'}`;
      this.focusButton.setAttribute('aria-label', `Focus ${target}`);
      this.isolateButton.setAttribute('aria-label', `Isolate ${target}`);
    }
    if (focusedAction && this.open && this.chain && (!range || focusedAction.disabled)) this.list.focus({preventScroll:true});
  }

  announceSelection() {
    if (!this.range) return;
    const [start, end] = this.range;
    const residues = this.chain.residues, size = end - start + 1;
    const missing = size - (this.observedCounts[end + 1] - this.observedCounts[start]);
    const selection = size === 1 ? residueLabel(residues[start])
      : `${count(size)} residues, ${residues[start].seqId} through ${residues[end].seqId}`;
    this.announcement.textContent = `Selected ${selection}${missing ? ', ' + count(missing) + ' unresolved' : ''}.`;
  }

  clear(notifyStage = true) {
    if (this.range || this.picked) {
      this.announcement.textContent = 'Selection cleared.';
      if (notifyStage) this.stage()?.clearSelection();
    }
    this.range = null;
    this.anchor = null;
    this.picked = null;
    this.refresh();
  }

  choose(index, extend) {
    const anchor = extend && this.anchor != null ? this.anchor : index;
    const start = Math.min(anchor, index), end = Math.max(anchor, index);
    if (this.range?.[0] === start && this.range[1] === end) return;
    if (!this.stage().selectSequenceRange(this.chain.key, start, end)) return;
    this.cursor = index;
    this.anchor = anchor;
    this.picked = null;
    this.range = [start, end];
    this.refresh();
  }

  preview(index) {
    if (index != null && this.stage()?.busy) return;
    if (this.hover === index) return;
    this.hover = index;
    this.stage()?.hoverSequenceResidue(this.chain?.key, index);
    this.markCells();
  }

  fromStructure(position) {
    const index = position?.key === this.chain?.key ? position?.index ?? null : null;
    if (this.pick !== index) {
      this.pick = index;
      if (this.open) this.markCells();
    }
  }

  setPicked(position) {
    this.picked = position;
    if (this.open) this.revealPick();
  }

  revealPick() {
    const position = this.picked;
    if (position) {
      this.showChain(this.chains.find(chain => chain.key === position.key), true);
      this.picked = position;
      this.cursor = position.index;
      this.scrollToCursor();
    }
    this.refresh();
  }

  keepCursorInView() {
    const row = Math.floor(this.cursor / this.columns);
    const first = Math.floor(this.scrollOffset / rowHeight);
    if (row < first || row >= first + this.list.clientHeight / rowHeight) {
      this.cursor = first * this.columns;
      this.markCells();
    }
  }

  scrollToCursor() {
    const y = Math.floor(this.cursor / this.columns) * rowHeight;
    const scroll = this.scrollOffset;
    if (y < scroll) this.list.scrollTop = y;
    else if (y + rowHeight > scroll + this.list.clientHeight) this.list.scrollTop = y + rowHeight - this.list.clientHeight;
    this.renderRows();
  }

  indexAt(element) {
    const cell = element?.closest('[data-index]');
    return cell && this.rows.contains(cell) ? Number(cell.dataset.index) : null;
  }

  pointerDown(event) {
    const i = this.indexAt(event.target);
    if (!event.isPrimary || event.button !== 0 || i == null) return;
    event.preventDefault();
    this.list.focus({preventScroll:true});
    this.list.setPointerCapture(event.pointerId);
    this.drag = {id:event.pointerId, x:event.clientX, y:event.clientY};
    this.preview(null);
    this.choose(i, event.shiftKey);
  }

  pointerMove(event) {
    if (!this.drag) {
      if (event.pointerType !== 'touch') this.preview(this.indexAt(event.target));
      return;
    }
    if (this.drag.id !== event.pointerId) return;
    this.drag.x = event.clientX;
    this.drag.y = event.clientY;
    if (!this.dragFrame) this.dragFrame = requestAnimationFrame(() => this.dragStep());
  }

  dragStep() {
    this.dragFrame = 0;
    if (!this.drag) return;
    const {x,y} = this.drag;
    const box = this.list.getBoundingClientRect();
    const speed = y < box.top + 8 ? -6 : y > box.bottom - 8 ? 6 : 0;
    const before = this.list.scrollTop;
    this.list.scrollTop += speed;
    this.renderRows();
    const element = document.elementFromPoint(clamp(x,box.left+1,box.right-1),clamp(y,box.top+1,box.bottom-1));
    const i = this.indexAt(element);
    if (i != null) this.choose(i, true);
    if (this.list.scrollTop !== before) this.dragFrame = requestAnimationFrame(() => this.dragStep());
  }

  pointerUp(event) {
    if (this.drag?.id !== event.pointerId) return;
    const i = this.indexAt(document.elementFromPoint(event.clientX,event.clientY));
    if (i != null) this.choose(i, true);
    this.endDrag();
    this.announceSelection();
  }

  endDrag() {
    this.releaseOverview();
    const id = this.drag?.id;
    this.drag = null;
    cancelAnimationFrame(this.dragFrame);
    this.dragFrame = 0;
    if (id != null && this.list.hasPointerCapture(id)) this.list.releasePointerCapture(id);
  }

  keydown(event) {
    if (event.altKey || event.metaKey || event.ctrlKey) return;
    this.keepCursorInView();
    const last = this.chain.residues.length - 1;
    const pageSize = Math.max(1, Math.floor(this.list.clientHeight / rowHeight)) * this.columns;
    const steps = {ArrowLeft:-1, ArrowRight:1, ArrowUp:-this.columns, ArrowDown:this.columns,
      PageUp:-pageSize, PageDown:pageSize, Home:-last, End:last};
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      this.choose(this.cursor, event.shiftKey);
    } else if (Object.hasOwn(steps, event.key)) {
      event.preventDefault();
      if (event.shiftKey && this.anchor == null) this.anchor = this.cursor;
      this.cursor = clamp(this.cursor + steps[event.key], 0, last);
      if (event.shiftKey) this.choose(this.cursor, true);
      this.scrollToCursor();
      this.preview(this.cursor);
    } else return;
    if (event.shiftKey || event.key === ' ' || event.key === 'Enter') this.announceSelection();
  }
}
