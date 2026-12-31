let managerTab='manager', filter='All';
const selection=new Set();
function manager() {
  if (managerTab==='history') return `<section class="panel">${titlebar('Activity history')}${activity()}</section>`;
  if (managerTab==='catalog') return `<section class="panel">${titlebar('Applications and plugins',button('import','Import package','plus','primary'))}
    ${state.library.map((p,i)=>row(p.glyph,p.name,(p.type==='app'?'Application':'Plugin')+' · '+state.devices.filter(d=>[...d.apps,...d.plugins].includes(i)).length+' displays',(live?p.local:i)?button('targets:'+i,'Deploy','upload-simple'):pill(p.builtIn?'Built-in':'On device'))).join('')}</section>`;
  const shown=state.devices.filter(d=>filter==='All'||statusOf(d)===filter);
  return `<div class="manager-bar"><div class="line wrap">${['All','Online','Offline','Unpaired'].map(f=>button('filter:'+f,f+' <b>'+state.devices.filter(d=>f==='All'||statusOf(d)===f).length+'</b>','',filter===f?'selected':'ghost')).join('')}</div>
    ${live?button('manual','Add by IP','plus'):''}${button('discover','Discover displays','broadcast','primary')}</div>
    <div class="fleet">${shown.map(d=>{
      const i=state.devices.indexOf(d),status=statusOf(d);
      return `<article class="panel unit ${selection.has(i)?'picked':''}"><div class="between">
        ${ib('select:'+i,selection.has(i)?'check-square':'square','Select '+d.name,selection.has(i)?'ghost accent':'ghost')}
        ${pill(status,status==='Online'?'green':status==='Unpaired'?'gold':'')}</div>
        <div class="monitor ${status==='Online'?'awake':''}">${icon(status==='Online'?state.library[d.active]?.glyph||'stop':status==='Unpaired'?'lock':'wifi-slash',37)}</div>
        <h2>${esc(d.name)}</h2><small>${esc(d.ip)}</small>
        <p>${status==='Online'?esc(appName(d)):status==='Unpaired'?'Pairing required':(live?'Unavailable':'Last seen yesterday')}</p>
        ${button((status==='Unpaired'?'pair:':'manage:')+i,status==='Unpaired'?'Pair display':'Manage',status==='Unpaired'?'lock':'gear','full')}</article>`;
    }).join('')||empty('desktop','No matching displays','Open Security on your display and choose Pair.')}</div>
    ${!selection.size && filter==='All'?`<section class="panel fleet-events">${titlebar('Recent activity',button('nav:history','View all','','link'))}${activity(2)}</section>`:''}
    ${selection.size?`<div class="batch panel"><strong>${selection.size} selected</strong>${button('clear','Clear','','ghost')}${button('batch-restart','Restart devices','arrow-clockwise')}${button('deploy','Deploy','upload-simple','primary')}</div>`:''}`;
}
function showManager(tab='manager') {
  managerTab=tab;
  go('manager');
}
function manage(i,tab='app') {
  const d=state.devices[i];
  dialog(esc(d.name),`<div class="line">${pill(statusOf(d),isOnline(d)?'green':'')}${esc(d.ip)}</div>
    ${isOnline(d)?`<div class="segments">${['app','plugin'].map(k=>button('manage:'+i+':'+k,k==='app'?'Applications':'Plugins','',tab===k?'selected':'')).join('')}</div>
    ${listPackages(d,tab)||'<p>No plugins installed.</p>'}
    <div class="actions">${button('restart-device:'+i,'Restart device','power')}${button('deploy:'+i,'Deploy','upload-simple','primary')}</div>`:
    '<p>This device is offline. Reconnect it to manage applications or restart it.</p>'}`,'',null,'detail');
  modal.dataset.device=i;
  modal.dataset.tab=tab;
}
