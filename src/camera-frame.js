// Fit in the space between the title and controls, rather than the full canvas.
// Independent of pixel density: all inputs are CSS pixels.
export function stageFrame({width,height,left=0,top=0,bottom=height,padding=24}) {
 const safeTop=Math.max(0,Math.min(height-80,top));
 const safeBottom=Math.max(safeTop+80,Math.min(height,bottom));
 const availableWidth=Math.max(80,width-left-padding*2);
 const availableHeight=Math.max(80,safeBottom-safeTop);
 // Only whole structures get the wider margins. Keep close-ups at their
 // original magnification when focusing a chain, ligand or residue.
 const homeFill=.70;
 const fitWidth=availableWidth*homeFill,fitHeight=availableHeight*homeFill;
 const diameter=Math.min(availableWidth,availableHeight)/1.12;
 const offset=(safeTop+safeBottom-height)/2;
 // Reserve the travel of the sequence, context bar and phone inspector once.
 // This lets the drawing buffer slide with the orbit centre at its native DPR.
 const reserve=width<=680?Math.min(168,height*.23):Math.min(112,height*.25);
 const canvasMargin=Math.ceil(Math.max(reserve,Math.abs(offset)));
 return {offset,canvasMargin,fitWidth,fitHeight,diameter};
}
export function fitRadius(radius,canvasWidth,canvasHeight,diameter) {
 return radius*Math.min(canvasWidth,canvasHeight)/Math.max(1,diameter);
}

// Fit the two axes independently. A long, horizontal molecule can occupy the
// stage's full width even when the sequence panel leaves very little height.
export function projectedScale(bounds, frame) {
 return Math.max(bounds.width/frame.fitWidth, bounds.height/frame.fitHeight);
}

// Measure the objects actually drawn, in camera coordinates. Assembled unit
// positions include their crystallographic transforms. Reuse the result for
// layout changes at the same orientation without scanning coordinates again.
export function projectedBounds(components, right, up, back) {
 const axes = [right, up, back];
 const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
 const p = [0, 0, 0];
 for (const {structure, cartoon, padding} of components) {
  if (!structure) continue;
  for (const unit of structure.units) {
   const trace = cartoon && unit.kind === 0 && !unit.nucleotideElements.length && unit.polymerElements;
   const elements = trace?.length ? trace : unit.elements;
   for (const e of elements) {
    unit.conformation.position(e, p);
    const r = unit.kind === 0 ? padding : Math.max(padding, unit.conformation.r(e));
    for (let i = 0; i < 3; i++) {
     const axis = axes[i], coordinate = p[0]*axis[0] + p[1]*axis[1] + p[2]*axis[2];
     min[i] = Math.min(min[i], coordinate-r);
     max[i] = Math.max(max[i], coordinate+r);
    }
   }
  }
 }
 if (!Number.isFinite(min[0])) return null;
 const center = [0, 0, 0];
 for (let i = 0; i < 3; i++) {
  const mid = (min[i]+max[i])/2;
  for (let j = 0; j < 3; j++) center[j] += mid*axes[i][j];
 }
 return {center, width:max[0]-min[0], height:max[1]-min[1], depth:max[2]-min[2]};
}
