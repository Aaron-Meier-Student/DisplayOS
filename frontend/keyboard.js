let inputTarget, layout='letters', shift=false;
function hideKeyboard() {
  keyboard.hidden=true;
  keyboard.innerHTML='';
  if (keyboard.parentNode===modal) document.body.append(keyboard);
  document.body.classList.remove('typing');
  inputTarget=null;
}
function showKeyboard(input) {
  if (inputTarget===input && !keyboard.hidden) return;
  inputTarget=input;
  layout=input.dataset.numeric!==undefined || input.inputMode==='numeric'?'numeric':'letters';
  shift=false;
  if(modal.open) modal.append(keyboard);
  keyboard.hidden=false;
  document.body.classList.add('typing');
  paintKeyboard();
  requestAnimationFrame(()=>{
    if (inputTarget!==input) return;
    input.scrollIntoView({block:'nearest'});
    const overlap=input.getBoundingClientRect().bottom-keyboard.getBoundingClientRect().top+12;
    if (!modal.open && overlap>0) window.scrollBy(0,overlap);
  });
}
function paintKeyboard() {
  const letterRows = ['qwertyuiop','asdfghjkl','zxcvbnm'];
  const symbolRows = shift ? ['1234567890', '()[]{}<>~', '=|"\'^\\\`'] : ['1234567890','@#$%&*-+/',"!?.,:;_"];
  const glyphs = {erase:'backspace',shift:'arrow-fat-up',done:'check',hide:'keyboard'};
  function key(value,label=value,style='') {
    return `<button type="button" aria-label="${esc(label)}" class="${style}" data-key="${esc(value)}">${glyphs[value]?icon(glyphs[value]):esc(label)}</button>`;
  }
  const digits = ['123','456','789','0'];
  const rows=layout==='numeric'?digits:layout==='symbols'?symbolRows:letterRows;
  keyboard.innerHTML=`<div class="keyboard ${layout}">${rows.map((letters,n)=>{
    let content=[...letters].map(ch=>key(shift?ch.toUpperCase():ch)).join('');
    if (layout==='numeric' && n===3) content=key('erase','Backspace')+content+key('done','Done','primary');
    if (layout!=='numeric' && n===2) content=key('shift','Shift',shift?'on':'')+content+key('erase','Backspace');
    return '<div>'+content+'</div>';
  }).join('')}
  ${layout==='numeric'?'':`<div>${key('symbols',layout==='letters'?'123':'ABC')}${key('hide','Hide keyboard')}${key(' ','Space','wide')}${key('.')} ${key('done','Done','primary')}</div>`}
  </div>`;
  document.body.style.setProperty('--keys',keyboard.offsetHeight+'px');
}
function typeKey(k) {
  const input=inputTarget;
  if (!input) return;
  if (k==='done'||k==='hide') {hideKeyboard();input.blur();return;}
  if (k==='shift') {shift=!shift;paintKeyboard();return;}
  if (k==='symbols') {layout=layout==='letters'?'symbols':'letters';shift=false;paintKeyboard();return;}
  const a=input.selectionStart, b=input.selectionEnd;
  if (a===null) {
    if(k==='erase') input.value=input.value.slice(0,-1);
    else if(input.maxLength<0||input.value.length<input.maxLength) input.value+=k;
  } else if (k==='erase') input.setRangeText('',a===b?Math.max(0,a-1):a,b,'end');
  else if (input.maxLength<0 || input.value.length-(b-a)<input.maxLength) input.setRangeText(k,a,b,'end');
  input.dispatchEvent(new Event('input',{bubbles:true}));
  if (shift) {shift=false;paintKeyboard();}
}
document.addEventListener('pointerdown',e=>{
  if (keyboard.contains(e.target)) {if(e.pointerType==='mouse') e.preventDefault();return;}

});
document.addEventListener('keyup',e=>{
  if(e.key==='Tab' && e.target.matches('input[inputmode="none"],input[inputmode="numeric"],textarea[inputmode="none"]')) showKeyboard(e.target);
});
document.addEventListener('click',e=>{
  const input=e.target.closest('input[inputmode="none"],input[inputmode="numeric"],textarea[inputmode="none"]');
  if (input) showKeyboard(input);
  else if (inputTarget && !keyboard.contains(e.target)) hideKeyboard();
});
