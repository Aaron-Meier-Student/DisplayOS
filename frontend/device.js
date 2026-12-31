const sections = [
  ['dashboard','Dashboard','squares-four'],['apps','Applications','stack'],['plugins','Plugins','puzzle-piece'],['usb','USB drives','usb'],
  ['network','Network','wifi-high'],['settings','Settings','gear'],['access','Accessibility','hand-tap'],['security','Security','shield-check'],['terminal','Terminal','terminal-window']
];
const pages=Object.fromEntries(sections.map(([id,name])=>[id,name]));
function shell(body) {
  const manager=page==='manager';
  const entries = manager ? [['manager','Displays','desktop'],['catalog','Packages','package'],['history','Activity','clock-counter-clockwise']] : sections;
  const selected=manager?managerTab:page;
  return `<div class="shell ${state.collapsed?'collapsed':''}">
    <div class="scrim" data-do="sidebar"></div>
    <aside>
      <div class="brandline">${brand}${ib('sidebar','sidebar','Toggle navigation','ghost')}</div>
      <nav>${entries.map(([id,name,glyph],i)=>`${i===4?'<hr>':''}${button('nav:'+id,'<span>'+name+'</span>',glyph,'navitem '+(selected===id?'active':''),name)}`).join('')}</nav>
      <div class="navbottom">
        ${manager?'':button('power','<span>Power options</span>','power','navitem mobile-power','Power options')}
        ${live?'':button(manager?'device':'manager','<span>'+(manager?'Device preview':'Windows Manager')+'</span>',manager?'monitor':'desktop','navitem',manager?'Device preview':'Windows Manager')}
        ${live?'':button('preview','<span>Preview controls</span>','sliders-horizontal','navitem','Preview controls')}
        <hr>${button('about',portrait+'<span>MechanicManAaron<small>About DisplayOS</small></span>','','profile','About DisplayOS')}
      </div>
    </aside>
    <main class="workspace">
      <div class="mainhead">
        ${ib('sidebar','list','Open navigation','mobile')}
        <div class="grow"><h1>${manager?({manager:'Display manager',catalog:'Package library',history:'Activity'})[managerTab]:pages[page]}</h1>
        <div class="subtitle">${manager?(live?'Windows Manager · Local network':'Windows Manager · Network preview'):`${pill(state.wifi?'Online':'Offline',state.wifi?'green':'')}${esc(device.name)} <span>${device.ip?'· '+esc(device.ip):''}</span>`}</div></div>
        <div class="status">${icon(state.wifi?'wifi-high':'wifi-slash')} <span data-clock>${clock()}</span></div>
        ${ib('history','bell','Recent activity')}${manager&&live?'':ib('lock','lock','Lock device')}${manager?'':ib('power','power','Power options','softred')}
      </div>
      ${body}
    </main>
  </div>`;
}
function range(id,label,glyph,value) {
  if(value===null)return row(glyph,label,'Unavailable on this device');
  return `<label class="range"><span>${icon(glyph,20)}${label}<output>${value}%</output></span><input type="range" min="0" max="100" value="${value}" aria-label="${label}" data-range="${id}" style="--value:${value}%"></label>`;
}
function dashboard() {
  const running=device.active!==null;
  const health=[['CPU','cpu',18,'18%','#fd5260'],['Memory','memory',39,'39%','#bdacfc'],['Storage','hard-drive',24,'24%','#69cdb7']];
  if(live)state.health.forEach((v,i)=>{health[i][2]=v;health[i][3]=v+'%';});
  return `<div class="dash">
    <section class="panel hero">
      <div class="between"><h2>Active application</h2>${running?pill('Running','green'):pill('Stopped')}</div>
      <div class="hero-name">${tile(running?state.library[device.active].glyph:'stop','red')}<div><h3>${esc(appName(device))}</h3><small>${running?(state.library[device.active].builtIn?'Built-in application':'Installed application'):'No application running'}</small></div></div>
      <div class="line">${running?button('app','Open app','arrow-up-right','primary')+button('restart','Restart','arrow-clockwise'):button('nav:apps','Select app','stack','primary')}</div>
    </section>
    <section class="panel controls">${titlebar('Quick controls',ib('nav:settings','gear','Device settings','ghost'))}
      ${range('brightness','Brightness','sun',device.brightness)}
      ${range('volume','Volume',device.volume?'speaker-high':'speaker-x',device.volume)}
    </section>
    <section class="panel health">${titlebar('System health',button('health','Details','caret-right','link reverse'))}
      <div class="gauges">${health.map(([name,glyph,val,amount,color])=>`<div><div class="dial" style="--gauge:${val}%;--ring:${color}"><b>${amount}</b></div><span>${icon(glyph,18)}${name}</span></div>`).join('')}</div>
    </section>
    <section class="panel recent">${titlebar('Recent activity',button('history','View all','','link'))}${activity(3)}</section>
  </div>
  <h2 class="short-title">Quick access</h2>
  <div class="shortcuts">${[['apps','Applications','stack'],['plugins','Plugins','puzzle-piece'],['usb','USB drives','usb'],['network','Network','wifi-high']].map(([id,name,glyph])=>button('nav:'+id,`${icon(glyph,25)}<span>${name}</span>${icon('caret-right',16)}`,'','shortcut')).join('')}</div>`;
}
function listPackages(d,kind) {
  const ids=kind==='app'?d.apps:d.plugins;
  return ids.map(i=>{
    const pkg=state.library[i];
    const details=kind==='app'?[d.active===i?'Running':'Installed',d.startup===i?'Startup app':'',pkg.builtIn?'Built-in':''].filter(Boolean).join(' · '):d.disabled.includes(i)?'Disabled':d.failed?.includes(i)?'Stopped':'Enabled';
    let actions=kind==='app'?button('start:'+i,d.active===i?'Restart':'Start',d.active===i?'arrow-clockwise':'play'):button('enable:'+i,d.disabled.includes(i)?'Enable':'Disable');
    if(kind==='plugin' && !d.disabled.includes(i)) actions+=ib('restart-plugin:'+i,'arrow-clockwise','Restart '+pkg.name);
    if(kind==='app'&&d.startup!==i) actions+=ib('default:'+i,'power','Set as startup app');
    if(!pkg.builtIn) actions+=ib('remove:'+i,'trash','Uninstall '+pkg.name,'ghost');
    return row(pkg.glyph,pkg.name,details,`<div class="line">${actions}</div>`,i===d.active?'red':'');
  }).join('');
}
function empty(glyph,text,detail,action='') {
  return `<div class="empty">${tile(glyph,'red')}<h2>${text}</h2><p>${detail}</p>${action}</div>`;
}
function packages() {
  const usb=page==='usb', app=page==='apps';
  if (usb && live) return usbPage();
  if (usb) return `<section class="panel">${state.usb?titlebar('DISPLAY_USB',button('usb-toggle','Eject','usb'))+state.library.slice(1,5).map((pkg,n)=>{
    const installed=[...device.plugins,...device.apps].includes(n+1);
    return row(pkg.glyph,pkg.name,pkg.type==='app'?'Application · .dapp':'Plugin · .dplugin',installed?pill('Installed','green'):button('install:'+(n+1),'Install','download-simple'));
  }).join(''):empty('usb','No USB drive connected','Insert a simulated drive to review offline installation.',button('usb-toggle','Insert test drive','plus','primary'))}</section>`;
  const items=listPackages(device,app?'app':'plugin');
  return `<section class="panel">${titlebar(app?'Installed applications':'Installed plugins',button('nav:usb','Install from USB','usb'))}
    ${items||empty('puzzle-piece','No plugins installed','Use a USB drive or deploy a plugin from Windows Manager.')}</section>`;
}
function hasShortcut(){
  const t=state.trigger;
  return !!(t?.first && (['tap','hold'].includes(t.mode) || (t.mode==='sequence' && t.second)));
}
function menuVisible(){return !hasShortcut() || state.menuIcon!==false;}
function menuControl(){
  const detail=hasShortcut()?'Open the dashboard with the lock button or '+triggerText()+'.':'Configure a keyboard shortcut before hiding the lock button.';
  return row('lock','Dashboard icon in apps',detail,hasShortcut()?toggle('menuIcon',menuVisible(),'Dashboard icon in apps'):pill('Required'));
}
function settings() {
  if(page==='network' && live)return networkPage();
  if(page==='network') return `<section class="panel">${titlebar('Wi-Fi',toggle('wifi',state.wifi,'Wi-Fi'))}
    ${state.wifi?[state.network,...['Home Wi-Fi','Studio','Guest network'].filter(n=>n!==state.network)].map((n,i)=>row('wifi-high',n,i?'Password protected':device.ip,i?button('connect:'+n,'Connect'):pill('Connected','green'))).join(''):empty('wifi-slash','Wi-Fi is off','Turn on Wi-Fi to see available networks.')}</section>`;
  if(page==='access') return `<section class="panel">${titlebar('Appearance and input')}
    ${[['large','Large text','Increase text and control sizes.','arrows-out'],['contrast','High contrast','Strengthen borders and text contrast.','circle-half'],['reduced','Reduce motion','Remove nonessential transitions.','waves']].map(([id,label,detail,g])=>row(g,label,detail,toggle(id,state[id],label))).join('')}
    ${row('keyboard','Touch keyboard','Opens when you select a text or number field.',button('keys-demo','Test input'))}</section>`;
  if(page==='security') return `<section class="panel">${titlebar('Administrator access')}
    ${row('lock','Menu authentication','A PIN or password is required each time the menu opens.',pill('Required','green'))}
    ${row('terminal','Terminal authentication','Require a separate unlock for every terminal session.',pill('Required','green'))}
    ${live?row('lock','PIN or password','Change your local credential',button('credential','Change')):''}
    ${row('keyboard','Menu shortcut',triggerText(),button('trigger','Configure','gear'))}
    ${menuControl()}
    ${row('desktop','Windows Manager',device.status==='Unpaired'?'No manager paired':(live?'Paired':'Paired in this preview'),button('pair-device',device.status==='Unpaired'?'Pair':'Unpair'))}
    </section>`;
  return `<section class="panel">${titlebar('Device settings')}
    ${menuControl()}
    ${row('monitor','Device name',device.name,button('rename','Edit','pencil-simple'))}
    ${row('stack','Startup application',state.library[device.startup].name,button('nav:apps','Change'))}
    ${row('wifi-high','Network',state.wifi?state.network:'Offline',ib('nav:network','caret-right','Network settings'))}
    ${row('shield-check','Administrator access',triggerText(),ib('nav:security','caret-right','Security settings'))}
    ${row('hand-tap','Accessibility','Text size, contrast and motion',ib('nav:access','caret-right','Accessibility settings'))}
    ${row('info','About DisplayOS','Debian 13 · amd64',ib('about','caret-right','About DisplayOS'))}</section>`;
}
function triggerText() {
  const t=state.trigger;
  return {tap:t.first,hold:'Hold '+t.first+' for '+t.seconds+' seconds',sequence:t.first+' → beep → '+t.second,disabled:'Local shortcuts disabled'}[t.mode];
}
function editTrigger() {
  const t=state.trigger;
  dialog('Menu shortcut',`${choices('mode','Method',[['tap','Press a key combination'],['hold','Press and hold'],['sequence','Two steps with a beep'],['disabled','Disable keyboard shortcut']],t.mode)}
    <div id="firstPart"><small>First combination</small>${button('record:first','', 'keyboard','full')}</div>
    <div id="secondPart"><small>Second combination · within 5 seconds</small>${button('record:second','','keyboard','full')}</div>
    <div id="duration">${field('seconds','Hold duration in seconds (1–10)','data-numeric maxlength="2" value="'+t.seconds+'"')}</div>
    <p>Tap a combination to record it, then use a physical keyboard. Test it inside the app. Browser shortcuts may be reserved.</p>`,'Save shortcut',()=>{
      const mode=$('#mode').value, seconds=Number($('#seconds').value);
      if(mode==='hold'&&(!Number.isInteger(seconds)||seconds<1||seconds>10)) return fail('Choose 1 through 10 seconds.');
      state.trigger={mode,first:$('#first').dataset.chord,second:$('#second').dataset.chord,seconds:mode==='hold'?seconds:t.seconds};
      if(!hasShortcut())state.menuIcon=true;
      save();go('security');
    });
  for(const id of ['first','second']) {
    const btn=modal.querySelector('[data-do="record:'+id+'"]');
    btn.id=id;btn.textContent=btn.dataset.chord=t[id];
  }
  $('#mode').onchange=()=>{
    $('#firstPart').hidden=$('#mode').value==='disabled';
    $('#secondPart').hidden=$('#mode').value!=='sequence';
    $('#duration').hidden=$('#mode').value!=='hold';
  };
  $('#mode').onchange();
}
