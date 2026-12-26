const storageKey = 'displayos.review.v1';
const library = [
  {name:'Display test', type:'app', glyph:'hand-tap', builtIn:true},
  {name:'Family calendar', type:'app', glyph:'calendar-blank'},
  {name:'Photo frame', type:'app', glyph:'camera'},
  {name:'Speech service', type:'plugin', glyph:'speaker-high'},
  {name:'Weather service', type:'plugin', glyph:'sun'}
];
function makeDevice(name, ip, status='Online', active=0) {
  return {name, ip, status, active, startup:active, apps:active ? [0,active] : [0], plugins:[], disabled:[], brightness:76, volume:54};
}
function initial() {
  return {
    devices:[
      makeDevice('Living Room', '192.168.1.24'),
      makeDevice('Kitchen', '192.168.1.32','Online',1),
      makeDevice('Office', '192.168.1.41','Offline'),
      makeDevice('Hallway', '192.168.1.52','Unpaired',2)
    ],
    library:structuredClone(library), usb:false, network:'Home Wi-Fi', wifi:true,
    reduced:false, large:false, contrast:false, collapsed:false,
    trigger:{mode:'tap',first:'Ctrl + Shift + M',second:'Ctrl + Shift + A',seconds:2},
    events:[['play','Display test started','Session started'],['wifi-high','Connected to Home Wi-Fi','Network'],['power','System started','DisplayOS']]
  };
}
function restore() {
  try { return JSON.parse(localStorage.getItem(storageKey)) || initial(); }
  catch { return initial(); }
}
function save() {
  try { localStorage.setItem(storageKey, JSON.stringify(state)); }
  catch { notice('This browser only retains changes until refresh.'); }
}
function demoHint(method){return `<small class="hint">Preview ${method==='pin'?'PIN <b>1234</b>':'password <b>displayos</b>'}</small>`;}
function unlock() {
  if (method==='pin'?pin!=='1234':$('#password').value!=='displayos') {
    if(method==='pin'){pin='';digit('');}
    else $('#password').select();
    fail('Incorrect '+(method==='pin'?'PIN':'password')+'. Please try again.');
    return;
  }
  pin='';
  go(accessTarget);
}
function packageAction(action,id) {
  const remote=page==='manager';
  const index=remote?Number(modal.dataset.device):0;
  const d=state.devices[index],pkg=state.library[id];
  const plugin=pkg.type==='plugin',kind=plugin?'plugin':'app';
  if (remote&&!isOnline(d)) return notice('Reconnect the display first.');
  function finish(text) {
    logEvent(pkg.glyph,text+' · '+d.name);
    closeDialog();
    render();
    if(remote) manage(index,kind);
    notice(text);
  }
  if(action==='start') {
    const restart=d.active===id;
    d.active=id;
    finish(pkg.name+(restart?' restarted':' started'));
  } else if(action==='default') {
    d.startup=id;finish('Startup set to '+pkg.name);
  } else if (action==='enable') {
    const disabled=d.disabled.includes(id);
    if(disabled) d.disabled=d.disabled.filter(n=>n!==id);
    else d.disabled.push(id);
    finish(pkg.name+(disabled?' enabled':' disabled'));
  } else if(action==='restart-plugin') {
    finish(pkg.name+' restarted');
  } else if (action==='remove' && id!==0) {
    confirmAction('Uninstall '+kind+'?',pkg.name+' will be removed from '+d.name+'.','Uninstall',()=>{
      d.apps=d.apps.filter(n=>n!==id);
      d.plugins=d.plugins.filter(n=>n!==id);
      d.disabled=d.disabled.filter(n=>n!==id);
      if(d.startup===id)d.startup=0;
      if(d.active===id)d.active=d.startup;
      finish(pkg.name+' uninstalled');
    });
  }
}
function applyPackage(id,targets) {
  const p=state.library[id];
  for(const d of targets) {
    const list=p.type==='app'?d.apps:d.plugins;
    if(!list.includes(id)) list.push(id);
  }
  logEvent('package',p.name+' installed on '+targets.map(d=>d.name).join(', '));
  closeDialog();selection.clear();render();
  notice(p.name+' installed');
}
function deploy(ids,chosen=1) {
  const targets=ids.map(i=>state.devices[i]);
  if(!targets.length||!targets.every(isOnline)) return notice('Select online, paired displays only.');
  dialog('Deploy package',`<p>${esc(targets.map(d=>d.name).join(', '))}</p>
    ${choices('pkg','Package',state.library.map((p,i)=>[i,p.name+' · '+p.type]).slice(1),chosen)}
    ${button('import','Import a local package','folder-open','full')}
    <small>Preview only. No files will be sent.</small>`,'Deploy',()=>applyPackage(Number($('#pkg').value),targets));
}
function restartDevices(ids) {
  const targets=ids.map(i=>state.devices[i]);
  if(!targets.every(isOnline)) return notice('Select online, paired displays only.');
  confirmAction('Restart displays?',targets.map(d=>d.name).join(', ')+'. Each display will reopen its startup application.','Restart',()=>{
    targets.forEach(d=>d.active=d.startup);
    logEvent('power','Restarted '+targets.map(d=>d.name).join(', '));
    selection.clear();render();notice('Simulated restart complete');
  });
}
function pair(i) {
  const d=state.devices[i];
  dialog('Pair '+esc(d.name),`<p>Compare this preview code on both screens before approving the connection.</p>
    <h2 class="code">72BA · E191 · 0C38 · 6CAD</h2>
    <label class="line"><input type="checkbox" id="verified"> Codes match on both screens</label>`,'Approve pairing',()=>{
    if(!$('#verified').checked) return fail('Verify the code to continue.');
    d.status='Online';
    logEvent('lock',d.name+' paired');
    filter='All';closeDialog();render();notice('Display paired');
  });
}
function managerAction(action,arg,tab) {
  const i=Number(arg);
  switch(action) {
    case 'filter': filter=arg;selection.clear();render();break;
    case 'select': selection.has(i)?selection.delete(i):selection.add(i);render();break;
    case 'clear': selection.clear();render();break;
    case 'manage':manage(i,tab);break;
    case 'pair':pair(i);break;
    case 'deploy':deploy(arg!==undefined?[i]:[...selection]);break;
    case 'batch-restart':restartDevices([...selection]);break;
    case 'restart-device':restartDevices([i]);break;
    case 'targets':
      dialog('Deploy '+esc(state.library[i].name),state.devices.map((d,n)=>`<label class="row"><input name="target" value="${n}" type="checkbox" ${isOnline(d)?'':'disabled'}>${esc(d.name)} · ${statusOf(d)}</label>`).join(''),'Deploy',()=>{
        const targets=[...modal.querySelectorAll('[name=target]:checked')].map(el=>state.devices[el.value]);
        if(!targets.length)return fail('Select an online display.');
        applyPackage(i,targets);
      });break;
    case 'import':
      dialog('Import package','<p>Choose a .dapp or .dplugin file. The preview uses only its name and extension.</p><input type="file" id="file" accept=".dapp,.dplugin">','Add to library',()=>{
        const name=$('#file').files[0]?.name||'';
        if(!/^.+\.d(app|plugin)$/i.test(name)) return fail('Select a .dapp or .dplugin file.');
        const plugin=/\.dplugin$/i.test(name);
        state.library.push({name:name.replace(/\.d(app|plugin)$/i,''),type:plugin?'plugin':'app',glyph:plugin?'puzzle-piece':'stack'});
        logEvent('package','Imported '+name);showManager('catalog');
      });break;
    case 'discover':
      dialog('Discover displays',`<p>Simulate a local network announcement or add a display by IP.</p>
        ${field('ip','Preview IP address','value="192.168.1.'+(54+state.devices.length)+'" maxlength="15"')}
        ${field('device-name','Display name','maxlength="35" value="Display '+(state.devices.length+1)+'"')}`,'Discover',()=>{
          const ip=$('#ip').value.trim(),name=$('#device-name').value.trim();
          if(!name||ip.split('.').length!==4||!ip.split('.').every(n=>/^\d{1,3}$/.test(n)&&Number(n)<256)) return fail('Enter a name and IPv4 address.');
          const existing=state.devices.find(d=>d.ip===ip);
          if(existing) existing.status=existing.status==='Offline'?'Online':existing.status;
          else state.devices.push(makeDevice(name,ip,'Unpaired'));
          filter='All';save();showManager();notice('Display discovered');
        });break;
  }
}
