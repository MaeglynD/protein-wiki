import {crossfadeCanvas} from './motion.js';
import {currentTheme,cycleTheme,setTheme,themes} from './themes.js';
import './style.css';
import {catalog} from './catalog.js';
import {icon} from './icons.js';
import {SequencePanel} from './sequence-panel.js';
import {loadThumbnail} from './thumbnails.js';
import {Layers,appear,tooltips,trackFocusInput} from './ui.js';
import {searchStructures,fetchEntries,coordinates,localMatches,forgetCoordinates} from './search.js';
const $=(s,r=document)=>r.querySelector(s), $$=(s,r=document)=>[...r.querySelectorAll(s)];
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const number=n=>new Intl.NumberFormat().format(n);
const state={item:catalog[0],results:[...catalog],query:'',kind:'',organism:'',method:'',sort:'relevance',total:null,offset:0,hasMore:true,searching:false,searchError:'',loading:true,loaded:false,rep:'cartoon',color:'chain-id',stats:null,generation:0,hint:''};
let stage,stagePromise,searchAbort,loadAbort,searchTimer,toastTimer,searchGeneration=0,observer,metadata={};
const button=(id,i,label)=>`<button id="${id}" class="icon-button" aria-label="${label}" data-tip="${label}">${icon(i)}</button>`;
$('#app').innerHTML=`<main class="world" aria-label="Molecular explorer">
 <div class="atmosphere" aria-hidden="true"></div>
 <div class="scene-wrap"><div id="viewer" tabindex="0" aria-label="Interactive molecule. Drag to rotate, scroll to zoom, click a residue to inspect."></div><div class="scene-shadow" aria-hidden="true"></div></div>
 <div class="discovery-shield" aria-hidden="true"></div><section class="discovery" aria-label="Search molecular structures">
  <form class="search glass" role="search">${icon('search')}<input id="search" type="search" aria-label="Search the Protein Data Bank" placeholder="Search molecules, proteins, PDB IDs" autocomplete="off" spellcheck="false"><button type="button" id="clear-search" aria-label="Clear search" hidden>${icon('close')}</button><kbd>/</kbd></form>
  <div class="search-meta"><span id="result-count" role="status" aria-live="polite">Protein Data Bank</span><button id="filters-toggle" aria-label="Filter structures" aria-expanded="false" aria-controls="filters">${icon('sliders')}<span>Filter</span><i id="filter-count" hidden></i></button></div><div id="search-hint" hidden></div>
  <div id="filters" class="glass popover" hidden><div class="popover-heading"><b>Refine structures</b><button id="reset-filters">Reset</button></div>
   <label>Contains<select id="kind"><option value="">Any molecule type</option><option value="protein">Protein</option><option value="DNA">DNA</option><option value="RNA">RNA</option></select></label>
   <label>Source organism<select id="organism"><option value="">Any organism</option><option value="9606">Human</option><option value="10090">Mouse</option><option value="2">Bacteria</option><option value="10239">Viruses</option><option value="4751">Fungi</option><option value="33090">Plants</option></select></label>
   <label>Experiment<select id="method"><option value="">Any method</option><option>X-RAY DIFFRACTION</option><option>ELECTRON MICROSCOPY</option><option>SOLUTION NMR</option></select></label>
   <label>Order<select id="sort"><option value="relevance">Best match</option><option value="newest">Recently released</option><option value="resolution">Highest resolution</option></select></label></div>
  <div class="results-scroll" tabindex="-1"><div id="results" aria-label="Molecular structures"></div><div id="results-tail"></div></div>
  <div class="discovery-foot"><a href="https://www.rcsb.org/" target="_blank" rel="noopener">RCSB PDB ${icon('external')}</a></div>
 </section>
 <section class="structure-label" aria-label="Current structure"><button id="structure-details" aria-expanded="false"><span id="structure-id">${esc(state.item.id)}</span><h1 id="structure-name">${esc(state.item.name)}</h1><span id="structure-meta">Biological assembly 1</span>${icon('info')}</button><div id="hover-label" aria-hidden="true" hidden><strong></strong><span></span></div></section>
 <div class="browse-toggle">${button('immersive','back','Collapse search · F')}</div>
 <div class="load-layer" role="status" aria-live="polite"><img id="load-image" alt=""><div class="loading-copy"><span id="load-status">Loading coordinates</span><div class="progress-track"><i></i><i></i><i></i></div><button id="retry-load" hidden>Retry</button></div></div>
 <div class="scene-bottom"><div id="context-bar" class="glass" hidden><span></span><button id="restore">Show whole structure ${icon('close')}</button></div>
  <section id="sequence-panel" aria-labelledby="sequence-title" hidden></section>
  <div class="control-dock glass" role="toolbar" aria-label="Structure controls"><div class="representations" role="group" aria-label="Representation"><button data-rep="cartoon" class="active" aria-pressed="true">${icon('ribbon')}<span>Ribbons</span></button><button data-rep="surface" aria-pressed="false">${icon('surface')}<span>Surface</span></button><button data-rep="atoms" aria-pressed="false">${icon('atom')}<span>Atoms</span></button><button data-rep="ball-and-stick" aria-pressed="false">${icon('ruler')}<span>Bonds</span></button></div><i class="divider"></i><button id="sequence-toggle" aria-controls="sequence-panel" aria-expanded="false" aria-label="Sequence">${icon('sequence')}<span>Sequence</span></button>${button('fit','focus','Fit structure · R')}</div>
 </div><div class="display-launcher">${button('parts','sliders','Chains, ligands and display')}</div><div id="inspector" class="glass popover" hidden></div><div id="details" class="glass popover" hidden></div>
 <div id="selection" class="glass" hidden><div><span id="selection-text"></span><button id="clear-selection" aria-label="Clear selection">${icon('close')}</button></div><div class="selection-actions"><button id="focus-selection">${icon('focus')}Focus residue</button><button id="isolate-selection">Isolate chain</button></div></div><div class="toast glass" role="status" aria-live="polite"></div>
</main>`;
function updateLayout(){
 const world=$('.world');
 if(!world.classList.contains('sequence-open')&&layers.menu?.anchor.closest('#sequence-panel'))layers.closeMenu();
 const hidden=innerWidth<=680&&(world.classList.contains('inspector-open')||world.classList.contains('sequence-open'))&&!world.classList.contains('immersive');
 for(const selector of ['.results-scroll','.search-meta','.discovery-foot'])$(selector).inert=hidden;
 stage?.reframe();
}
const layers=new Layers(()=>{
 if(layers.current)clearHover();
 if(layers.current?.el.id==='inspector'&&innerWidth<=680)sequence.setOpen(false);
 updateLayout();
});trackFocusInput();layers.enhance();tooltips();
const sequence=new SequencePanel($('#sequence-panel'),$('#sequence-toggle'),()=>stage,updateLayout,label=>{
 if(layers.current?.el.id==='selection')layers.close();
 return action(()=>withIsolationUpdate(()=>stage.isolateSelection(label)));
});
layers.enhance($('#sequence-panel'));
const mobileLayout=matchMedia('(max-width:680px), (max-width:1000px) and (max-height:500px)');
function syncMobileControls(){
 const parts=$('#parts');
 (mobileLayout.matches?$('.control-dock'):$('.display-launcher')).append(parts);
 $('.display-launcher').hidden=mobileLayout.matches;
 if(layers.current)layers.position();
}
mobileLayout.addEventListener('change',()=>{layers.close();if(!mobileLayout.matches)sequence.setBrowsing(false);syncMobileControls();});syncMobileControls();
let keyboardBaseline=innerHeight;
function syncKeyboard(){
 const viewport=window.visualViewport,world=$('.world');
 // Tapping a result blurs the input before the click. Keep it under the
 // finger until the keyboard actually gives that space back.
 const searching=document.activeElement===$('#search')||world.classList.contains('keyboard-open');
 const open=!!(mobileLayout.matches&&searching&&viewport&&viewport.height<keyboardBaseline*.78);
 world.classList.toggle('keyboard-open',open);$('.scene-bottom').inert=open;$('.structure-label').inert=open;
 world.style.setProperty('--keyboard-height',(viewport?.height||innerHeight)+'px');
 layers.position();
}
window.visualViewport?.addEventListener('resize',syncKeyboard);
$('#search').addEventListener('focus',()=>{
 if(mobileLayout.matches){layers.close();sequence.setBrowsing(true);}
 keyboardBaseline=innerHeight;syncKeyboard();
});$('#search').addEventListener('blur',syncKeyboard);

