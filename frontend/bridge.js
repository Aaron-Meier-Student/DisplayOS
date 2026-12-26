// Web apps have their own origin. Forward only keyboard gestures to the shell.
const keyboardHost = document.createElement('div');
document.body.append(keyboardHost);
const keyboardRoot = keyboardHost.attachShadow({mode:'open'});
keyboardRoot.innerHTML='<link rel="stylesheet" href="/.displayos/style.css"><div id="keys" hidden></div>';
const keyboard=keyboardRoot.querySelector('#keys');
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;');
const icon=name=>`<svg width="22" height="22" viewBox="0 0 256 256" fill="currentColor">${icons[name]}</svg>`;
const modal={open:false};
keyboardHost.style.cssText='color-scheme:dark;--red:#e32138;--edge:#313134;--fg:white;--raised:#29292d;position:relative;z-index:2147483647';
document.addEventListener('focusin',e=>{
  const el=e.target;
  if(el.matches('textarea,input:is([type=text],[type=search],[type=password],[type=email],[type=url],[type=tel],[type=number],:not([type]))')&&!el.readOnly) {
    if(el.type==='number'||el.inputMode==='numeric'||el.type==='tel') el.dataset.numeric='';
    el.inputMode='none';
  }
});
keyboardRoot.addEventListener('click',e=>{
  e.stopPropagation();
  const btn=e.target.closest('[data-key]');
  if(btn) typeKey(btn.dataset.key);
});
if(document.querySelector('[autofocus]'))document.querySelector('[autofocus]').focus();
for(const type of ['keydown','keyup']) document.addEventListener(type,e=>{
  const {key,code,ctrlKey,altKey,metaKey,shiftKey,repeat}=e;
  parent.postMessage({type,key,code,ctrlKey,altKey,metaKey,shiftKey,repeat},'*');
},true);
