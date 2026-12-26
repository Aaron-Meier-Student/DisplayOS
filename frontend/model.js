const role=document.body.dataset.role;
const live=!!role;
const $ = q => document.querySelector(q);
const view = $('#view'), modal = $('#modal'), keyboard = $('#keys');
const esc = value => String(value).replace(/[&<>"']/g, ch => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[ch]);
function icon(name, size=22) {
  return `<svg width="${size}" height="${size}" aria-hidden="true" viewBox="0 0 256 256" fill="currentColor">${icons[name]}</svg>`;
}
function button(action, text, glyph='', style='', title='') {
  return `<button type="button" class="${style}" data-do="${esc(action)}" ${title ? `title="${esc(title)}" aria-label="${esc(title)}"` : ''}>${glyph ? icon(glyph) : ''}${text}</button>`;
}
const ib = (action, glyph, title, style='') => button(action,'',glyph,'icon '+style,title);
const pill = (label, color='') => `<span class="badge ${color}"><i></i>${esc(label)}</span>`;
const tile = (glyph,color='') => `<span class="tile ${color}">${icon(glyph,26)}</span>`;
const titlebar = (label, extra='') => `<div class="between"><h2>${label}</h2>${extra}</div>`;
const brand = '<span class="wordmark">Display<span>OS</span></span>';
const portrait = '<img class="avatar" alt="" src="assets/aaron.png">';
const closeButton = () => ib('close','x','Close','ghost');
const field = (id,label,attrs='') => `<label class="field">${label}<input id="${id}" autocomplete="off" spellcheck="false" inputmode="none" ${attrs}></label>`;
const choices = (id,label,items,current) => `<label class="field">${label}<select id="${id}">${items.map(([k,n])=>`<option value="${esc(k)}" ${current===k?'selected':''}>${esc(n)}</option>`).join('')}</select></label>`;
const row = (glyph, label, detail, extra='', color='') => `<div class="row">${tile(glyph,color)}<div class="grow"><strong>${esc(label)}</strong><small>${esc(detail)}</small></div>${extra}</div>`;
function toggle(key,on,label) {
  return `<button class="toggle" type="button" role="switch" aria-checked="${on}" aria-label="${esc(label)}" data-do="toggle:${key}"><span></span></button>`;
}
const clock = () => new Date().toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
const dateText = () => new Date().toLocaleDateString('en-US',{weekday:'long',month:'long',day:'numeric'});
const previewButton = () => live ? "" : button('preview','<span>Preview</span>','sliders-horizontal','preview-btn','Preview controls');
let state = live ? {devices:[],events:[],library:[],wifi:true} : restore();
let device = state.devices[0];
function logEvent(glyph,text) {
  state.events.unshift([glyph,text,clock()]);
  state.events.length = Math.min(state.events.length,20);
  save();
}
let page = !live && location.hash==='#manager' ? 'manager' : 'locked';
let toastTimer;
function notice(text) {
  clearTimeout(toastTimer);
  $('#toast').textContent = text;
  $('#toast').classList.add('visible');
  toastTimer = setTimeout(()=>$('#toast').classList.remove('visible'),3200);
}
let submitAction, escapeAction;
function closeDialog() {
  if(modal.dataset.pairing){
    delete modal.dataset.pairing;
    api('answer',{approve:false}).catch(report);
  }
  hideKeyboard();
  if (modal.open) modal.close();
  modal.innerHTML='';
  modal.className='';
  submitAction = escapeAction = null;
  stopRecording();
}
function dialog(title,html,submit='',handler=null,style='') {
  closeDialog();
  modal.className=style;
  modal.innerHTML=`<form id="popup"><div class="between"><h2>${title}</h2>${closeButton()}</div>${html}
    <div class="error" role="alert"></div>
    ${submit?`<div class="actions">${button('close','Cancel','','ghost')}<button type="submit" class="primary">${submit}</button></div>`:''}</form>`;
  submitAction=handler;
  modal.showModal();
}
function fail(text) { (modal.open ? modal : view).querySelector('.error').textContent=text; }
function confirmAction(title,detail,submit,fn) {
  dialog(title,`<p>${esc(detail)}</p>`,submit,()=>{closeDialog();fn();});
}
function go(dest) {
  closeDialog();
  document.body.classList.remove('menu-open');
  page=dest;
  render();
  window.scrollTo(0,0);
}
const appName = d => state.library[d.active]?.name || 'Stopped';
function isOnline(d) { return d.status==='Online' && (d!==device || state.wifi); }
function statusOf(d) { return d.status==='Unpaired' ? 'Unpaired' : isOnline(d) ? 'Online' : 'Offline'; }
function activity(count=20) {
  return state.events.slice(0,count).map(([glyph,text,time])=>`<div class="event">${icon(glyph,19)}<span>${esc(text)}</span><small>${esc(time)}</small></div>`).join('');
}