function toast(text){clearTimeout(toastTimer);$('.toast').textContent=text;$('.toast').classList.add('visible');toastTimer=setTimeout(()=>$('.toast').classList.remove('visible'),3500);}
function card(m){return `<button class="molecule${m.id===state.item.id?' selected':''}" data-id="${esc(m.id)}" aria-label="View ${esc(m.name)} — ${esc(m.id)}" aria-pressed="${m.id===state.item.id}"><div class="thumbnail"><img alt="" loading="lazy" decoding="async"><span class="thumb-fallback">${icon('atom')}</span><span class="selected-dot"></span></div><div class="card-label"><b>${esc(m.name)}</b><span>${esc(m.id)}${m.organism?`<i>·</i>${esc(m.organism)}`:''}</span></div></button>`;}
function renderResults(){const r=$('#results'),existing=new Map($$('.molecule',r).map(el=>[el.dataset.id,el])),ids=new Set(state.results.map(m=>m.id));for(const el of existing.values())if(!ids.has(el.dataset.id))el.remove();state.results.forEach((m,i)=>{let el=existing.get(m.id);if(!el){const template=document.createElement('template');template.innerHTML=card(m);el=template.content.firstElementChild;loadThumbnail(el.querySelector('img'),m);}if(r.children[i]!==el)r.insertBefore(el,r.children[i]||null);});updateSelected();renderSearchState();}
function renderSearchState(){const n=state.total;$('#result-count').textContent=state.searching&&state.total===null?'Searching the PDB…':n===null?'Protein Data Bank':`${number(n)} ${state.query?'PDB matches':n===1?'structure':'structures'}`;$('.search').classList.toggle('busy',state.searching);$('#clear-search').hidden=!state.query;$('.search kbd').hidden=!!state.query;const count=['kind','organism','method'].filter(k=>state[k]).length;$('#filter-count').hidden=!count;$('#filter-count').textContent=count;$('#search-hint').textContent=state.hint;$('#search-hint').hidden=!state.hint;const tail=$('#results-tail');observer?.disconnect();if(state.searchError){tail.innerHTML=`<div class="empty-state">${icon('info')}<b>Search is unavailable</b><p>Your current structure is still usable.</p><button id="retry-search">Try again</button></div>`;}else if(state.searching){tail.innerHTML=state.results.length?'<div class="fetching"><span class="spinner"></span>Loading structures</div>':`<div class="skeleton-grid">${Array.from({length:6},()=>'<div class="skeleton"><i></i><span></span></div>').join('')}</div>`;}else if(!state.results.length){tail.innerHTML=`<div class="empty-state">${icon('search')}<b>No structures found</b><p>Try a protein name, a PDB ID, or fewer filters.</p><button id="reset-search">Clear search & filters</button></div>`;}else if(state.hasMore){tail.innerHTML='<button id="load-more">Load more structures</button><div id="sentinel"></div>';observer=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)&&!state.searching)runSearch(true);},{root:$('.results-scroll'),rootMargin:'200px'});observer.observe($('#sentinel'));}else tail.innerHTML='<div class="end-results">End of results</div>';}
function updateSelected(){$$('.molecule').forEach(b=>{const selected=b.dataset.id===state.item.id;b.classList.toggle('selected',selected);b.setAttribute('aria-pressed',selected);});}
async function runSearch(more=false){if(more&&(!state.hasMore||state.searching))return;searchAbort?.abort();searchAbort=new AbortController();const signal=searchAbort.signal,generation=++searchGeneration;if(!more){state.offset=0;state.broad=false;state.results=localMatches(state);state.total=null;state.hasMore=true;state.hint='';$('.results-scroll').scrollTo({top:0,left:0});}state.searching=true;state.searchError='';const featured=!state.query.trim()&&!state.kind&&!state.organism&&!state.method&&state.sort==='relevance'&&!more;if(!more)renderResults();else renderSearchState();try{const data=await searchStructures({...state,signal});if(signal.aborted||generation!==searchGeneration)return;const seen=new Set(state.results.map(m=>m.id));if(!featured)state.results.push(...data.items.filter(m=>!seen.has(m.id)));state.total=data.total;state.offset=featured?0:data.next;state.broad=data.nextBroad;state.hasMore=data.hasMore;state.hint=data.hint;state.searching=false;renderResults(more);}catch(e){if(signal.aborted)return;console.error(e);state.searching=false;state.searchError=e.message;renderSearchState();}}
function queueSearch(){searchGeneration++;clearTimeout(searchTimer);searchAbort?.abort();observer?.disconnect();state.results=localMatches(state);state.searching=true;state.searchError='';state.hint='';state.total=null;renderResults();searchTimer=setTimeout(()=>runSearch(),220);}
function setProgress(text,phase=0){$('#load-status').textContent=text;$$('.progress-track i').forEach((e,i)=>{e.classList.toggle('done',i<phase);e.classList.toggle('current',i===phase);});}
function updateControls(){
 const unavailable=!state.loaded||state.loading;
 for(const button of $$('[data-rep]')){
  const active=button.dataset.rep===state.rep;
  button.classList.toggle('active',active);
  button.setAttribute('aria-pressed',active);
  button.disabled=!state.loaded;
 }
 for(const id of ['#parts','#fit'])$(id).disabled=unavailable;
 sequence.setEnabled(!unavailable && !!state.stats?.sequences?.length);
}
function methodName(m){return m==='X-RAY DIFFRACTION'?'X-ray':m==='ELECTRON MICROSCOPY'?'Cryo-EM / EM':m==='SOLUTION NMR'?'Solution NMR':m||'Experimental';}
let labelAnimation,pendingTitle;
function renderLabel(){
 const m=state.item,label=$('.structure-label'),button=$('#structure-details');
 const update=()=>{
   const info=metadata[m.id]||m;
   document.title=`Protein.wiki · ${m.name.length>58?m.id:m.name}`;
   $('#structure-id').textContent=m.id;
   $('#structure-name').textContent=m.name;
   $('#structure-meta').textContent=[info.organism,info.resolution?info.resolution+' Å':null,info.method?methodName(info.method):null].filter(Boolean).join(' · ')||'Biological assembly 1';
   label.dataset.entry=m.id;
 };
 if(layers.current?.el===$('#details'))renderDetails();
 if(!label.dataset.entry || (label.dataset.entry===m.id&&!pendingTitle)){update();return;}
 if(pendingTitle===m.id)return;
 const opacity=Number(getComputedStyle(button).opacity);
 labelAnimation?.cancel();
 const reveal=from=>{
   pendingTitle=null;
   update();
   labelAnimation=button.animate([{opacity:from},{opacity:1}],{duration:280*(1-from),easing:'ease-out'});
 };
 if(label.dataset.entry===m.id){reveal(opacity);return;}
 pendingTitle=m.id;
 const exit=button.animate([{opacity},{opacity:0}],{duration:135*opacity,easing:'ease-in',fill:'forwards'});
 labelAnimation=exit;
 exit.finished.then(()=>{
   if(labelAnimation!==exit)return;
   exit.cancel();
   reveal(0);
 },()=>{});
}
let inspectionPoint={x:innerWidth*.6,y:innerHeight*.5},canHover=false;
function clearHover(){
 const h=$('#hover-label');
 if(!h.hidden&&!h.inert)appear(h,false,{y:0,scale:1});
 sequence.fromStructure(null);
}
function showHover(label,position){
 if(!canHover||!label||state.loading||layers.current){clearHover();return;}
 const h=$('#hover-label'),[name,detail]=label.split('\n');
 h.querySelector('strong').textContent=name;
 h.querySelector('span').textContent=detail||'';
 if(h.hidden||h.inert)appear(h,true,{y:0,scale:1,duration:110});
 sequence.fromStructure(position);
}
$('#viewer').addEventListener('pointermove',e=>{canHover=e.pointerType!=='touch'&&!e.buttons;});
$('#viewer').addEventListener('pointerleave',()=>{canHover=false;clearHover();});
$('#viewer').addEventListener('pointerdown',()=>{canHover=false;clearHover();});
$('#viewer').addEventListener('pointerup',e=>{inspectionPoint={x:e.clientX,y:e.clientY};},true);
$('#viewer').addEventListener('wheel',()=>{canHover=false;clearHover();if(layers.current?.el.id==='selection')layers.close();},{passive:true});
async function ensureStage(){
 if(!stagePromise)stagePromise=import('./molecule.js').then(async({MolecularStage})=>{
   stage=new MolecularStage($('#viewer'),{
     onProgress:setProgress,onMessage:toast,onHover:showHover,onSequenceClear:()=>sequence.clear(false),
     onSelect:s=>{
       if(state.loading)return;
       if(!s){if(layers.current?.el.id==='selection')layers.close();return;}
       if(s.measurement){
         clearTimeout(toastTimer);$('.toast').classList.remove('visible');
         $('#selection-text').textContent=Number.isFinite(s.distance)?`${s.distance.toFixed(2)} Å · atom-to-atom distance`:'Measurement unavailable';
         $('.selection-actions').hidden=true;renderInspector();
       }else{
         $('#selection-text').textContent=s.label;$('.selection-actions').hidden=false;
       }
       layers.openAt($('#selection'),inspectionPoint);
       sequence.setPicked(s.position);
     }
   });
   await stage.init();stage.applyTheme(currentTheme());return stage;
 });
 return stagePromise;
}
async function loadMolecule(m,{rep=m.representation||'cartoon',color=m.colorMode||'chain-id',camera,keepUrl=false}={}){
 if(!keepUrl)navigationGeneration++;
 const generation=++state.generation;
 loadAbort?.abort();
 loadAbort=new AbortController();
 const signal=loadAbort.signal,world=$('.world'),viewer=$('#viewer');
 layers.close();
 sequence.setData(null);
 sequence.setBrowsing(false);
 canHover=false;
 Object.assign(state,{item:m,rep,color,loading:true,loaded:false,stats:null});
 world.classList.add('loading');
 world.classList.remove('load-error','rendering');
 viewer.setAttribute('aria-busy','true');
 // Let the previous molecule finish fading before Mol* clears its geometry.
 const fade=viewer.getAnimations().find(a=>a.transitionProperty==='opacity');
 loadThumbnail($('#load-image'),m);
 $('#retry-load').hidden=true;
 appear($('#context-bar'),false);
 clearHover();
 renderLabel();updateSelected();updateControls();setProgress('Loading coordinates',0);
 if(!keepUrl)history.replaceState(null,'',`#pdb=${m.id}`);
 try{
   const [renderer,buffer]=await Promise.all([
     ensureStage(),coordinates(m,signal,(text,phase)=>{if(!signal.aborted)setProgress(text,phase);}),
     fade?.finished.catch(()=>{})
   ]);
   if(signal.aborted)return;
   const stats=await renderer.load(m,rep,color,buffer,signal,chains=>sequence.setData(chains));
   if(signal.aborted)return;
   state.stats=stats;
   state.loaded=true;state.loading=false;
   if(camera&&validCamera(camera))renderer.plugin.managers.camera.setSnapshot(camera,0);
   world.classList.remove('loading');
   viewer.setAttribute('aria-busy','false');
   viewer.dataset.structure=m.id;
   updateControls();
   fetchEntries([m.id]).then(items=>{
     if(items[0])metadata[m.id]=items[0];
     if(generation===state.generation)renderLabel();
   }).catch(()=>{});
 }catch(e){
   if(signal.aborted)return;
   console.error(e);forgetCoordinates(m.id);
   state.loading=false;viewer.setAttribute('aria-busy','false');
   sequence.setData([], 'Sequence unavailable');
   world.classList.add('load-error');$('#retry-load').hidden=false;
   setProgress(e.message.includes('WebGL')?'WebGL is unavailable in this browser.':'This structure could not load.',0);
   updateControls();
 }
}
function validCamera(c){return c&&['position','target','up'].every(k=>Array.isArray(c[k])&&c[k].length===3&&c[k].every(Number.isFinite));}
async function action(fn){try{await fn();}catch(e){console.error(e);toast('That operation could not finish. Try again.');}}
async function restore(){layers.close();stage.stopMeasurement();await withIsolationUpdate(()=>stage.restore());}
function renderInspector(){if(!state.stats)return;$('#inspector').innerHTML=`<div class="popover-heading"><b>Structure</b><button data-close="inspector" aria-label="Close structure controls">${icon('close')}</button></div><div class="inspector-facts">${number(state.stats.atoms)} atoms · Assembly ${esc(state.item.assembly||'1')}</div><label>Colour<select id="color"><option value="chain-id">By chain</option><option value="sequence-id">By sequence position</option><option value="element-symbol">By element</option><option value="uniform">Uniform</option></select></label><div class="part-section"><span>Chains</span><div class="chain-list">${state.stats.chains.map(c=>`<button data-chain="${esc(c.id)}"><i style="--swatch:#${c.color.toString(16).padStart(6,'0')}"></i>${esc(c.id)}</button>`).join('')}</div></div>${state.stats.ligands.length?`<div class="part-section"><span>Ligands & ions</span><div class="ligand-list">${state.stats.ligands.map(l=>`<button data-ligand="${esc(l.id)}" data-tip="${esc(l.name)}">${esc(l.id)}</button>`).join('')}</div></div>`:''}<label>Theme<select id="theme">${themes.map(t=>`<option value="${t.id}">${t.name}</option>`).join('')}</select></label><div class="utility-actions"><button id="measure">${icon('ruler')}${stage?.measuring?'Cancel measurement':'Measure distance'}</button><button id="clear-measurements">${icon('eraser')}Clear distances</button><button id="export">${icon('download')}Export image</button><button id="share">${icon('share')}Copy view link</button></div>`;if(mobileLayout.matches)$('#inspector').insertBefore($('#color').closest('label'),$('#theme').closest('label'));$('#color').value=state.color;$('#theme').value=currentTheme().id;layers.enhance($('#inspector'));updatePartSelection();}
function renderDetails(){const m=state.item,info=metadata[m.id]||m;$('#details').innerHTML=`<div class="popover-heading"><b>${esc(m.id)}</b><button data-close="details" aria-label="Close structure information">${icon('close')}</button></div><p class="entry-title">${esc(info.title||m.description||m.name)}</p><dl><dt>Method</dt><dd>${esc(info.method||'Experimental')}</dd><dt>Resolution</dt><dd>${info.resolution?esc(info.resolution)+' Å':'Not reported / not applicable'}</dd><dt>Source</dt><dd>${esc(info.organism||'See PDB record')}</dd><dt>Assembly</dt><dd>${esc(m.assembly||'1')}${state.stats?' · '+number(state.stats.atoms)+' atoms':''}</dd></dl><a class="source-link" href="https://www.rcsb.org/structure/${esc(m.id)}" target="_blank" rel="noopener">Original PDB record ${icon('external')}</a><p class="scientific-note">Experimental coordinates. Colours are illustrative. The surface is a Gaussian envelope, not an electron-density map.</p>`;}
function updatePartSelection(){
 const isolated=stage?.isolated;
 $$('#inspector [data-chain],#inspector [data-ligand]').forEach(b=>b.setAttribute('aria-pressed',String(!!isolated&&b.dataset[isolated.kind]===isolated.id)));
}
function updateIsolationControls(){
 const isolated=stage.isolated,bar=$('#context-bar');
 if(isolated){
  const label=isolated.kind==='chain'?'Chain '+isolated.id:isolated.id;
  const caption=bar.querySelector('span');
  caption.textContent=label;caption.title=label;
  if(bar.hidden||bar.inert)appear(bar,true);
 }else if(!bar.hidden&&!bar.inert)appear(bar,false);
 updatePartSelection();
}
async function withIsolationUpdate(change){
 const generation=state.generation;
 try{await change();}
 finally{if(generation===state.generation)updateIsolationControls();}
}
function isolate(kind,id){
 return withIsolationUpdate(()=>stage.isolate(kind,id));
}
function resetFilters(){for(const k of ['kind','organism','method']){state[k]='';$('#'+k).value='';$('#'+k).syncChoice?.();}state.sort='relevance';$('#sort').value='relevance';$('#sort').syncChoice?.();}
$('#search').addEventListener('input',e=>{state.query=e.target.value;queueSearch();$('#clear-search').hidden=!state.query;});
$('#search').addEventListener('keydown',e=>{if(e.key==='ArrowDown'){e.preventDefault();$('#results .molecule')?.focus();}});
$('#results').addEventListener('keydown',e=>{const cards=$$('.molecule');const index=cards.indexOf(e.target);if(index<0)return;const step=e.key==='ArrowRight'?1:e.key==='ArrowLeft'?-1:e.key==='ArrowDown'?2:e.key==='ArrowUp'?-2:0;if(step){e.preventDefault();cards[Math.max(0,Math.min(cards.length-1,index+step))]?.focus();}});
$('.search').addEventListener('submit',e=>{e.preventDefault();clearTimeout(searchTimer);runSearch();});
$('#clear-search').onclick=()=>{state.query='';$('#search').value='';$('#search').focus();runSearch();};
$('#filters-toggle').onclick=()=>layers.toggle($('#filters'),$('.search-meta'),'below');
$('#reset-filters').onclick=()=>{resetFilters();runSearch();};
for(const k of ['kind','organism','method','sort'])$('#'+k).onchange=e=>{state[k]=e.target.value;runSearch();};
$('#results').addEventListener('click',e=>{
 const card=e.target.closest('[data-id]');
 const item=card&&state.results.find(m=>m.id===card.dataset.id);
 if(!item)return;
 $('#search').blur();
 if(!state.loaded||item.id!==state.item.id)loadMolecule(item);
 else sequence.setBrowsing(false);
});
$('#results-tail').addEventListener('click',e=>{if(e.target.closest('#load-more'))runSearch(true);if(e.target.closest('#retry-search'))runSearch();if(e.target.closest('#reset-search')){state.query='';$('#search').value='';resetFilters();runSearch();}});
let appearanceGeneration;
async function changeAppearance(kind,value){
 if(!state.loaded)return;
 const generation=state.generation,signal=loadAbort.signal;
 state[kind==='representation'?'rep':'color']=value;
 state.loading=true;updateControls();
 if(appearanceGeneration===generation)return;
 appearanceGeneration=generation;
 $('.world').classList.add('rendering');
 const canvas3d=stage.plugin.canvas3d;
 const needsUpdate=()=>state.rep!==stage.representation||state.color!==stage.colorMode;
 try{
  while(!signal.aborted&&needsUpdate()){
    await crossfadeCanvas(canvas3d.webgl.gl.canvas,async()=>{
      while(!signal.aborted&&needsUpdate()){
        if(state.rep!==stage.representation)await stage.changeRepresentation(state.rep);
        else await stage.changeColor(state.color);
      }
      if(!signal.aborted){
        canvas3d.requestDraw();
        canvas3d.tick(performance.now(),{isSynchronous:true});
      }
    },signal);
  }
 }catch(e){
   if(!signal.aborted){state.rep=stage.representation;state.color=stage.colorMode;renderInspector();throw e;}
 }finally{
   if(appearanceGeneration===generation)appearanceGeneration=undefined;
   if(!signal.aborted){state.loading=false;$('.world').classList.remove('rendering');updateIsolationControls();updateControls();}
 }
}
$$('[data-rep]').forEach(b=>b.onclick=()=>action(async()=>{if(state.rep===b.dataset.rep)return;layers.close();await changeAppearance('representation',b.dataset.rep);}));
$('#fit').onclick=()=>action(restore);$('#restore').onclick=()=>action(restore);$('#retry-load').onclick=()=>loadMolecule(state.item);
$('#parts').onclick=()=>{if(layers.current?.el!==$('#inspector'))renderInspector();layers.toggle($('#inspector'),$('#parts'),'above');};
$('#structure-details').onclick=()=>{renderDetails();layers.toggle($('#details'),$('#structure-details'),'below');};
$('#immersive').onclick=()=>{layers.close();const immersive=$('.world').classList.toggle('immersive');$('.discovery').inert=immersive;const label=immersive?'Show search · F':'Collapse search · F';$('#immersive').setAttribute('aria-label',label);$('#immersive').setAttribute('aria-expanded',!immersive);$('#immersive').dataset.tip=label;$('#immersive').innerHTML=icon(immersive?'search':'back');stage?.reframe();};
$('#clear-selection').onclick=()=>{layers.close();stage.clearSelection();};
$('#focus-selection').onclick=()=>{layers.close();stage.focusSelected();};
$('#isolate-selection').onclick=()=>{layers.close();action(()=>withIsolationUpdate(()=>stage.isolateSelected()));};
$('#inspector').addEventListener('change',e=>{if(e.target.id==='color')action(()=>changeAppearance('color',e.target.value));if(e.target.id==='theme')stage?.applyTheme(setTheme(e.target.value));});
$('#inspector').addEventListener('click',e=>{const b=e.target.closest('button');if(!b)return;if(b.dataset.chain)action(()=>isolate('chain',b.dataset.chain));if(b.dataset.ligand)action(()=>isolate('ligand',b.dataset.ligand));if(b.id==='measure'){const on=stage.startMeasurement();toast(on?'Select two atoms to measure their distance.':'Measurement cancelled.');layers.close();}if(b.id==='clear-measurements')action(()=>stage.clearMeasurements());if(b.id==='export')action(async()=>{b.disabled=true;try{await stage.downloadImage();toast('Image exported.');}finally{b.disabled=false;}});if(b.id==='share')action(async()=>{const p=new URLSearchParams({pdb:state.item.id,rep:state.rep,color:state.color,camera:JSON.stringify(stage.plugin.canvas3d.camera.getSnapshot())});await navigator.clipboard.writeText(`${location.origin}${location.pathname}#${p}`);toast('View link copied.');});});
document.addEventListener('click',e=>{if(e.target.closest('[data-close]'))layers.close(true);});
document.addEventListener('keydown',e=>{const editing=e.target.matches('input,select,textarea,[role=combobox],[role=option]');if(e.key==='Escape'){
  if(e.repeat)return;
  e.preventDefault();
  layers.close(true);$('#search').blur();sequence.setBrowsing(false);canHover=false;clearHover();
  sequence.endDrag();sequence.preview(null);
  clearTimeout(toastTimer);$('.toast').classList.remove('visible');
  if(state.loaded)action(async()=>{
    const generation=state.generation;
    if(stage.measuring||stage.measurementPending||stage.distanceRefs?.length)await stage.clearMeasurements();
    if(generation===state.generation)await restore();
  });
  return;
 }if(editing||e.ctrlKey||e.metaKey||e.altKey)return;if(e.key.toLowerCase()==='t'&&!e.repeat){e.preventDefault();stage?.applyTheme(cycleTheme());if($('#theme')){$('#theme').value=currentTheme().id;$('#theme').syncChoice?.();}return;}if(e.key==='/'){e.preventDefault();if($('.world').classList.contains('immersive'))$('#immersive').click();$('#search').focus();}if(e.key.toLowerCase()==='r'&&state.loaded)action(restore);if(e.key.toLowerCase()==='f')$('#immersive').click();});
