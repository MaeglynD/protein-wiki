// Smooth motion is an explicit product preference, independent of OS settings.
document.documentElement.dataset.motion='smooth';
export const reduced=()=>false;

// Keep the last rendered molecule on screen while Mol* builds the next one.
// The two transparent images blend inside the viewer, over the live page theme.
export async function crossfadeCanvas(canvas,change,signal){
  if(signal.aborted)return;
  if(reduced()||!canvas.width||!canvas.height)return change();
  const frame=document.createElement('canvas');
  frame.className='appearance-frame';
  frame.setAttribute('aria-hidden','true');
  frame.width=canvas.width;
  frame.height=canvas.height;
  const context=frame.getContext('2d');
  if(!context)return change();
  try{context.drawImage(canvas,0,0);}catch{return change();}
  canvas.parentElement.append(frame);
  canvas.style.opacity='0';
  let incoming,outgoing,released=false;
  const release=()=>{
    if(released)return;
    released=true;
    incoming?.cancel();
    outgoing?.cancel();
    canvas.style.removeProperty('opacity');
    frame.remove();
  };
  signal.addEventListener('abort',release,{once:true});
  try{
    await change();
    if(signal.aborted)return;
    const timing={duration:280,easing:'ease-in-out',fill:'both'};
    incoming=canvas.animate([{opacity:0},{opacity:1}],timing);
    outgoing=frame.animate([{opacity:1},{opacity:0}],timing);
    await Promise.allSettled([incoming.finished,outgoing.finished]);
  }finally{
    signal.removeEventListener('abort',release);
    release();
  }
}
