import {icon} from './icons.js';
import {reduced} from './motion.js';
export {reduced};
const navigationKeys=new Set(['Tab','ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Home','End','PageUp','PageDown']);

// A letter shortcut can make a pointer-focused button match :focus-visible.
// Keep the current input mode until a pointer action or navigation key changes it.
export function trackFocusInput(){
  const root=document.documentElement;
  document.addEventListener('pointerdown',()=>{root.dataset.focusInput='pointer';},{capture:true,passive:true});
  document.addEventListener('keydown',event=>{
    if(navigationKeys.has(event.key) && !event.altKey && !event.metaKey)root.dataset.focusInput='keyboard';
  },true);
}
export function hasKeyboardFocus(element){
  return document.documentElement.dataset.focusInput!=='pointer' && element.matches(':focus-visible');
}
const ease='cubic-bezier(.16,1,.3,1)';
const placementProperties=['bottom','left','top','right','transform','translate'];
function changesPlacement(animation){
  if(animation.playState!=='running')return false;
  if(animation.transitionProperty)return placementProperties.includes(animation.transitionProperty);
  return animation.effect?.getKeyframes().some(frame=>placementProperties.some(key=>key in frame));
}
const animations=new WeakMap();
export function appear(el,show,{y=8,scale=.98,duration=300,delay=0}={}){
  const previous=animations.get(el);
  if(previous?.show===show)return previous.finished;
  if(!show&&el.hidden)return Promise.resolve();
  const closed={opacity:0,transform:`translateY(${y}px) scale(${scale})`};
  const open={opacity:1,transform:'none'};
  const end=show?open:closed;
  let start=show?closed:open;
  if(previous){
    const style=getComputedStyle(el);
    start={opacity:Number(style.opacity),transform:style.transform};
    previous.animation.cancel();
  }
  el.hidden=false;
  el.inert=!show;
  const distance=Math.abs(end.opacity-start.opacity);
  const animation=el.animate([start,end],{
    duration:reduced()?0:(show?duration:165)*Math.sqrt(distance),
    delay:previous||reduced()?0:delay,
    easing:show?ease:'cubic-bezier(.4,0,.7,1)',fill:'both'
  });
  const motion={animation,show};
  animations.set(el,motion);
  motion.finished=animation.finished.then(()=>{
    if(animations.get(el)!==motion)return;
    if(!show)el.hidden=true;
    animation.cancel();
    animations.delete(el);
  },()=>{});
  return motion.finished;
}

