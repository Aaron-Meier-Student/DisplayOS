let pin='', method='pin', accessTarget='dashboard';
let recording='', heldTimer, nextTimer, secondStep=false;
function authorize(target) {
  if(live)return lockDevice(target);
  accessTarget=target;
  pin=''; method='pin';
  go('locked');
}
function login() {
  const terminal=accessTarget==='terminal';
  const parts=clock().split(' ');
  return `<main class="lockscreen">
    <header>${brand}<div class="line">${icon(state.wifi?'wifi-high':'wifi-slash',24)}${previewButton()}</div></header>
    <div class="lockgrid">
      <section class="identity">
        <div class="location">${icon('monitor',21)}${esc(device.name)}</div>
        <div class="time"><span data-time>${parts[0]}</span> <span data-ampm>${parts[1]}</span></div>
        <div class="date" data-date>${dateText()}</div>
      </section>
      <form class="panel auth" id="login">
        <div class="auth-title">${tile(terminal?'terminal':'lock','red')}<h1>${terminal?'Terminal access':'Administrator access'}</h1></div>
        ${live?"":`<div class="segments">${['pin','password'].map(id=>button('method:'+id,id==='pin'?'PIN':'Password','',method===id?'selected':'')).join('')}</div>`}
        ${method==='pin'?`<div class="dots" aria-label="PIN">${'<i></i>'.repeat(live?6:4)}</div>
          <div class="pad">${[1,2,3,4,5,6,7,8,9].map(n=>button('digit:'+n,n)).join('')}
          ${ib('digit:erase','backspace','Backspace','ghost')}${button('digit:0','0')}
          <button class="primary" aria-label="Unlock" type="submit">${icon('arrow-right',26)}</button></div>`:
          `${field('password',live?'Password':'Preview password','type="password" maxlength="64"')}<button type="submit" class="primary full">Unlock ${icon('arrow-right')}</button>`}
        <div class="error" role="alert"></div>
        ${live?'':demoHint(method)}
      </form>
    </div>
    <footer>${button(terminal?'cancel-terminal':'return-app',terminal?'Back to menu':'Return to app','arrow-left','ghost')}${live?'':button('manager','Windows Manager','desktop','ghost')}</footer>
  </main>`;
}
function digit(value) {
  pin=value==='erase'?pin.slice(0,-1):(pin+value).slice(0,live?6:4);
  $('#login .error').textContent='';
  document.querySelectorAll('.dots i').forEach((dot,i)=>dot.classList.toggle('entered',i<pin.length));
}
function chord(e) {
  if (['Control','Meta','Alt','Shift'].includes(e.key)) return '';
  const key=e.code.startsWith('Key')?e.code.slice(3):e.key===' '?'Space':e.key.toUpperCase();
  return [e.ctrlKey?'Ctrl':'',e.altKey?'Alt':'',e.shiftKey?'Shift':'',e.metaKey?'Meta':'',key].filter(Boolean).join(' + ');
}
function stopRecording() { recording=''; }
function stopTrigger() {
  clearTimeout(heldTimer);
  clearTimeout(nextTimer);
  secondStep=false;
}
function beep() {
  try {
    const audio=new AudioContext(), tone=audio.createOscillator(), level=audio.createGain();
    level.gain.value=0.08;
    tone.frequency.value=740;
    tone.connect(level).connect(audio.destination);
    tone.onended=()=>audio.close();
    tone.start();tone.stop(audio.currentTime+0.14);
  } catch { /* A visual prompt is always shown too. */ }
}
function shortcut(e) {
  const key=chord(e), t=state.trigger;
  if(!key || t.mode==='disabled') return;
  if (key!==(secondStep?t.second:t.first)) {stopTrigger();return;}
  e.preventDefault();
  if(t.mode==='hold') {
    notice('Hold for '+t.seconds+' seconds');
    heldTimer=setTimeout(()=>authorize('dashboard'),t.seconds*1000);
  } else if (t.mode==='sequence' && !secondStep) {
    beep();secondStep=true;
    notice('Press '+t.second);
    nextTimer=setTimeout(stopTrigger,5000);
  } else authorize('dashboard');
}
document.addEventListener('keydown',e=>{
  if (recording) {
    e.preventDefault();
    const key=chord(e);
    if(!key) return;
    if(e.key!=='Escape') $('#'+recording).dataset.chord=key;
    $('#'+recording).textContent=$('#'+recording).dataset.chord;
    stopRecording();return;
  }
  if(e.key==='Escape' && inputTarget){e.preventDefault();hideKeyboard();return;}
  if (modal.open) return;
  if (page==='locked' && method==='pin' && !e.ctrlKey && !e.altKey && !e.metaKey) {
    if (/^\d$/.test(e.key) || e.key==='Backspace') {e.preventDefault();digit(e.key==='Backspace'?'erase':e.key);}
    if(e.key==='Enter' && !e.target.closest('button')) {e.preventDefault();if(live)task(unlock);else unlock();}
  }
  if(page==='app' && !e.repeat) shortcut(e);
});
document.addEventListener('keyup',()=>clearTimeout(heldTimer));
window.addEventListener('blur',stopTrigger);
