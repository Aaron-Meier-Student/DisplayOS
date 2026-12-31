// Production transport. Neither demo credentials nor simulated operations are loaded.
const token=location.hash.slice(1), desktop=role==='manager';
let info={}, files=[], networks=[], consoleText='', lastInput=Date.now(), pairingTimer;
let busy=false, sequence=0;
async function api(op,data={}) {
  const response=await fetch('/api',{method:'POST',headers:{Authorization:'Bearer '+token,
    'Content-Type':'application/json'},body:JSON.stringify({op,...data})});
  const result=await response.json();
  if(result.error) {
    if(result.error==='Locked') lockDevice('dashboard');
    throw Error(result.error);
  }
  return result.value;
}
function report(error) {
  const target=(modal.open?modal:view).querySelector('.error');
  if(target) target.textContent=error.message;
  else notice(error.message);
}
// Keep pending operations visible even while a native dialog is open.
async function progress(label,fn) {
  const banner=document.createElement('div');
  banner.className='pending';
  banner.setAttribute('role','status');
  banner.innerHTML='<span></span><progress></progress>';
  const target=modal.open?modal.querySelector('form'):document.body;
  const start=Date.now();
  const update=()=>banner.firstChild.textContent=label+' · '+Math.floor((Date.now()-start)/1000)+' s';
  update();
  target.append(banner);
  const interval=setInterval(update,1000);
  try {return await fn();}
  finally {clearInterval(interval);banner.remove();}
}
async function task(fn) {
  if(busy)return;
  busy=true;
  try {await fn();}catch(e){report(e);}finally{busy=false;}
}
function save() {
  const {contrast,large,reduced,collapsed,trigger,menuIcon}=state;
  if(desktop) localStorage.setItem('collapsed',String(!!collapsed));
  else api('prefs',{prefs:{contrast,large,reduced,collapsed,trigger,menuIcon}}).catch(report);
}
function updatePublic(data) {
  info=data;
  method=info.method||'pin';
  Object.assign(state,{trigger:{mode:'tap',first:'Ctrl + Shift + M',second:'Ctrl + Shift + A',seconds:2}},info.prefs);
  device={name:info.name,ip:device?.ip||''};
}
function inventory(devices,local=[]) {
  state.library=[];
  function add(id,name,type) {
    let index=state.library.findIndex(p=>p.id===id&&p.type===type);
    if(index<0){
      const builtIn=id==='example'&&type==='app';
      index=state.library.push({id,name,type,builtIn,glyph:builtIn?'hand-tap':type==='app'?'stack':'puzzle-piece'})-1;
    }
    return index;
  }
  state.devices=devices.map(d=>{
    const app=id=>add(id,d.names?.[id]||id,'app');
    const plugin=id=>add(id,d.plugins[id],'plugin');
    return {...d,apps:(d.apps||[]).map(app),plugins:Object.keys(d.plugins||{}).map(plugin),
      disabled:(d.disabled||[]).map(plugin),failed:(d.failed||[]).map(plugin),
      active:d.active?app(d.active):null,startup:app(d.startup||'example')};
  });
  for(const file of local){
    const id=file.split('.')[0];
    state.library[add(id,id,file.endsWith('.dapp')?'app':'plugin')].local=file;
  }
  device=state.devices[0];
}
let fleetSnapshot='';
async function refresh(background=false) {
  if(desktop) {
    const data=await api('fleet');
    const detail=modal.open && modal.classList.contains('detail');
    if((modal.open && !detail) || (background && (busy || document.querySelector('button:active'))))return;
    const snapshot=JSON.stringify(data);
    if(snapshot===fleetSnapshot)return;
    fleetSnapshot=snapshot;
    const selected=new Set([...selection].map(i=>state.devices[i].host));
    const host=detail && state.devices[modal.dataset.device].host;
    const tab=modal.dataset.tab;
    state.events=data.events;
    inventory(data.devices,data.packages);
    selection.clear();
    state.devices.forEach((d,i)=>{if(selected.has(d.host)&&isOnline(d))selection.add(i);});
    if(background){
      const focused=document.activeElement.dataset.do;
      const scroll=modal.scrollTop;
      render();
      if(detail){
        const index=state.devices.findIndex(d=>d.host===host);
        if(index<0)closeDialog();
        else {manage(index,tab);modal.scrollTop=scroll;}
      }
      if(focused)document.querySelector('[data-do="'+CSS.escape(focused)+'"]')?.focus({preventScroll:true});
    }
  } else {
    const data=await api('status');
    inventory([{...data,status:data.paired?'Online':'Unpaired'}]);
    Object.assign(state,{events:data.events,health:data.health,network:data.network,radio:data.radio,wifi:!!data.ip});
  }
}
function credentialFields() {
  return choices('method','Unlock with',[['pin','Six-digit PIN'],['password','Password · 10 or more characters']],method)
    +field('secret','New credential','type="password" maxlength="64"')
    +field('repeat','Repeat credential','type="password" maxlength="64"');
}
function inputMode() {
  const select=$('#method');
  if(!select)return;
  select.onchange=()=>{
    for(const el of [$('#secret'),$('#repeat')]){
      el.value='';
      el.maxLength=select.value==='pin'?6:64;
      if(select.value==='pin')el.dataset.numeric='';
      else delete el.dataset.numeric;
    }
  };
  select.onchange();
}
async function enroll(setup) {
  if($('#secret').value!==$('#repeat').value)throw Error('The entries do not match.');
  const data=await api(setup?'setup':'credential',{name:$('#name')?.value,method:$('#method').value,password:$('#secret').value});
  if(setup){updatePublic(data);go('app');}
  else await lockDevice('dashboard');
}
function setup() {
  return `<main class="running"><header>${brand}</header><form id="setup" class="panel wizard" style="width:min(100%,540px);margin:auto">
    <h1>Welcome to DisplayOS</h1><p>${info.live?'Live session · Changes disappear after reboot. Choose Install from the boot menu to keep them.':'Protect the administrator menu and terminal. Keep this credential somewhere safe.'}</p>
    ${field('name','Device name','maxlength="35" value="'+esc(info.name)+'"')}${credentialFields()}
    <div class="error" role="alert"></div><button class="primary full">Finish setup</button></form></main>`;
}
async function lockDevice(target) {
  if(desktop)return;
  const current=++sequence;
  accessTarget=target;pin='';consoleText='';
  go('boot');
  const result=await api('lock');
  if(current!==sequence)return;
  updatePublic(result);
  go(info.method?'locked':'setup');
}
async function unlock() {
  const terminal=accessTarget==='terminal';
  const password=method==='pin'?pin:$('#password').value;
  pin='';
  if(method==='pin')digit('');
  else $('#password').value='';
  const generation=sequence;
  await api('unlock',{password,terminal});
  if(!terminal)await refresh();
  if(generation===sequence)go(accessTarget);
}
async function openApp() {
  sequence++;
  updatePublic(await api('lock'));
  go('app');
}
function usbPage() {
  return `<section class="panel">${titlebar('USB packages',button('scan','Scan','usb')+button('eject','Eject'))}
    ${files.map((file,i)=>row('package',file.split('/').pop(),file,button('install:'+i,'Install'))).join('')||empty('usb','No packages found','Insert a USB drive and scan for .dapp and .dplugin files.')}</section>`;
}
function networkPage() {
  return `<section class="panel">${titlebar('Wi-Fi',toggle('wifi',state.radio,'Wi-Fi'))}
    ${row('desktop',state.network||'Network',device.ip||'Offline',button('rescan','Refresh'))}
    ${state.radio?networks.map((n,i)=>row('wifi-high',n,'Wi-Fi',button('connect:'+i,'Connect'))).join(''):''}</section>`;
}
function terminal() {
  return `<section class="panel terminal">${titlebar('Terminal',button('lock','Exit','sign-out'))}
    <p>Runs as displayos. Each command starts a new shell with a 20 second limit.</p>
    <div class="output">${esc(consoleText)}</div><form id="terminal" class="line"><span>$</span>
    <input id="command" aria-label="Command" autocomplete="off" inputmode="none"><button class="primary">Run</button></form></section>`;
}
function render() {
  document.title=desktop?'DisplayOS Manager':'DisplayOS';
  const existing=$('#application');
  if(existing)existing.hidden=page!=='app';
  stopTrigger();hideKeyboard();
  for(const [key,cls] of [['large','big'],['contrast','contrast'],['reduced','reduced']])document.body.classList.toggle(cls,!!state[key]);
  const pages={dashboard,security:settings,settings,access:settings,network:settings,usb:packages,apps:packages,plugins:packages,terminal,manager};
  if(pages[page])view.innerHTML=shell(pages[page]());
  else if(page==='locked')view.innerHTML=login();
  else if(page==='setup'){view.innerHTML=setup();inputMode();}
  else if(page==='app'){
    let frame=existing;
    if(!frame){
      frame=document.createElement('iframe');
      frame.id='application';frame.title='Display application';
      frame.setAttribute('sandbox','allow-scripts allow-same-origin allow-forms');
      document.body.prepend(frame);
    }
    if(frame.src!==info.url)frame.src=info.url;
    view.innerHTML=menuVisible()?`<div id="app-menu">${ib('lock','lock','Administrator menu','ghost')}</div>`:'';
    frame.focus();
  } else view.innerHTML=`<div class="splash">${brand}<div class="progress"></div></div>`;
}
window.addEventListener('message',event=>{
  if(page!=='app'||event.source!==$('#application')?.contentWindow)return;
  const e=event.data;
  if(e?.type==='keyup')clearTimeout(heldTimer);
  if(e?.type==='keydown'&&!e.repeat&&typeof e.key==='string'&&typeof e.code==='string')shortcut({...e,preventDefault(){}});
});
async function navigate(dest) {
  if(desktop)return showManager(dest);
  if(page==='terminal'||dest==='terminal')return lockDevice(dest);
  if(['apps','plugins','settings','security','dashboard'].includes(dest))await refresh();
  go(dest);
  if(dest==='network')await scanNetwork();
  if(dest==='usb')await scanUSB();
}
async function scanUSB(){files=await progress('Scanning USB drives…',()=>api('scan'));render();}
async function scanNetwork(data={}) {
  const label=data.ssid?'Connecting to '+data.ssid+'…':data.enabled===false?'Turning Wi-Fi off…':'Scanning for networks…';
  hideKeyboard();
  const n=await progress(label,()=>api('network',data));
  networks=n.ssids;state.radio=n.radio;state.network=n.network;state.wifi=!!n.ip;device.ip=n.ip;
  closeDialog();render();
  if(data.ssid)notice('Connected to '+data.ssid);
}
function confirmLive(title,text,submit,fn) {
  dialog(title,'<p>'+esc(text)+'</p>',submit,async()=>{closeDialog();await fn();});
}
async function sendTo(ids,request){
  const targets=ids.map(i=>state.devices[i]);
  const errors=[];
  closeDialog();
  for(const target of targets){
    const action=request.file?'Deploying '+request.file:'Sending command';
    try {await progress(action+' to '+target.name+'…',()=>api('send',{host:target.host,request}));}
    catch(error){errors.push(target.name+' · '+error.message);}
  }
  selection.clear();await refresh();render();
  if(errors.length)dialog('Action failed',errors.map(e=>'<p>'+esc(e)+'</p>').join(''));
  else notice('Completed on '+ids.length+' display(s)');
}
function deploy(ids,pkg) {
  const choicesOf=state.library.filter(p=>p.local);
  if(!choicesOf.length)return importDialog();
  const targets=state.devices.map((d,i)=>isOnline(d)?`<label class="row"><input type="checkbox" name="target" value="${i}" ${ids.includes(i)?'checked':''}>${esc(d.name)}</label>`:'').join('');
  dialog('Deploy package',choices('package','Package',choicesOf.map(p=>[p.local,p.local]),pkg?.local)+targets+'<p>Only deploy trusted packages. Existing versions will be replaced.</p>','Deploy',()=>{
    const selected=[...modal.querySelectorAll('[name=target]:checked')].map(n=>Number(n.value));
    if(!selected.length)throw Error('Select an online display.');
    return sendTo(selected,{file:$('#package').value});
  });
}
function importDialog(){
  dialog('Import package','<input id="file" type="file" accept=".dapp,.dplugin"><p>Choose a trusted .dapp or .dplugin package.</p>','Import',async()=>{
    const file=$('#file').files[0];
    if(!file||!/[.]d(app|plugin)$/i.test(file.name))throw Error('Select a .dapp or .dplugin package.');
    await progress('Importing '+file.name+'…',async()=>{
      const response=await fetch('/upload'+file.name.slice(file.name.lastIndexOf('.')).toLowerCase(),
        {method:'POST',headers:{Authorization:'Bearer '+token},body:file});
      const result=await response.json();
      if(result.error)throw Error(result.error);
    });
    closeDialog();await refresh();showManager('catalog');
  });
}
async function pair(data) {
  hideKeyboard();
  await progress('Opening pairing…',()=>api('pair',data));
  dialog('Pair display','<p id="pairing">'+(desktop?'Connecting to display…':'Waiting for Windows Manager…')+'</p><progress class="pair-progress"></progress>');
  if(!desktop)modal.dataset.pairing='yes';
  clearInterval(pairingTimer);
  pairingTimer=setInterval(async()=>{
    if(!$('#pairing')){clearInterval(pairingTimer);return;}
    try{
      const result=await api('code');
      if(!$('#pairing'))return;
      if(desktop){
        if(result.error)throw Error(result.error);
        if(result.done){clearInterval(pairingTimer);closeDialog();await refresh();render();notice('Paired');}
        else if(result.code)$('#pairing').textContent='Compare every group and approve on the display only if they match. '+result.code;
      } else if(result.startsWith('Manager at ')){
        clearInterval(pairingTimer);
        delete modal.dataset.pairing;
        dialog('Verify pairing','<p>'+esc(result)+'</p><p>Approve only if every group matches Windows Manager.</p>','Approve',async()=>{
          await progress('Enabling remote access…',()=>api('answer',{approve:true}));delete modal.dataset.pairing;closeDialog();await refresh();render();
        });
        modal.dataset.pairing='yes';
      } else {
        $('#pairing').textContent=result;
        if(result.startsWith('Pairing')){clearInterval(pairingTimer);$('.pair-progress').remove();}
      }
    }catch(e){clearInterval(pairingTimer);$('.pair-progress')?.remove();report(e);}
  },800);
}
async function packageAction(action,i) {
  const pkg=state.library[i], index=desktop?Number(modal.dataset.device):0;
  const target=state.devices[index];
  if(action==='enable')action=target.disabled.includes(i)?'enable-plugin':'disable-plugin';
  if(action==='remove'&&pkg.type==='plugin')action='remove-plugin';
  if(action==='start')action='launch';
  const request={action,app:pkg.id};
  const apply=async()=>{
    if(desktop)return sendTo([index],request);
    await api('package',{request});
    if(action==='launch')return openApp();
    await refresh();render();
  };
  if(action.startsWith('remove'))return confirmLive('Uninstall package?',pkg.name,'Uninstall',apply);
  await apply();
}
async function handle(action) {
  const [a,b,c]=action.split(':'), i=Number(b);
  if(['start','default','remove','enable','restart-plugin'].includes(a))return packageAction(a,i);
  switch(a){
    case 'close':return closeDialog();
    case 'sidebar':
      if(innerWidth<=760)document.body.classList.toggle('menu-open');
      else if(innerWidth<=1130){$('.shell').classList.remove('collapsed');$('.shell').classList.toggle('expanded');}
      else {state.collapsed=!state.collapsed;save();render();}
      break;
    case 'nav':return navigate(b);
    case 'digit':return digit(b);
    case 'lock':case 'cancel-terminal':return lockDevice('dashboard');
    case 'app':case 'return-app':return openApp();
    case 'restart':return packageAction('start',device.active);
    case 'history':return dialog('Recent activity',activity());
    case 'health':return dialog('System health',state.health.map((v,n)=>row(['cpu','memory','hard-drive'][n],['CPU','Memory','Storage'][n],v+'% used')).join(''));
    case 'about':return dialog('About DisplayOS',`<div class="about">${portrait}<div>${brand}<p>Created by MechanicManAaron</p></div></div>
      <p>Dedicated touch displays for people who find everyday devices difficult to use.</p>
      <h3>AI usage notice</h3><p>OpenAI Codex assisted with design, implementation, documentation and testing.</p>
      <small>Montserrat · Phosphor Icons</small>`);
    case 'power':return dialog('Power options',`<div class="actions">${button('reboot','Restart','arrow-clockwise')}${button('poweroff','Shut down','power','primary')}</div>`);
    case 'poweroff':case 'reboot':return confirmLive('Confirm power action',device.name,a==='reboot'?'Restart':'Shut down',()=>api(a));
    case 'keys-demo':return dialog('Touch input',field('demo','Text')+field('num','Number','data-numeric maxlength="8"'),'Done',closeDialog);
    case 'rename':return dialog('Device name',field('name','Name','maxlength="35" value="'+esc(device.name)+'"'),'Save',async()=>{
      await api('name',{name:$('#name').value});await refresh();go('settings');
    });
    case 'credential':dialog('Change credential',credentialFields(),'Save',()=>enroll(false));inputMode();break;
    case 'trigger':return editTrigger();
    case 'record':recording=b;$('#'+b).textContent='Press keys now…';break;
    case 'toggle':
      if(b==='wifi')return scanNetwork({enabled:!state.radio});
      if(b==='menuIcon'){
        if(!hasShortcut())return notice('Configure a keyboard shortcut first.');
        state.menuIcon=!menuVisible();
      }else state[b]=!state[b];
      save();render();break;
    case 'rescan':return scanNetwork();
    case 'connect':return dialog('Connect to '+esc(networks[i]),field('wifi','Password','type="password" maxlength="64"'),'Connect',()=>scanNetwork({ssid:networks[i],password:$('#wifi').value}));
    case 'scan':return scanUSB();
    case 'eject':await api('eject');files=[];render();break;
    case 'install':return confirmLive('Install trusted package?',files[i]+' · Replaces an existing version with the same ID.','Install',async()=>{
      await progress('Installing package…',()=>api('install',{file:files[i]}));await navigate(files[i].toLowerCase().endsWith('.dapp')?'apps':'plugins');
    });
    case 'pair-device':
      if(device.status==='Unpaired')return pair({});
      return confirmLive('Unpair manager?',device.name,'Unpair',async()=>{await api('unpair');await refresh();render();});
    case 'manual':return dialog('Pair by IP',field('ip','IPv4 address'),'Pair',()=>pair({ip:$('#ip').value.trim()}));
    case 'pair':return pair({host:state.devices[i].host});
    case 'discover':filter='All';await api('discover');await refresh();render();notice('Listening for displays · Select Pair in device Security');break;
    case 'filter':filter=b;selection.clear();render();break;
    case 'select':
      if(!isOnline(state.devices[i]))return notice('Select a paired online display.');
      if(selection.has(i))selection.delete(i);else selection.add(i);
      render();break;
    case 'clear':selection.clear();render();break;
    case 'manage':return manage(i,c);
    case 'import':return importDialog();
    case 'targets':return deploy([],state.library[i]);
    case 'deploy':return deploy(b===undefined?[...selection]:[i]);
    case 'restart-device':case 'batch-restart':{
      const ids=b===undefined?[...selection]:[i];
      return confirmLive('Restart displays?',ids.map(n=>state.devices[n].name).join(', '),'Restart',()=>sendTo(ids,{action:'reboot'}));
    }
  }
}
document.addEventListener('click',e=>{
  const key=e.target.closest('[data-key]');
  if(key)return typeKey(key.dataset.key);
  const btn=e.target.closest('[data-do]');
  if(btn)task(()=>handle(btn.dataset.do));
});
document.addEventListener('submit',e=>{
  e.preventDefault();
  task(async()=>{
    if(e.target.id==='setup')return enroll(true);
    if(e.target.id==='login')return unlock();
    if(e.target.id==='popup'&&submitAction)return submitAction();
    if(e.target.id==='terminal'){
      const line=$('#command').value;
      if(line==='exit')return lockDevice('dashboard');
      const result=await api('command',{line});
      consoleText=(consoleText+'\n$ '+line+'\n'+result).slice(-65536);
      render();$('.output').scrollTop=$('.output').scrollHeight;
    }
  });
});
modal.addEventListener('cancel',e=>{e.preventDefault();closeDialog();});
document.addEventListener('input',e=>{
  if(!e.target.dataset.range)return;
  e.target.style.setProperty('--value',e.target.value+'%');
  e.target.parentElement.querySelector('output').textContent=e.target.value+'%';
});
document.addEventListener('change',e=>{
  const key=e.target.dataset.range;
  if(key)task(async()=>{device[key]=await api('level',{key,value:e.target.value});render();});
});
for(const type of ['pointerdown','keydown'])document.addEventListener(type,()=>lastInput=Date.now());
async function init(){
  page='boot';render();
  if(desktop){
    state.collapsed=localStorage.getItem('collapsed')==='true';
    await refresh();showManager();
  }else{
    updatePublic(await api('lock'));
    setTimeout(()=>go(info.method?'app':'setup'),1400);
  }
}
init().catch(e=>notice(e.message));
let polling=false;
setInterval(async()=>{
  const t=clock();
  for(const [attr,val] of [['clock',t],['time',t.split(' ')[0]],['ampm',t.split(' ')[1]],['date',dateText()]]){
    const el=$('[data-'+attr+']');if(el)el.textContent=val;
  }
  if(busy||polling||page==='boot')return;
  polling=true;
  try {
    if(desktop){
      await refresh(true);
    } else if(page==='app'){
      const next=await api('public');
      if(page==='app'&&next.revision!==info.revision){updatePublic(next);render();}
    } else if(!['setup','locked'].includes(page)&&Date.now()-lastInput>300000)await lockDevice('dashboard');
    else if(page==='dashboard'&&!modal.open&&!document.querySelector('input:active')){
      const next=await api('public');
      if(page!=='dashboard')return;
      if(next.revision!==info.revision){
        info=next;await refresh();
        if(page==='dashboard')render();
        return;
      }
      const health=await api('health');
      state.health=health;
      document.querySelectorAll('.dial').forEach((el,i)=>{el.style.setProperty('--gauge',health[i]+'%');el.querySelector('b').textContent=health[i]+'%';});
    }
  }catch(e){notice(e.message);}finally{polling=false;}
},desktop?1000:1400);