export class Layers {
  closingMenus=new WeakMap();
  constructor(onLayout=()=>{}){this.onLayout=onLayout;this.current=null;this.menu=null;window.addEventListener('resize',()=>this.position());document.addEventListener('scroll',e=>{if(this.menu&&e.target!==this.menu.el&&e.target.contains?.(this.menu.anchor))this.closeMenu();},true);document.addEventListener('pointerdown',e=>{if(this.menu&&!this.menu.el.contains(e.target)&&!this.menu.anchor.contains(e.target))this.closeMenu();const c=this.current;if(c&&!c.el.contains(e.target)&&!c.anchor.contains(e.target)&&!e.target.closest('.choice-menu'))this.close();});this.ro=new ResizeObserver(()=>this.position());}
  toggle(el,anchor,side='below'){if(this.current?.el===el){this.close();return;}this.open(el,anchor,side);}
  openAt(el,point){
    const anchor={point,contains:()=>false,setAttribute:()=>{},focus:()=>document.querySelector('#viewer').focus({preventScroll:true}),getBoundingClientRect:()=>({left:point.x,right:point.x,top:point.y,bottom:point.y,width:0,height:0})};
    this.open(el,anchor,'point');
  }
  open(el,anchor,side='below'){
    this.close();
    const world=document.querySelector('.world');
    const replacingSheet=innerWidth<=680&&el.id==='inspector'&&world.classList.contains('sequence-open');
    world.append(el);
    this.current={el,anchor,side};
    anchor.setAttribute('aria-expanded','true');
    document.querySelector(({filters:'#filters-toggle',inspector:'#parts',details:'#structure-details'})[el.id]||'#no-controller')?.setAttribute('aria-expanded','true');
    el.setAttribute('role','dialog');
    el.hidden=false;
    world.classList.add('layer-open');
    world.classList.toggle('inspector-open',el.id==='inspector');
    this.onLayout();
    this.place(this.current);
    this.ro.observe(el);
    appear(el,true,{y:el.style.transformOrigin.includes('bottom')?8:-8,delay:replacingSheet?70:0});
    this.followAnchor();
    el.setAttribute('aria-label',({filters:'Filter structures',inspector:'Structure controls',details:'Structure information',selection:el.querySelector('.selection-actions')?.hidden?'Distance measurement':'Structure selection'})[el.id]||'Options');
    if(side==='point'||innerWidth<=680){el.tabIndex=-1;el.focus({preventScroll:true});}
    else(el.querySelector('.choice')||el.querySelector('.selection-actions button')||el.querySelector('button,a'))?.focus({preventScroll:true});
  }
  close(focus=false){this.closeMenu();if(!this.current)return;const {el,anchor}=this.current;this.current=null;this.ro.unobserve(el);anchor.setAttribute('aria-expanded','false');document.querySelector(({filters:'#filters-toggle',inspector:'#parts',details:'#structure-details'})[el.id]||'#no-controller')?.setAttribute('aria-expanded','false');appear(el,false);document.querySelector('.world').classList.remove('layer-open','inspector-open');this.onLayout();if(focus)(document.querySelector(({filters:'#filters-toggle',inspector:'#parts',details:'#structure-details',selection:'#viewer'})[el.id]||'#no-controller')||anchor).focus({preventScroll:true});}
  place({el,anchor,side}){
    if(el.classList.contains('choice-menu')){this.placeMenu(el,anchor);return;}
    const world=document.querySelector('.world');
    if(el.id==='inspector'&&innerWidth<=680){
      const controls=document.querySelector('.scene-bottom'),dock=document.querySelector('.control-dock');
      const safe=parseFloat(getComputedStyle(world).getPropertyValue('--safe-bottom'))||0;
      const inset=parseFloat(getComputedStyle(controls).getPropertyValue('--dock-bottom'));
      const dockBottom=world.clientHeight-inset-safe;
      const immersive=world.classList.contains('immersive');
      const height=immersive?Math.min(320,world.clientHeight*.42):Math.max(100,inset-26);
      const top=immersive?dockBottom-dock.offsetHeight-height-12:dockBottom+12;
      Object.assign(el.style,{position:'fixed',left:'16px',top:top+'px',right:'16px',bottom:'auto',width:(innerWidth-32)+'px',maxHeight:height+'px',transformOrigin:immersive?'right bottom':'right top'});
      return;
    }
    if(!anchor.point&&!anchor.isConnected)return;if(side==='point'){this.placePoint(el,anchor.point);return;}const r=anchor.getBoundingClientRect(),margin=16,gap=12;el.style.maxHeight='';if(!el.classList.contains('choice-menu'))el.style.width='';const w=Math.min(parseFloat(getComputedStyle(el).width)||320,innerWidth-32);el.style.width=w+'px';let x=side==='above'?r.right-w:r.left;x=Math.min(innerWidth-w-margin,Math.max(margin,x));const availableAbove=r.top-gap-margin,availableBelow=innerHeight-r.bottom-gap-margin;let above=side==='above';if(above&&availableAbove<180&&availableBelow>availableAbove)above=false;if(!above&&availableBelow<180&&availableAbove>availableBelow)above=true;el.style.maxHeight=Math.max(110,above?availableAbove:availableBelow)+'px';const height=Math.min(el.scrollHeight,parseFloat(el.style.maxHeight));const y=above?r.top-height-gap:r.bottom+gap;Object.assign(el.style,{position:'fixed',left:x+'px',top:Math.max(margin,y)+'px',right:'auto',bottom:'auto',transformOrigin:`${Math.min(w-20,Math.max(20,r.left+r.width/2-x))}px ${above?'bottom':'top'}`});}
  placePoint(el,point){
    const world=document.querySelector('.world'),mobile=innerWidth<=680,immersive=world.classList.contains('immersive');
    const rail=document.querySelector('.discovery').getBoundingClientRect();
    const title=document.querySelector('.structure-label').getBoundingClientRect();
    const dock=document.querySelector('.scene-bottom').getBoundingClientRect();
    const margin=12, gap=12;
    const left=mobile||immersive?margin:rail.right+18, right=innerWidth-margin;
    const minimumHeight=mobile?106:78;
    const bottom=Math.min(innerHeight-margin,Math.max(margin+minimumHeight,dock.top-gap));
    const top=Math.max(margin,Math.min(title.bottom+gap,bottom-minimumHeight));
    el.style.setProperty('--selection-space',(right-left)+'px');
    el.style.maxHeight=(bottom-top)+'px';
    // offset dimensions include borders and ignore the entry animation's scale.
    const width=el.offsetWidth, height=el.offsetHeight;
    const roomRight=right-point.x-gap, roomLeft=point.x-left-gap;
    const roomAbove=point.y-top-gap, roomBelow=bottom-point.y-gap;
    const toRight=roomRight>=width || (roomLeft<width && roomRight>=roomLeft);
    const above=roomAbove>=height || (roomBelow<height && roomAbove>=roomBelow);
    const x=Math.max(left,Math.min(right-width,toRight?point.x+gap:point.x-gap-width));
    const y=Math.max(top,Math.min(bottom-height,above?point.y-gap-height:point.y+gap));
    Object.assign(el.style,{left:x+'px',top:y+'px',right:'auto',bottom:'auto',transformOrigin:(toRight?'left':'right')+' '+(above?'bottom':'top')});
  }
  position(){if(this.current)this.place(this.current);if(this.menu)this.place(this.menu);}
  followAnchor(){
    cancelAnimationFrame(this.anchorFrame);
    const moving=anchor=>{
      for(let node=anchor;node instanceof Element;node=node.parentElement){
        if(node.getAnimations().some(changesPlacement))return true;
      }
      return false;
    };
    const follow=()=>{
      const anchor=this.current?.anchor;
      const active=moving(anchor)||moving(this.menu?.anchor)||
        (anchor?.point&&(moving(document.querySelector('.scene-bottom'))||moving(document.querySelector('.structure-label'))));
      this.position();
      if(active)this.anchorFrame=requestAnimationFrame(follow);
    };
    this.anchorFrame=requestAnimationFrame(follow);
  }
  placeMenu(el, anchor) {
    const r = anchor.getBoundingClientRect(), margin = 12, gap = 6;
    const width = Math.min(innerWidth - 2 * margin, Math.max(140, r.width));
    el.style.width = width + 'px';
    const wanted = Math.min(el.scrollHeight + 2, 294);
    const below = Math.max(0, innerHeight - margin - r.bottom - gap);
    const above = Math.max(0, r.top - gap - margin);
    const menu = this.menu;
    if (menu.viewportWidth !== innerWidth || menu.viewportHeight !== innerHeight) {
      // Choose a side for the toolbar's destination. Its anchor can move two
      // hundred pixels on a phone while the sequence sheet is unfolding.
      let travel = 0;
      const dock = anchor.closest('.scene-bottom');
      if (dock && innerWidth <= 680) {
        const style = getComputedStyle(dock);
        const bottom = innerHeight - parseFloat(style.bottom) - parseFloat(style.getPropertyValue('--dock-bottom'));
        travel = bottom - dock.getBoundingClientRect().bottom;
      }
      menu.opensAbove = wanted > below - travel && above + travel > below - travel;
      menu.viewportWidth = innerWidth;
      menu.viewportHeight = innerHeight;
    }
    const opensAbove = menu.opensAbove;
    const height = Math.min(wanted, opensAbove ? above : below);
    Object.assign(el.style, {
      left: Math.max(margin, Math.min(r.left, innerWidth - margin - width)) + 'px',
      top: (opensAbove ? r.top - gap - height : r.bottom + gap) + 'px',
      maxHeight: height + 'px', transformOrigin: opensAbove ? 'left bottom' : 'left top'
    });
  }

