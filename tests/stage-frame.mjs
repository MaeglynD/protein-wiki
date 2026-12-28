import assert from 'node:assert/strict';
import {stageFrame,fitRadius,projectedBounds,projectedScale} from '../src/camera-frame.js';
import {catalog} from '../src/catalog.js';
import {existsSync} from 'node:fs';
for(const [width,height,left,top,bottom] of [[320,568,0,144,344],[390,844,0,162,546],[430,932,0,162,634],[844,390,206,90,300],[1440,900,344,158,800]]){
 const frame=stageFrame({width,height,left,top,bottom});
 const usableWidth=width-left-48,usableHeight=bottom-top;
 assert.equal(frame.fitWidth,usableWidth*.70,'whole structure leaves horizontal breathing room');
 assert.equal(frame.fitHeight,usableHeight*.70,'whole structure leaves vertical breathing room');
 assert.equal(frame.diameter,Math.min(usableWidth,usableHeight)/1.12,'focused views keep the closer fit');
 const center=height/2+frame.offset;
 assert(center-frame.diameter/2>=top,'molecule clears title');
 assert(center+frame.diameter/2<=bottom,'molecule clears dock');
 assert(frame.diameter<=width-left-48,'molecule clears catalogue and viewport edges');
 const radius=fitRadius(45,width+left,height,frame.diameter);
 assert(Math.abs(45/radius*Math.min(width+left,height)-frame.diameter)<1e-8,'camera projection fits the usable diameter');
}
const malformed=stageFrame({width:320,height:240,top:190,bottom:100});
assert(Number.isFinite(malformed.offset)&&malformed.diameter>0);
// Opening Sequence and isolating a residue change the fit, while the drawing
// buffer stays the same size throughout an interrupted or completed movement.
for(const [width,height,top,bottoms] of [[1200,820,160,[726,508,462]],[1280,720,145,[622,434,388]],[390,844,160,[550,542,430]]]){
 const margins=bottoms.map(bottom=>stageFrame({width,height,top,bottom}).canvasMargin);
 assert.equal(new Set(margins).size,1);
}
// A sequence panel can move the rotation centre up, and a tall title can move
// it down. Zoomed bonds must still have a drawable pixel at either screen edge.
for(const [top,bottom] of [[125,625],[300,893],[70.5,730]]){
 const height=900,frame=stageFrame({width:1500,height,left:330,top,bottom});
 const canvasTop=frame.offset-frame.canvasMargin,canvasHeight=height+2*frame.canvasMargin;
 assert(canvasTop<=0 && canvasTop+canvasHeight>=height);
 assert.equal(canvasTop+canvasHeight/2,(top+bottom)/2);
}
const points=[[0,0,0],[4,8,12],[30,50,80]];
const unit={
 kind:0,elements:[0,1,2],polymerElements:[0,1],nucleotideElements:[],
 conformation:{position(index,p){const [x,y,z]=points[index];p[0]=x+100;p[1]=y;p[2]=z}}
};
const assembly={units:[unit]};
const bounds=projectedBounds([{structure:assembly,cartoon:true,padding:2}], [0,1,0],[-1,0,0],[0,0,1]);
assert.deepEqual(bounds,{width:12,height:8,depth:16,center:[102,4,6]});
const atoms=projectedBounds([{structure:assembly,padding:2}], [0,1,0],[-1,0,0],[0,0,1]);
assert.deepEqual(atoms,{width:54,height:34,depth:84,center:[115,25,40]});
for(const [width,height] of [[100,25],[20,90],[55,55]]){
 for(const frame of [stageFrame({width:1100,height:800,left:300,top:170,bottom:500}),stageFrame({width:390,height:844,top:140,bottom:540})]){
  const scale=projectedScale({width,height},frame);
  assert(Math.abs(Math.max(width/scale/frame.fitWidth,height/scale/frame.fitHeight)-1)<1e-9);
  assert(width/scale<=frame.fitWidth+.001 && height/scale<=frame.fitHeight+.001);
 }
}
assert.equal(new Set(catalog.map(m=>m.id)).size,catalog.length);
for(const m of catalog){
 assert(existsSync(new URL('../public/structures/'+m.id+'.bcif',import.meta.url)),'missing coordinates '+m.id);
 assert(existsSync(new URL('../public/thumbs/'+m.id+'.png',import.meta.url)),'missing preview '+m.id);
}
assert(new Set(catalog.slice(0,10).map(m=>m.representation)).size>=3,'opening collection offers different representations');
assert(new Set(catalog.slice(0,10).map(m=>m.category)).size>=4,'opening collection covers different molecular types');
console.log('PASS responsive camera framing and curated asset integrity');
