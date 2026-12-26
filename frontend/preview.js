let count=0, setupStep=0, timer, terminalLines=[];
const devicePages={dashboard, apps:packages, plugins:packages, usb:packages, network:settings,
  settings, access:settings, security:settings, manager, terminal};
function terminal() {
  return `<section class="panel terminal">${titlebar('Preview terminal',button('leave-terminal','Exit','sign-out'))}
    <p>Simulated session · Type help for commands. No shell access.</p>
    <div class="output">${esc(terminalLines.join('\n'))}</div>
    <form id="terminal" class="line"><span>$</span><input aria-label="Terminal command" autocomplete="off" inputmode="none" id="command" maxlength="100"><button class="primary">Run</button></form>
  </section>`;
}
function runCommand() {
  const cmd=$('#command').value.trim();
  const responses={help:'help · hostname · displayos list · displayos status · clear · exit',hostname:device.name,
    'displayos list':[...device.apps,...device.plugins].map(i=>state.library[i].name).join('\n'),
    'displayos status':'Active application: '+appName(device)};
  if(cmd==='exit') return authorize('dashboard');
  if(cmd==='clear') terminalLines=[];
  else terminalLines.push('$ '+cmd,Object.hasOwn(responses,cmd)?responses[cmd]:'Unrecognized preview command');
  $('.output').textContent=terminalLines.join('\n');
  $('.output').scrollTop=$('.output').scrollHeight;
  $('#command').value='';
}
function runningApp() {
  const current=state.library[device.active];
  return `<main class="running"><header>${brand}${previewButton()}</header>
    <section>${tile(current?.glyph||'stop','red')}<h1>${device.active===0?'Display ready':esc(current?.name||'Application stopped')}</h1>
      ${device.active===0?button('counter',count?'Inputs received: '+count:'Test input','hand-tap','primary large-button'):'<p>Application preview</p>'}
    </section><footer>${state.trigger.mode==='disabled'?'Local menu disabled':button('lock','Administrator menu','lock','ghost')}<small>${esc(triggerText())}</small></footer></main>`;
}
function setup() {
  const steps=['Welcome','Device','Review'];
  let content=empty('monitor','Welcome to DisplayOS','Choose how to use this display.',`<div class="line wrap">${button('app','Try DisplayOS','play')}${button('setup-next','Install DisplayOS','arrow-right','primary reverse')}</div>`);
  if(setupStep===1) content=`<h1>Device setup</h1>${field('setup-name','Device name','maxlength="35" value="'+esc(device.name)+'"')}${choices('setup-network','Wi-Fi',[['Home Wi-Fi','Home Wi-Fi'],['Studio','Studio'],['','Skip for now']],state.wifi?state.network:'')}`;
  if(setupStep===2) content=`<h1>Review installation</h1>${row('monitor',device.name,'Debian 13 · DisplayOS')}${row('hard-drive','Virtual disk · 12 GB','Simulated storage only')}${row('lock','Administrator access','Demo PIN 1234 · password displayos')}`;
  return `<main class="running"><header>${brand}${previewButton()}</header><section class="panel wizard">
    <div class="steps">${steps.map((s,i)=>`<span class="${i<=setupStep?'accent':''}">${i+1} &nbsp;${s}</span>`).join('')}</div>
    ${content}<div class="error" role="alert"></div>
    ${setupStep?`<div class="between">${button('setup-back','Back','arrow-left')}${button('setup-next',setupStep===1?'Continue':'Simulate installation','arrow-right','primary reverse')}</div>`:''}
    </section><footer>${button('lock','Exit setup','x','ghost')}<small>Setup preview · No disk changes</small></footer></main>`;
}
function boot(dest='app') {
  go('boot');
  timer=setTimeout(()=>go(dest),2200);
}
function render() {
  clearTimeout(timer); stopTrigger(); hideKeyboard();
  document.body.classList.toggle('big',state.large);
  document.body.classList.toggle('contrast',state.contrast);
  document.body.classList.toggle('reduced',state.reduced);
  if (devicePages[page]) view.innerHTML=shell(devicePages[page]());
  else if(page==='locked') view.innerHTML=login();
  else if(page==='app') view.innerHTML=runningApp();
  else if(page==='setup') view.innerHTML=setup();
  else if(page==='boot') view.innerHTML=`<div class="splash">${brand}<div class="progress"></div></div>`;
  else if(page==='off') view.innerHTML=`<div class="splash">${button('reboot','Power on','power')}</div>`;
  else if(page==='error') view.innerHTML=empty('warning','Application unavailable','The application stopped unexpectedly.',button('app','Restart app','arrow-clockwise','primary')+button('lock','Administrator menu','lock'));
  if (page==='app' && $('#view [data-do="counter"]')) $('#view [data-do="counter"]').focus({preventScroll:true});
  document.title=(page==='manager'?'Windows Manager':pages[page]||'DisplayOS')+' · DisplayOS preview';
}
function preview() {
  dialog('Preview controls',`<p>Local simulation. Use sample data only.</p>
    <div class="preview-options">
    ${[['device','Device login','lock'],['manager','Windows Manager','desktop'],['setup','First-time setup','gear'],['boot','Boot animation','power'],['app','Running app','play'],['error','App error','warning'],['usb-toggle',state.usb?'Eject test drive':'Insert test drive','usb'],['toggle:wifi',state.wifi?'Go offline':'Go online','wifi-high']].map(args=>button(...args)).join('')}</div>
    ${window.parent===window?choices('size','Device viewport',[['','Fit window'],['1280x800','1280 × 800'],['800x480','800 × 480'],['800x1280','800 × 1280'],['390x844','390 × 844']],''):''}
    ${button('reset','Reset preview data','arrow-counter-clockwise','ghost full')}`);
  if($('#size')) $('#size').onchange=()=>{
    const [w,h]=$('#size').value.split('x');
    if(!w)return;
    closeDialog();
    const frame=document.createElement('div');
    frame.className='viewport';
    frame.innerHTML=`<div class="between">${w} × ${h} ${button('fit','Exit viewport','arrows-out')}</div><iframe title="Device viewport" width="${w}" height="${h}" src="index.html${page==='manager'?'#manager':''}"></iframe>`;
    document.body.append(frame);
    view.inert=true;
    const scale=()=>frame.lastChild.style.transform='scale('+Math.min((innerWidth-20)/w,(innerHeight-96)/h,1)+')';
    scale();window.onresize=scale;
  };
}
function toggleSetting(key) {
  state[key]=!state[key];
  if(key==='wifi')logEvent('wifi-high',state.wifi?'Connected to '+state.network:'Wi-Fi disconnected');
  closeDialog();save();render();
}
function handle(action) {
  const [a,b,c]=action.split(':');
  const i=Number(b);
  if(['start','remove','enable','restart-plugin','default'].includes(a)) return packageAction(a,i);
  switch(a) {
    case 'sidebar':
      if(innerWidth<=760) document.body.classList.toggle('menu-open');
      else if(innerWidth<=1130) {$('.shell').classList.remove('collapsed');$('.shell').classList.toggle('expanded');}
      else {state.collapsed=!state.collapsed;save();render();}
      break;
    case 'nav':
      if(page==='manager') return showManager(b);
      if(b==='terminal'){terminalLines=[];return authorize('terminal');}
      if(page==='terminal') return authorize(b);
      go(b);break;
    case 'manager': selection.clear();filter='All';showManager();break;
    case 'device': case 'lock': case 'leave-terminal': case 'cancel-terminal': authorize('dashboard');break;
    case 'method':method=b;pin='';render();if(b==='password'){$('#password').focus();showKeyboard($('#password'));};break;
    case 'digit':digit(b);break;
    case 'app':case 'return-app':count=0;go('app');break;
    case 'counter':$('[data-do="counter"]').innerHTML=icon('hand-tap')+'Inputs received: '+(++count);break;
    case 'toggle':toggleSetting(b);break;
    case 'trigger':editTrigger();break;
    case 'record':
      if(recording) $('#'+recording).textContent=$('#'+recording).dataset.chord;
      recording=b;$('#'+b).textContent='Press keys now…';break;
    case 'close':closeDialog();break;
    case 'history':dialog('Recent activity',activity());break;
    case 'health':dialog('System health',`<p>Simulated hardware readings</p>${row('cpu','Processor','18% · 2 virtual cores')}${row('memory','Memory','0.78 GB of 2 GB')}${row('hard-drive','Storage','2.88 GB of 12 GB')}${row('thermometer','Temperature','43 °C')}`);break;
    case 'about':dialog('About DisplayOS',`<div class="about">${portrait}<div>${brand}<p>Created by <strong>MechanicManAaron</strong></p></div></div>
      <p>A dedicated display for everyday tasks, designed for people who find general-purpose devices difficult to use.</p>
      <h3>AI usage notice</h3><p>OpenAI Codex assisted with design, implementation, documentation and tests. Review simulated behavior before deploying to hardware.</p>
      <small>Montserrat · Phosphor Icons · Offline interface preview</small>`);break;
    case 'keys-demo':dialog('Touch input',field('demo','Sample text')+field('num','Number','data-numeric maxlength="8"'),'Done',closeDialog);break;
    case 'rename':dialog('Device name',field('name','Name','maxlength="35" value="'+esc(device.name)+'"'),'Save',()=>{
      if(!$('#name').value.trim())return fail('Enter a device name.');
      device.name=$('#name').value.trim();save();go('settings');
    });break;
    case 'connect':dialog('Connect to '+esc(b),'<p>Use a sample password. This connection is simulated.</p>'+field('wifi','Demo password','type="password" maxlength="64"'),'Connect',()=>{
      if(!$('#wifi').value)return fail('Enter a sample password.');
      state.network=b;logEvent('wifi-high','Connected to '+b);go('network');
    });break;
    case 'pair-device':
      if(device.status==='Unpaired')pair(0);
      else confirmAction('Unpair manager?','Remove simulated management access for this display.','Unpair',()=>{device.status='Unpaired';save();render();});
      break;
    case 'restart':logEvent('arrow-clockwise',appName(device)+' restarted');count=0;render();notice('Application restarted');break;
    case 'usb-toggle': state.usb=!state.usb;logEvent('usb',state.usb?'Test drive inserted':'Test drive ejected');closeDialog();render();notice(state.usb?'Test drive connected':'Test drive ejected');break;
    case 'install':confirmAction('Install '+esc(state.library[i].name)+'?','Simulated USB package. This adds a sample entry to this preview only.','Install',()=>applyPackage(i,[device]));break;
    case 'power':dialog('Power options',`<p>These controls affect the preview only.</p><div class="actions">${button('reboot','Restart','arrow-clockwise')}${button('off','Shut down','power','primary')}</div>`);break;
    case 'off':go('off');break;
    case 'boot':case 'reboot':device.active=device.startup;count=0;logEvent('power','System started');boot();break;
    case 'setup':setupStep=0;go('setup');break;
    case 'setup-back':setupStep--;render();break;
    case 'setup-next':
      if(setupStep===1) {
        const name=$('#setup-name').value.trim();
        if(!name)return fail('Enter a name.');
        device.name=name;state.wifi=!!$('#setup-network').value;
        if(state.wifi)state.network=$('#setup-network').value;
        save();
      }
      if(setupStep===2) {accessTarget='dashboard';method='pin';pin='';boot('locked');}
      else {setupStep++;render();}break;
    case 'error':go('error');break;
    case 'preview':preview();break;
    case 'fit':$('.viewport').remove();view.inert=false;window.onresize=null;state=restore();device=state.devices[0];authorize('dashboard');break;
    case 'reset':confirmAction('Reset preview?','Clear the simulated devices, settings and deployments in this browser.','Reset',()=>{
      state=initial();device=state.devices[0];save();selection.clear();count=0;authorize('dashboard');
    });break;
    default:managerAction(a,b,c);
  }
}
document.addEventListener('click',e=>{
  const key=e.target.closest('[data-key]');
  if(key)return typeKey(key.dataset.key);
  const btn=e.target.closest('[data-do]');
  if(btn) handle(btn.dataset.do);
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  if(e.target.id==='login')unlock();
  if(e.target.id==='popup'&&submitAction)submitAction();
  if(e.target.id==='terminal')runCommand();
});
modal.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
document.addEventListener('input',e=>{
  const key=e.target.dataset.range;
  if(!key)return;
  device[key]=Number(e.target.value);
  e.target.style.setProperty('--value',e.target.value+'%');
  e.target.parentElement.querySelector('output').textContent=e.target.value+'%';
  save();
});
window.addEventListener('storage',e=>{
  if(e.key!==storageKey)return;
  state=restore();device=state.devices[0];
  if(!modal.open && !inputTarget && page!=='locked')render();
});
setInterval(()=>{
  const t=clock();
  for(const [attr,val] of [['clock',t],['time',t.split(' ')[0]],['ampm',t.split(' ')[1]],['date',dateText()]]) {
    const el=$('[data-'+attr+']'); if(el)el.textContent=val;
  }
},10000);
render();