  closeMenu(focus = false) {
    if (!this.menu) return;
    const {el, anchor} = this.menu;
    this.menu = null;
    anchor.setAttribute('aria-expanded', 'false');
    anchor.removeAttribute('aria-activedescendant');
    anchor.removeAttribute('aria-controls');
    el.removeAttribute('id');
    for (const option of el.children) option.removeAttribute('id');
    this.closingMenus.set(anchor,el);
    appear(el, false, {y:el.style.transformOrigin.includes('bottom') ? 5 : -5, scale:.985}).then(()=>{
      if(this.closingMenus.get(anchor)!==el || !el.hidden)return;
      this.closingMenus.delete(anchor);
      el.remove();
    });
    if (focus && anchor.isConnected) anchor.focus({preventScroll:true});
  }

  enhance(root = document) {
    for (const select of root.querySelectorAll('select:not([data-enhanced])')) this.enhanceSelect(select);
  }

  enhanceSelect(select) {
    const label = select.getAttribute('aria-label') || select.parentElement.firstChild?.textContent?.trim() || select.id;
    const trigger = document.createElement('button');
    trigger.type = 'button';
    trigger.id = select.id + '-choice';
    trigger.className = 'choice';
    trigger.setAttribute('role', 'combobox');
    trigger.setAttribute('aria-label', label);
    trigger.setAttribute('aria-haspopup', 'listbox');
    trigger.setAttribute('aria-expanded', 'false');
    trigger.innerHTML = `<span></span>${icon('chevron')}`;
    select.dataset.enhanced = 'true';
    select.hidden = true;
    select.tabIndex = -1;
    select.after(trigger);
    const sync = () => {
      trigger.firstElementChild.textContent = select.selectedOptions[0]?.textContent || '';
      trigger.disabled = !select.options.length || select.disabled;
    };
    sync();
    select.syncChoice = sync;
    select.addEventListener('change', sync);

    const open = () => {
      this.closeMenu();
      const el = this.closingMenus.get(trigger) || document.createElement('div');
      this.closingMenus.delete(trigger);
      el.replaceChildren();
      el.className = 'choice-menu glass';
      el.id = select.id + '-options';
      el.setAttribute('role', 'listbox');
      el.setAttribute('aria-label', label);
      const options = Array.from(select.options);
      for (const [i, source] of options.entries()) {
        const option = document.createElement('button');
        option.type = 'button';
        option.tabIndex = -1;
        option.id = el.id + '-' + i;
        option.setAttribute('role', 'option');
        option.setAttribute('aria-selected', String(source.selected));
        option.textContent = source.textContent;
        if (source.selected) option.insertAdjacentHTML('beforeend', icon('check'));
        option.onclick = () => commit(i);
        el.append(option);
      }
      document.querySelector('.world').append(el);
      this.menu = {el, anchor:trigger, side:'below'};
      trigger.setAttribute('aria-controls', el.id);
      trigger.setAttribute('aria-expanded', 'true');
      this.placeMenu(el, trigger);
      appear(el, true, {y:el.style.transformOrigin.includes('bottom') ? 5 : -5, scale:.985, duration:240});
      this.followAnchor();
      let active = -1, typed = '', typedAt = 0;
      const activate = i => {
        const option = el.children[i];
        if (!option) return;
        if (active >= 0) delete el.children[active].dataset.active;
        active = i;
        option.dataset.active = 'true';
        trigger.setAttribute('aria-activedescendant', option.id);
        const top = option.offsetTop, bottom = top + option.offsetHeight;
        if (top < el.scrollTop) el.scrollTop = top;
        else if (bottom > el.scrollTop + el.clientHeight) el.scrollTop = bottom - el.clientHeight;
      };
      const commit = i => {
        const changed = select.selectedIndex !== i;
        select.selectedIndex = i;
        this.closeMenu(true);
        if (changed) select.dispatchEvent(new Event('change', {bubbles:true}));
      };
      // Keep focus on the combobox while the popup is open. The active option
      // remains readable to assistive technology through aria-activedescendant.
      el.onmousedown = e => e.preventDefault();
      this.menu.navigate = e => {
        if (e.key === 'Tab') {commit(active);return;}
        if (e.key === 'Escape') {this.closeMenu(true);return;}
        if (e.key === 'Enter' || e.key === ' ') {e.preventDefault();commit(active);return;}
        const last = options.length - 1;
        const navigation = {ArrowDown:(active + 1) % options.length, ArrowUp:(active + last) % options.length, Home:0, End:last};
        if (Object.hasOwn(navigation, e.key)) {e.preventDefault();activate(navigation[e.key]);return;}
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        e.preventDefault();
        const now = performance.now();
        typed = (now - typedAt > 700 ? '' : typed) + e.key.toLowerCase();
        typedAt = now;
        for (let n = 0; n < options.length; n++) {
          const i = (active + n + (typed.length === 1 ? 1 : 0)) % options.length;
          const option = options[i];
          if ((option.dataset.searchText || option.textContent).toLowerCase().startsWith(typed)) {
            activate(i);break;
          }
        }
      };
      activate(Math.max(0, select.selectedIndex));
    };
    trigger.onclick = () => {if (this.menu?.anchor === trigger) this.closeMenu();else open();};
    trigger.onkeydown = e => {
      if (this.menu?.anchor === trigger) {this.menu.navigate(e);return;}
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {e.preventDefault();open();}
    };
    trigger.onblur = e => {
      if (this.menu?.anchor === trigger && !this.menu.el.contains(e.relatedTarget)) this.closeMenu();
    };
  }
}