let navigationGeneration=0;
async function openLocation(){
 const navigation=++navigationGeneration,params=new URLSearchParams(location.hash.slice(1));
 const id=params.get('pdb')?.toUpperCase();
 let item=catalog.find(m=>m.id===id);
 if(!item&&id&&/^(?:[0-9][A-Z0-9]{3}|PDB_[A-Z0-9]{8})$/.test(id)){
   if(!state.loaded){
     $('#structure-id').textContent=id;$('#structure-name').textContent='Loading structure';$('#structure-meta').textContent='';
     loadThumbnail($('#load-image'),{id,remote:true});
   }
   try{item=(await fetchEntries([id]))[0];}
   catch{if(navigation===navigationGeneration)toast('The requested structure could not be found.');}
 }
 if(navigation!==navigationGeneration)return;
 item??=catalog[0];
 const rep=params.get('rep'),color=params.get('color');
 let camera;
 try{camera=JSON.parse(params.get('camera'));}catch{}
 await loadMolecule(item,{
   rep:['cartoon','surface','atoms','ball-and-stick'].includes(rep)?rep:item.representation||'cartoon',
   color:['chain-id','sequence-id','element-symbol','uniform'].includes(color)?color:params.has('color')?'chain-id':item.colorMode||'chain-id',
   camera,keepUrl:true
 });
}
window.addEventListener('hashchange',()=>action(openLocation));
async function start(){renderResults();updateControls();$('.world').classList.add('loading');openLocation();state.searching=true;renderSearchState();try{const data=await searchStructures({...state,offset:0,sort:'newest'});if(searchGeneration===0){state.total=data.total;state.offset=0;state.hasMore=data.hasMore;state.searching=false;renderResults(true);}}catch{if(searchGeneration===0){state.searching=false;state.searchError='Archive unavailable';renderSearchState();}}}
start();

import './refinement.css';






import './polish.css';
import './themes.css';
import './mobile.css';
import './sequence.css';
import './focus.css';
