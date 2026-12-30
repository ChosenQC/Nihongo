'use strict';
// One encrypted document per installation. Independent devices never replace
// each other's document. Only a local edit, not a remote read, queues a write.
const NihongoSync=(()=>{
  const origin='https://floral-flower-7c16.chen-qiu.workers.dev';
  const site='https://chosenqc.github.io/Nihongo/';
  const validLink=x=>typeof x==='string' && /^[a-f0-9]{64}$/.test(x);
  const validId=x=>typeof x==='string' && /^nihongo-v1-[0-9a-f]{24}$/.test(x);
  const hex=bytes=>Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  const random=n=>hex(crypto.getRandomValues(new Uint8Array(n)));
  const linkFor=token=>site+'#sync='+token;
  const readToken=value=>{
    const text=value.trim();
    if(validLink(text))return text;
    try{
      const u=new URL(text);
      if(u.origin+u.pathname!==site)return '';
      const token=new URLSearchParams(u.hash.slice(1)).get('sync');
      return validLink(token)?token:'';
    }catch{return '';}
  };
  const idFor=async token=>{
    if(!validLink(token))throw Error('invalid');
    const bytes=new TextEncoder().encode('nihongo:progress:v1:'+token);
    return hex(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)));
  };
  const dayNum=day=>Math.floor(Date.parse(day+'T00:00:00Z')/86400000);
  const dayText=n=>new Date(n*86400000).toISOString().slice(0,10);
  const base=n=>n.toString(36);
  const parse=s=>{
    const n=parseInt(s,36);
    if(!Number.isSafeInteger(n)||base(n)!==s||n<0)throw Error('format');
    return n;
  };
  const stamp=n=>{if(!Number.isSafeInteger(n)||n<0||n>=8640000000000000)throw Error('format');return n;};
  const clock=()=>({stars:{},memory:{},cursor:0});
  const clone=x=>JSON.parse(JSON.stringify(x));
  const active=p=>!!(p.selected||p.last||['done','history','stars','scores','memory'].some(k=>Object.keys(p[k]).length));
  function initial(p,at=1){
    const m=clock();
    for(const k of ['stars','memory'])for(const id of Object.keys(p[k]))m[k][id]=at;
    if(p.last||p.selected)m.cursor=at;
    return m;
  }
  // Compact base-36 rows fit the Worker's 30 KB limit even with every word
  // reviewed, every bookmark toggled, and all 182 days completed.
  function pack(p,m){
    const rows=(list,fn)=>Object.keys(list).map(k=>base(+k)+'.'+fn(k)).join(',');
    const history=Object.keys(p.history).map(dayNum).sort((a,b)=>a-b);
    const runs=[];
    for(const d of history){
      const last=runs.at(-1);
      if(last&&d===last[1]+1)last[1]=d;else runs.push([d,d]);
    }
    return JSON.stringify({
      v:1,cur:[p.selected,p.last,m.cursor],
      d:rows(p.done,k=>base(p.done[k])),q:rows(p.scores,k=>base(p.scores[k])),
      h:runs.map(([a,b])=>base(a)+(a===b?'':'.'+base(b))).join(','),
      s:rows(m.stars,k=>base(m.stars[k]*2+(p.stars[k]?1:0))),
      w:rows(p.memory,k=>{
        const w=p.memory[k];
        return base(m.memory[k])+'.'+base(dayNum(w.due)*16+w.level*2+Number(w.error));
      })
    });
  }
  function unpack(content){
    const a=JSON.parse(content),p=empty(),m=clock();
    if(a.v!==1||!Array.isArray(a.cur)||a.cur.length!==3||
      typeof a.cur[1]!=='string'||!/^(\d{4}-\d{2}-\d{2})?$/.test(a.cur[1]))throw Error('format');
    [p.selected,p.last]=a.cur;m.cursor=stamp(a.cur[2]);
    function rows(str,count,fn){
      if(str==='')return;
      for(const row of str.split(',')){
        const parts=row.split('.').map(parse);
        if(parts.length!==count)throw Error('format');
        fn(...parts);
      }
    }
    rows(a.d,2,(k,v)=>p.done[k]=v);
    rows(a.q,2,(k,v)=>p.scores[k]=v);
    rows(a.s,2,(k,v)=>{
      if(!words[k])throw Error('format');
      m.stars[k]=stamp(Math.floor(v/2));
      if(v%2)p.stars[k]=true;
    });
    rows(a.w,3,(k,t,v)=>{
      m.memory[k]=stamp(t);
      p.memory[k]={level:Math.floor(v%16/2),error:!!(v%2),due:dayText(Math.floor(v/16))};
    });
    let total=0;
    if(a.h)for(const run of a.h.split(',')){
      const [a,b=a]=run.split('.').map(parse);
      if(b<a||(total+=b-a+1)>20000)throw Error('format');
      for(let n=a;n<=b;n++)p.history[dayText(n)]=true;
    }
    validate(JSON.stringify(p));
    return {p,m};
  }
  const memoryRank=v=>v?Number(v.error)+'/'+v.due+'/'+v.level:'';
  // Completion and attendance are additive. An explicit removal has a
  // timestamp too, so an old offline copy cannot resurrect a bookmark.
  function merge(p,m,b){
    const r=b.p,n=b.m;
    for(const id in r.done)p.done[id]=(p.done[id]||0)|r.done[id];
    for(const id in r.scores)p.scores[id]=Math.max(p.scores[id]??0,r.scores[id]);
    Object.assign(p.history,r.history);
    for(const id of Object.keys(n.stars)){
      const t=n.stars[id],old=m.stars[id]||0;
      if(t>old||t===old&&!r.stars[id]){
        m.stars[id]=t;
        if(r.stars[id])p.stars[id]=true;else delete p.stars[id];
      }
    }
    for(const id of Object.keys(n.memory)){
      const t=n.memory[id],old=m.memory[id]||0;
      if(t>old||t===old&&memoryRank(r.memory[id])>memoryRank(p.memory[id])){
        m.memory[id]=t;p.memory[id]=r.memory[id];
      }
    }
    if(n.cursor>m.cursor||n.cursor===m.cursor&&
       (r.last>p.last||r.last===p.last&&r.selected>p.selected)){
      m.cursor=n.cursor;p.selected=r.selected;p.last=r.last;
    }
  }
  function record(before,p,m,now=Date.now()){
    let changed=false;
    for(const field of ['stars','memory']){
      const rank=field==='stars'?Boolean:memoryRank;
      for(const id of new Set([...Object.keys(before[field]),...Object.keys(p[field])])){
        if(rank(before[field][id])!==rank(p[field][id])){
          m[field][id]=Math.max(now,(m[field][id]||0)+1);
          changed=true;
        }
      }
    }
    if(before.selected!==p.selected||before.last!==p.last){
      m.cursor=Math.max(now,m.cursor+1);changed=true;
    }
    return changed||['done','history','scores'].some(k=>JSON.stringify(before[k])!==JSON.stringify(p[k]));
  }
  async function request(route,token,data={}){
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),16000);
    try{
      const res=await fetch(origin+'/api/insight/'+route,{
        method:'POST',signal:controller.signal,credentials:'omit',cache:'no-store',
        referrerPolicy:'no-referrer',redirect:'error',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({key:await idFor(token),...data})
      });
      if(!res.ok)throw Error(String(res.status));
      const body=await res.json();
      if(body.ok!==true)throw Error('response');
      return body;
    }finally{clearTimeout(timeout);}
  }
  async function read(token){
    const result=await request('get',token);
    if(!Array.isArray(result.notes))throw Error('response');
    const entries=[];
    for(const note of result.notes){
      if(!validId(note.id)||note.deletedAt)continue;
      if(typeof note.revision!=='string'||typeof note.content!=='string')throw Error('format');
      entries.push({id:note.id,revision:note.revision,...unpack(note.content)});
    }
    return entries;
  }
  async function write(token,id,content,revision){
    const note={id,folderId:null,title:'Nihongo',content};
    const result=await request('note',token,{note,revision});
    if(!result.revision||result.note?.content!==content)throw Error('response');
    return result.revision;
  }
  // Browser integration
  const connectionKey='nihongo.sync.v1';
  let previous,connection=null,mode='local',detail='',timer=0,busy=false,again=false,attempt=0;
  let incoming='',readOnly=false,confirming=false;
  const modes={local:'仅本机',pending:'等待同步',busy:'正在同步',offline:'离线学习',failed:'同步未完成',ok:'已同步',blocked:'另一个标签页已更改连接'};
  function decode(raw){
    if(!raw)return null;
    const c=JSON.parse(raw);
    if(!validLink(c.token)||!validId(c.id)||typeof c.data!=='string'||
       typeof c.dirty!=='boolean'||typeof c.created!=='boolean'||!Number.isFinite(c.synced))throw Error('format');
    return {...c,...unpack(c.data)};
  }
  function sameDevice(c){return (connection?.id||null)===(c?.id||null) && connection?.token===c?.token;}
  function statusText(){
    if(mode==='ok'&&connection?.synced)return '已同步 · '+new Date(connection.synced).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit',hour12:false});
    return modes[mode];
  }
  function status(next,msg=''){
    mode=next;detail=msg;
    const badge=$('#syncBadge');
    if(badge){
      badge.dataset.mode=next;
      badge.setAttribute('aria-label','跨设备同步，'+statusText());
      badge.title='跨设备同步 · '+statusText();
    }
    const statusLabel=$('#syncStatus');
    if(statusLabel)statusLabel.textContent=statusText();
    const sub=$('#syncDetail');
    if(sub)sub.textContent=detail||(!connection?'':mode==='busy'?'正在核对云端记录，本机进度已保留。':connection.dirty?'进度已保存在本机，联网后会自动重试。':'课程、收藏、错词、复习计划和打卡记录会自动合并。');
    const copy=$('#syncCopy');
    if(copy)copy.disabled=!connection?.created||readOnly;
    const retry=$('#syncNow');
    if(retry)retry.disabled=busy||readOnly;
  }
  function badge(){
    return `<button id="syncBadge" data-act="cloud-panel" data-mode="${mode}" class="gear syncBadge" aria-label="跨设备同步，${statusText()}" title="跨设备同步 · ${statusText()}">${icon('cloud',22)}<i></i></button>`;
  }
  function blocked(){
    readOnly=true;clearTimeout(timer);
    status('blocked','为保护当前练习，已暂停写入。请导出备份后刷新页面。');
    notice('连接已变更，请先导出备份再刷新。');
  }
  function persistConnection(c){
    // Store the pending flag, item clocks and progress atomically. The plain
    // backup remains readable by previous versions and contains no link.
    const data=pack(state,c.m);
    const {token,id,dirty,created,synced,waiting}=c;
    localStorage.setItem(connectionKey,JSON.stringify({token,id,dirty,created,synced,waiting,data}));
  }
  function refresh(){
    if(!previous)return;
    chromeBar();
    if(view==='home'){
      const wasOpen=$('.quote details')?.open;
      $('main').innerHTML=home();
      if(wasOpen&&$('.quote details'))$('.quote details').open=true;
    }else if(view==='vocab'){
      $('#results').innerHTML=vocabList();
    }else if(view==='plan'){
      const open=[...document.querySelectorAll('.plan details')].map(x=>x.open);
      $('main').innerHTML=plan();
      document.querySelectorAll('.plan details').forEach((x,i)=>x.open=open[i]);
    }
    document.querySelectorAll('[data-act="star"]').forEach(el=>el.outerHTML=star(words[+el.dataset.id]));
  }
  function schedule(ms){
    clearTimeout(timer);
    if(connection&&!readOnly)timer=setTimeout(sync,ms);
  }
  function incorporate(c){
    if(!c)return;
    merge(state,connection.m,c);
    connection.created||=c.created;
    connection.waiting=c.waiting||null;
    connection.synced=Math.max(connection.synced,c.synced);
    connection.dirty||=c.dirty;
  }
  // A sleeping local tab may not have received its storage event yet.
  // Apply only its changes since the last read on top of the saved copy.
  function reconcileLocal(){
    const raw=localStorage.getItem(key);
    if(!raw||raw===JSON.stringify(previous))return;
    const saved=validate(raw);
    const edits=clock();
    record(previous,state,edits,2);
    merge(saved,initial(saved),{p:state,m:edits});
    if(previous.rate!==state.rate)saved.rate=state.rate;
    state=saved;
  }
  function storeEdit(replace=false){
    if(!previous)return true;
    if(readOnly)return false;
    const disk=decode(localStorage.getItem(connectionKey));
    if(!sameDevice(disk)){blocked();return false;}
    if(connection){
      const changed=record(previous,state,connection.m);
      incorporate(disk);
      connection.dirty||=changed;
      persistConnection(connection);
      if(connection.dirty){
        status(navigator.onLine===false?'offline':'pending');
        schedule(1800);
      }
    }else if(!replace)reconcileLocal();
    previous=clone(state);
    return true;
  }
  function persistMerged(){
    persistConnection(connection);
    localStorage.setItem(key,JSON.stringify(state));
    previous=clone(state);
  }
  function onStorage(e){
    if(e.key!==connectionKey&&e.key!==null&&(connection||e.key!==key))return;
    try{
      const disk=decode(localStorage.getItem(connectionKey));
      if(!sameDevice(disk)){
        if(view==='study'||modal.open){blocked();return;}
        location.reload();return;
      }
      if(readOnly)return;
      if(!disk){
        const raw=localStorage.getItem(key);
        if(raw&&raw!==JSON.stringify(previous)){
          state=validate(raw);
          previous=clone(state);
          if(view!=='study')preview=null;
          refresh();
        }
        return;
      }
      const before=JSON.stringify(state);
      incorporate(disk);
      connection.dirty=disk.dirty;
      previous=clone(state);
      if(!busy)status(connection.dirty?'pending':'ok');
      if(JSON.stringify(state)!==before){
        if(view!=='study'&&resumeIndex()!==resumeIndex(JSON.parse(before)))preview=null;
        refresh();
      }
      if(connection.dirty)schedule(2400);
    }catch{blocked();}
  }
  async function exchange(c){
    // Always read before a write, including a retry after a lost response.
    let remote=await read(c.token);
    if(c!==connection||readOnly)return;
    if(!remote.length&&c.created)throw Error('missing');
    const disk=decode(localStorage.getItem(connectionKey));
    if(!sameDevice(disk)){blocked();return;}
    const old=JSON.stringify(state);
    incorporate(disk);
    if(c.waiting){
      const seen=remote.find(doc=>doc.id===c.id);
      if(!seen||seen.revision===c.waiting.before)throw Error('waiting');
      c.waiting=null;
    }
    for(const doc of remote)merge(state,c.m,doc);
    const own=remote.find(doc=>doc.id===c.id);
    if(own)c.created=true;
    const sent=pack(state,c.m);
    if(old!==JSON.stringify(state)){
      if(view!=='study'&&resumeIndex()!==resumeIndex(JSON.parse(old)))preview=null;
      persistMerged();refresh();
    }
    if(c.dirty&&(!own||pack(own.p,own.m)!==sent)){
      const before=own?.revision??null;
      const saved=await write(c.token,c.id,sent,before);
      if(connection!==c||readOnly)return;
      const latest=decode(localStorage.getItem(connectionKey));
      if(!sameDevice(latest)){blocked();return;}
      incorporate(latest);
      c.waiting={before};
      persistMerged();
      // The backing issue list can lag a successful write by several seconds.
      // A link is only advertised after a reader can retrieve this revision.
      remote=await read(c.token);
      if(connection!==c||readOnly)return;
      const confirmed=remote.find(doc=>doc.id===c.id&&doc.revision===saved);
      if(!confirmed)throw Error('waiting');
      const diskAfter=decode(localStorage.getItem(connectionKey));
      if(!sameDevice(diskAfter)){blocked();return;}
      incorporate(diskAfter);
      c.waiting=null;
      c.created=true;
    }
    c.dirty=pack(state,c.m)!==sent;
    c.synced=Date.now();
    persistMerged();
  }
  async function sync(){
    if(!connection||readOnly||!persist)return;
    if(busy){again=true;return;}
    if(navigator.onLine===false){status('offline','已保存在本机，联网并打开页面后会自动同步。');return;}
    const c=connection;
    clearTimeout(timer); busy=true;again=false;status('busy');
    let next=90000;
    try{
      if(navigator.locks?.request){
        await navigator.locks.request('nihongo-'+c.id,async()=>{if(c===connection&&!readOnly)await exchange(c);});
      }else await exchange(c);
      if(c!==connection||readOnly)return;
      attempt=0;
      if(c.dirty)next=1200;
      status(c.dirty?'pending':'ok');
    }catch(error){
      if(c!==connection||readOnly)return;
      if(error.message==='waiting'){
        next=Math.min(30000,2500*2**Math.min(attempt++,4));
        status('pending','云端正在更新，确认保存后即可使用。');
        return;
      }
      next=error.message==='409'?4500:Math.min(120000,5000*2**Math.min(attempt++,5));
      const info=error.message==='missing'?'未找到云端记录，本机进度已保留。稍后会重试。':
        error.message==='format'?'无法读取云端数据，已保留本机进度。':
        error.message==='413'?'云端记录已满，请先导出本机备份。':
        '本机进度已保留。网络恢复后会自动重试，也可以点立即同步。';
      status(navigator.onLine===false?'offline':'failed',info);
    }finally{
      busy=false;
      if(connection===c&&!readOnly){
        status(mode,detail);
        if(again||c.dirty||!document.hidden)schedule(again?300:next);
      }else if(again&&connection)schedule(300);
    }
  }
  // Link and UI
  function panel(){
    const body=connection?
      `<div class="syncCard">
        <h3>${icon('cloud',21)}<span id="syncStatus" role="status"></span></h3><p id="syncDetail"></p>
        <div class="actions"><button id="syncCopy" class="primary" data-act="cloud-copy">复制同步链接</button>
        <button id="syncNow" class="secondary" data-act="cloud-now">立即同步</button></div>
        <div id="syncFeedback" role="status"></div>
      </div>
      <p>用另一台设备打开复制的链接即可接入。持有链接的人可以查看和修改学习记录，请私下保存。</p>
      <div class="cloudFooter">${btn('cloud-join','','使用其他链接','textbtn')}${btn('cloud-stop','','断开本机','textbtn')}</div>`:
      `<div class="syncCard"><h3>${icon('cloud',21)}在手机和电脑间继续学习</h3>
      <p>首次使用请创建链接。本机已有的课程进度、收藏、错词、复习计划和打卡记录将一起同步。</p>
      <div class="actions">${btn('cloud-create','','创建同步链接','primary')}${btn('cloud-join','','已有链接','secondary')}</div>
      <div id="syncFeedback" role="status"></div></div>
      <p>不用登录。持有链接的人可以查看和修改学习记录，请只发给自己的设备。</p>`;
    popup('跨设备同步',body);
    status(mode,detail);
  }
  function feedback(text){
    const node=$('#syncFeedback');
    if(node)node.textContent=text;else notice(text);
  }
  function install(token,newBook,remote=[],combine=true){
    if(!persist||readOnly||!crypto.subtle){feedback('暂时无法保存连接，请使用常规浏览器窗口打开正式网站。');return;}
    const disk=decode(localStorage.getItem(connectionKey));
    if(!sameDevice(disk)){blocked();return;}
    const old=state,oldConnection=connection;
    const sending=combine&&active(state);
    const next=combine?clone(state):empty();
    if(!combine)next.rate=state.rate;
    const m=combine&&connection?clone(connection.m):initial(next);
    for(const doc of remote)merge(next,m,doc);
    const c={token,id:'nihongo-v1-'+random(12),dirty:newBook||sending,created:!newBook,
      synced:newBook?0:Date.now(),m};
    try{
      if(active(old))localStorage.setItem('nihongo.before-sync.v1',JSON.stringify(old));
      state=next;connection=c;
      persistConnection(c);
    }catch{
      state=old;connection=oldConnection;
      feedback('本机空间不足，未更改连接。请先导出备份。');return;
    }
    try{localStorage.setItem(key,JSON.stringify(state));}catch{persist=false;}
    previous=clone(state);
    preview=null;
    attempt=0;incoming='';
    mode=c.dirty?'pending':'ok';detail='';
    show('home');panel();
    if(c.dirty)sync();else schedule(90000);
  }
  function join(token=''){
    if(connection?.token===token){panel();sync();return;}
    incoming=token;
    const canMerge=active(state);
    const choice=canMerge&&token?
      `<div class="actions">${btn('cloud-combine','','合并并连接','primary')}${btn('cloud-switch','','只用云端进度','secondary')}</div>`:
      `<div class="actions">${btn(token?'cloud-switch':'cloud-check','',token?'连接并继续学习':'下一步','primary')}</div>`;
    popup('连接同步链接',`<div class="syncCard"><h3>${icon('cloud',20)}${token?'接入已有学习记录':'使用已有链接'}</h3>
      ${token?`<p>请确认链接来自你自己的设备。连接后，持有链接的人可以查看和修改学习记录。</p>
        ${canMerge?'<p>选择合并会把本机记录上传到此链接。只用云端进度会替换本机进度，请先导出需要保留的记录。</p>':''}
        ${connection?'<p>连接成功后，本机将断开之前的链接。</p>':''}`:
        `<p>在另一台设备上点云朵图标，复制同步链接后粘贴到这里。</p>
        <input type="password" id="syncInput" autocomplete="off" aria-label="同步链接" placeholder="粘贴 Nihongo 同步链接" spellcheck="false">`}
      ${choice}<div id="syncFeedback" role="status"></div></div>
      <div class="cloudFooter">${btn('cloud-panel','','返回','textbtn')}${canMerge?btn('export','','导出本机备份','textbtn'):''}</div>`);
  }
  async function connect(combine){
    const token=incoming;
    if(!validLink(token)||confirming)return;
    const node=$('#syncFeedback');
    confirming=true;
    try{
      feedback('正在读取云端进度…');
      const remote=await read(token);
      if(!modal.open||node!==$('#syncFeedback')||token!==incoming)return;
      if(!remote.length)return feedback('未找到记录。请先在原设备完成首次同步，再检查链接。');
      install(token,false,remote,combine);
    }catch{
      if(node===$('#syncFeedback'))feedback('连接失败，原有进度未变。请检查网络后重试。');
    }finally{confirming=false;}
  }
  async function copy(){
    if(!connection?.created||readOnly)return;
    const url=linkFor(connection.token),node=$('#syncFeedback');
    try{
      await navigator.clipboard.writeText(url);
      if(node===$('#syncFeedback'))feedback('链接已复制，请发到自己的另一台设备。');
    }catch{
      if(node!==$('#syncFeedback'))return;
      feedback('请长按下方链接复制。');
      const el=document.createElement('input');
      el.readOnly=true;el.value=url;el.setAttribute('aria-label','专属同步链接');
      node.appendChild(el);el.focus();el.select();
    }
  }
  function stop(){
    if(!connection)return;
    if(!confirm('断开后本机仍保留学习进度，其他设备可以继续同步。请先保存同步链接。确定断开这台设备吗？'))return;
    if(!sameDevice(decode(localStorage.getItem(connectionKey)))){blocked();return;}
    localStorage.setItem(key,JSON.stringify(state));
    localStorage.removeItem(connectionKey);
    connection=null;clearTimeout(timer);again=false;readOnly=false;
    mode='local';detail='';chromeBar();panel();
  }
  function action(act){
    try{
      switch(act){
        case 'cloud-panel':return panel();
        case 'cloud-create':if(!connection)install(random(32),true);return;
        case 'cloud-now':return sync();
        case 'cloud-copy':return copy();
        case 'cloud-join':return join();
        case 'cloud-check':{
          const t=readToken($('#syncInput').value);
          if(!t)return feedback('请粘贴完整的 Nihongo 专属同步链接。');
          return join(t);
        }
        case 'cloud-combine':return connect(true);
        case 'cloud-switch':return connect(false);
        case 'cloud-stop':return stop();
      }
    }catch{feedback('未能保存同步设置，请先导出本机备份。');}
  }
  function hashLink(){
    if(!location.hash.startsWith('#sync='))return false;
    const t=readToken(site+location.hash);
    history.replaceState(null,'',location.pathname+location.search);
    if(!t){notice('同步链接不完整，请重新复制。');return false;}
    if(connection?.token===t){sync();return false;}
    join(t);return true;
  }
  function boot(){
    try{
      connection=decode(localStorage.getItem(connectionKey));
      if(connection){
        const {p}=connection;
        p.rate=state.rate;state=p;
        delete connection.p;delete connection.data;
        mode=connection.dirty?'pending':'ok';
      }
    }catch{readOnly=true;mode='blocked';}
    previous=clone(state);
  }
  function start(){
    if(!window.location)return;
    window.addEventListener('storage',onStorage);
    window.addEventListener('hashchange',hashLink);
    window.addEventListener('online',()=>schedule(100));
    window.addEventListener('offline',()=>{if(connection)status('offline','进度保存在本机，联网后自动同步。');});
    document.addEventListener('visibilitychange',()=>{
      if(!document.hidden){if(view==='home'&&rollover())refresh();schedule(250);}
      else if(connection?.dirty)sync();
    });
    window.addEventListener('pageshow',e=>{
      if(!e.persisted)return;
      onStorage({key:null});
      if(view==='home'&&rollover())refresh();
      schedule(100);
    });
    if('serviceWorker' in navigator&&location.protocol!=='file:'){
      navigator.serviceWorker.register('./sw.js',{scope:'./'}).catch(()=>{});
    }
    if(connection)schedule(100);
    return hashLink();
  }
  function importProgress(p){
    if(!connection)return p;
    const combined=clone(state),m=clone(connection.m);
    merge(combined,m,{p,m:initial(p,Date.now())});
    return combined;
  }
  return {boot,start,storeEdit,action,badge,statusText,importProgress,connected:()=>!!connection,
    pack,unpack,merge,record,initial,read,write,readToken,linkFor,random,active};
})();