export function tooltips(){
  const el=document.createElement('div');
  el.className='ui-tooltip glass';el.hidden=true;el.setAttribute('role','tooltip');
  document.querySelector('.world').append(el);
  let timer,target;
  const hide=()=>{
    clearTimeout(timer);target=null;
    if(!el.hidden&&!el.inert)appear(el,false,{y:3,scale:1});
  };
  document.addEventListener('pointerover',e=>{
    if(e.pointerType==='touch')return;
    const button=e.target.closest('[data-tip]');
    if(button===target)return;
    hide();
    if(!button)return;
    target=button;
    timer=setTimeout(()=>{
      if(!button.isConnected || button.closest('[inert],[hidden]') || !button.matches(':hover'))return;
      el.textContent=button.dataset.tip;el.hidden=false;
      const r=button.getBoundingClientRect();
      el.style.left=Math.min(innerWidth-el.offsetWidth-12,Math.max(12,r.left+r.width/2-el.offsetWidth/2))+'px';
      el.style.top=(r.top>90?r.top-el.offsetHeight-9:r.bottom+9)+'px';
      appear(el,true,{y:3,scale:1,duration:160});
    },500);
  });
  document.addEventListener('pointerout',e=>{if(!e.relatedTarget)hide();});
  document.addEventListener('pointerdown',hide);
  document.addEventListener('scroll',hide,true);
  window.addEventListener('blur',hide);
}


