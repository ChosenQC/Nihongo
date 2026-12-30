'use strict';

const weeks = [], days = [], words = [];
for (const chunk of material.split('#').slice(1)) {
  const [head, ...lessons] = chunk.trim().split(/\r?\n/);
  const [title, scene, ...lines] = head.split('|');
  const week = { title, scene, index: weeks.length, days: [], words: [],
    lines: lines.map((line,i) => { const [jp, zh] = line.split('/'); return { jp, zh, reading:sceneReadings[weeks.length][i] }; }) };
  weeks.push(week);
  for (const row of lessons) {
    const [title, pattern, jp, zh, note, list] = row.split('|');
    const [chunks,reading]=sentenceNotes[week.index*5+week.days.length].split('|');
    const day = { week, title, pattern, jp, zh, note, chunks, reading, index: days.length, type: 'lesson' };
    day.words = list.split(' ').map(item => {
      const [form, zh] = item.split(':');
      const [jp, kana = jp] = form.split('/');
      const word = { id: words.length, jp, kana, zh, day };
      words.push(word);
      week.words.push(word);
      return word;
    });
    days.push(day);
    week.days.push(day);
  }
  for (const type of ['scene', 'review']) {
    const day = { week, title: type === 'scene' ? '情景会话' : '本周复习', type,
      index: days.length, words: week.words, ...week.lines[type === 'scene' ? 0 : 3] };
    days.push(day);
    week.days.push(day);
  }
}
annotate(weeks,words);
const $ = s => document.querySelector(s);
const pad = n => String(n).padStart(2,'0');
const shuffle = a => {
  const b = [...a];
  for(let i=b.length-1;i>0;i--){ const j = Math.floor(Math.random()*(i+1)); [b[i],b[j]]=[b[j],b[i]]; }
  return b;
};
const esc = s => String(s).replaceAll('&','&amp;').replaceAll('"','&quot;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const dateKey = (offset=0) => {
  const d = new Date();
  d.setDate(d.getDate()+offset);
  return [d.getFullYear(),pad(d.getMonth()+1),pad(d.getDate())].join('-');
};
const key = 'nihongo.v1';
const empty = () => ({version:1,selected:0,rate:.85,done:{},stars:{},history:{},memory:{},scores:{},last:''});
function validate(raw) {
  const p=JSON.parse(raw);
  if(p?.version!==1 || !Number.isInteger(p.selected) || !days[p.selected] ||
     ![.65,.85,1].includes(p.rate) || typeof p.last!=='string') throw Error();
  const ok=(obj,id,value)=>obj && Object.getPrototypeOf(obj)===Object.prototype &&
    Object.entries(obj).every(([k,v])=>id(k) && value(v));
  const valid=list=>k=>/^\d+$/.test(k) && list[k];
  if (!ok(p.done,valid(days),v=>Number.isInteger(v)&&v>=0&&v<=31) ||
      !ok(p.stars,valid(words),v=>v===true) ||
      !ok(p.history,k=>/^\d{4}-\d\d-\d\d$/.test(k),v=>v===true) ||
      !ok(p.memory,valid(words),v=>v && Number.isInteger(v.level) && v.level>=0 && v.level<=6 &&
        typeof v.error==='boolean' && /^\d{4}-\d\d-\d\d$/.test(v.due)) ||
      !ok(p.scores,valid(days),v=>Number.isInteger(v) && v>=0&&v<=100)) throw Error();
  return p;
}
let state=empty(), persist=true, toastId;
try { const raw=localStorage.getItem(key); if(raw) state=validate(raw); }
catch { persist=false; }
NihongoSync.boot();
function notice(message){
  clearTimeout(toastId);
  $('#notice').textContent=message;
  $('#notice').classList.add('visible');
  toastId=setTimeout(()=>$('#notice').classList.remove('visible'),4100);
}
function save(replace=false){
  try { if(persist&&NihongoSync.storeEdit(replace)) localStorage.setItem(key,JSON.stringify(state)); }
  catch { persist=false; }
  if(!persist) notice('浏览器无法保存进度，请在设置中导出备份。');
}
function touch() {state.history[dateKey()]=true; save();}
const count = d => [1,2,4,8,16].filter(n=>state.done[d.index]&n).length;
const complete = d => state.done[d.index]===31;
// Attendance and lesson progress are independent. Never send someone back
// to an older unfinished exercise just because they studied ahead.
function resumeIndex(p=state){
  let i=p.selected;
  for(const d of days){
    if(p.done[d.index]||d.index in p.scores)i=Math.max(i,d.index);
  }
  return p.done[i]===31&&days[i+1]?i+1:i;
}
// A manual review or the just-finished lesson stays visible this visit.
// Opening the page alone must never write a new cursor to the cloud.
let preview=null,homeDate=dateKey();
const currentIndex=()=>preview??resumeIndex();
function rollover(){
  if(homeDate===dateKey())return false;
  homeDate=dateKey();
  preview=null;
  return true;
}
function selectLesson(i){
  if(!days[i])return;
  homeDate=dateKey();
  preview=i;
  state.selected=i;
  state.last=homeDate;
  save();
  show('home');
}
const due = w => state.memory[w.id]?.due<=dateKey();
function mark(word,correct){
  const old=state.memory[word.id];
  if(!correct || !old || due(word) || old.error){
    const level = correct ? Math.min(6,(old?.level||0)+1) : 0;
    state.memory[word.id]={level,due:dateKey([0,1,3,7,14,30,60][level]),error:!correct};
  }
  touch();
}
function streak(){
  let n=0,i=state.history[dateKey()] ? 0 : 1;
  while(state.history[dateKey(-i++)]) n++;
  return n;
}
const shapes={
  cloud:'M7 19h10a5 5 0 0 0 1-9.9A7 7 0 0 0 4.4 10 4.7 4.7 0 0 0 7 19Z',
  today:'M3 6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2zM3 10h18M8 2v4m8-4v4m-7 9 2 2 4-4',
  map:'M3 4q5-2 9 1 4-3 9-1v15q-5-2-9 1-4-3-9-1ZM12 5v15',
  library:'M4 4v16M8 4v16M12 6v14M15 4l5 16M3 7h6m6 0 5-1',
  settings:'m10 2-.6 2.1-2.2 1.3L5 5 3 8.5l1.5 1.7v3.6L3 15.5 5 19l2.2-.4 2.2 1.3L10 22h4l.6-2.1 2.2-1.3 2.2.4 2-3.5-1.5-1.7v-3.6L21 8.5 19 5l-2.2.4-2.2-1.3L14 2z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
  flame:'M12 2c1 6-7 7-7 13a7 7 0 0 0 14 0c0-3-1-5-3-7 0 2-1 3-2 3 1-5-2-9-2-9ZM12 14c-4 4-3 7 0 7 3 0 4-3 0-7Z',
  play:'M6 4.8Q6 3 7.8 4L20 11q1.6 1 0 2L7.8 20Q6 21 6 19Z',
  speaker:'M3 9h4l5-4v14l-5-4H3ZM16 9q2.6 3 0 6m3-9q5 6 0 12',
  clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
  review:'M3 11a9 9 0 0 1 16-4l1 2m0-5v5h-5M21 13a9 9 0 0 1-16 4l-1-2m0 5v-5h5',
  cards:'M7 7a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H9a2 2 0 0 1-2-2zM3 16V4q0-2 2-2h10M11 10h6m-6 4h4',
  listen:'M3 14v-2a9 9 0 0 1 18 0v2M3 13h3q2 0 2 2v4q0 2-2 2a3 3 0 0 1-3-3ZM21 13h-3q-2 0-2 2v4q0 2 2 2a3 3 0 0 0 3-3Z',
  pen:'m4 16 12-12q1.5-1.5 3 0l1 1q1.5 1.5 0 3L8 20l-5 1zM14 6l4 4M4 16l4 4',
  star:'M12 2l3.1 6.3 6.9 1-5 4.9 1.2 6.8-6.2-3.2L5.8 21 7 14.2 2 9.3l6.9-1z',
  right:'m9 5 7 7-7 7', back:'M20 12H4m7-7-7 7 7 7', down:'m5 9 7 7 7-7',
  check:'m5 12 5 5 9-10', close:'m6 6 12 12M6 18 18 6', search:'M17 10a7 7 0 1 1-14 0 7 7 0 0 1 14 0m-2 5 6 6',
  flag:'M5 21V4q4-3 8 0 3 2 7-1v11q-4 3-8 0-4-2-7 1'
};
function icon(name,size=20){
  if(name==='kana')return '<b class="kicon" lang="ja">あ</b>';
  return `<svg aria-hidden="true" width="${size}" height="${size}" viewBox="0 0 24 24" stroke="currentColor" fill="${name==='play'?'currentColor':'none'}" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="${shapes[name]}"/></svg>`;
}
const btn=(act,id,body,cls='',label='')=>`<button class="${cls}" data-act="${act}" data-id="${esc(id)}" ${label?'aria-label="'+esc(label)+'" title="'+esc(label)+'"':''}>${body}</button>`;
const speaker=(s,size=19)=>btn('speak',s,icon('speaker',size),'speaker','朗读日语');
const star=w=>btn('star',w.id,icon('star',21),'star '+(state.stars[w.id]?'lit':''),state.stars[w.id]?'取消收藏':'收藏单词');
let voiceUtterance;
function speak(s){
  if(!window.speechSynthesis) return notice('当前浏览器不支持朗读，可查看原文跟读。');
  const synth=window.speechSynthesis;
  synth.cancel();
  const u=new SpeechSynthesisUtterance(s);
  const voice=synth.getVoices().find(v=>v.lang.toLowerCase().startsWith('ja'));
  if(voice) u.voice=voice;
  u.lang='ja-JP'; u.rate=state.rate;
  u.onerror=e=>{if(!['interrupted','canceled'].includes(e.error))notice('请在系统中添加日语语音，或查看原文练习。');};
  voiceUtterance=u;
  synth.speak(u);
}
window.speechSynthesis?.getVoices();
const navs=[['home','today','今日学习'],['plan','map','课程目录'],['vocab','library','单词本'],['kana','kana','五十音']];
let view='home',filter='all',query='',kanaTab=0,session=null;
const modal=$('dialog');
function chromeBar(){
  $('nav').innerHTML=navs.map(([k,i,s])=>btn('go',k,icon(i,18)+s,(view===k||view==='study'&&k==='home')?'active':'')).join('');
  $('#tools').innerHTML=`<span class="streak" title="连续学习天数">${icon('flame',20)}${streak()} 天</span>`+NihongoSync.badge()+btn('settings','',icon('settings',21),'gear','设置');
}
function show(v=view){
  window.speechSynthesis?.cancel();
  view=v;
  chromeBar();
  $('main').innerHTML=({home,plan,vocab,kana,study})[v]();
  $('main').focus({preventScroll:true});
  window.scrollTo(0,0);
}
function meter(n,total){return `<div class="meter"><i style="width:${100*n/total}%"></i></div>`;}
// Daily dashboard
const taskIcons=['review','cards','map','listen','pen'];
const times=[5,7,8,5,5];
function tasks(day){
  const scene=day.type==='scene',review=day.type==='review';
  return [
    !day.index?['假名热身','从单词复习假名']:['词汇复习',scene||review?'本周重点词':'间隔复习'],
    scene?['会话预习','4 句对话']:review?['单词回顾','本周 30 词']:['学习新词','6 个单词'],
    scene?['角色扮演','轮流接话']:review?['语法回顾','5 个句型']:['语法练习',day.pattern],
    ['听力跟读',scene?'完整对话':review?'本周例句':'听音模仿'],
    [review?'每周测验':'随堂测验',review?'15 道题':scene?'8 道题':'6 道题']
  ];
}
function home(){
  const d=days[currentIndex()],done=count(d),total=days.reduce((sum,day)=>sum+count(day),0);
  const next=days[d.index+1];
  const phrase=d.index===0?'はじめまして。':d.jp;
  const title=d.type==='lesson'?d.title:d.week.title+' · '+d.title;
  const action=complete(d)?(next?'学习下一课':'再次练习'):done?'继续学习':'开始学习';
  const weekday=(new Date().getDay()+6)%7;
  const quote=d.week.lines[d.index<2?1-d.index:d.index%7%4];
  return `<section class="hero">
    <div class="eyebrow"><i></i>DAY ${pad(d.index+1)}<em></em>第 ${d.week.index+1} 周</div>
    <h1 class="${title.length>7?'smaller':title.length>5?'medium':''}">${title}</h1>
    <div class="hero-jp" lang="ja">${phrase}${speaker(phrase,21)}</div>
    <div class="hero-cta">${btn('start','',icon('play',15)+action,'primary')}
      ${next&&!complete(d)?btn('day',next.index,'下一课'+icon('right',16),'nextLesson'):''}
      <span>${icon('clock',17)}30 分钟</span></div>
  </section>
  <div class="dashboard">
    <section class="panel taskpanel">
      <div class="cap"><h2>本课任务</h2><span class="sub"><strong>${done}</strong> / 5 已完成</span></div>
      ${tasks(d).map(([name,det],i)=>{
        const finished=state.done[d.index]&(1<<i);
        return btn('task',i,`<span class="tile t${i}">${icon(taskIcons[i],22)}</span>
          <span class="taskname">${name}</span><span class="detail">${det}</span>
          <span class="time">${times[i]} 分钟</span><span class="ring ${finished?'done':''}">${finished?icon('check',15):''}</span>`,'row');
      }).join('')}
    </section>
    <aside>
      <section class="panel progress">
        <img src="neko.jpg" alt="" class="neko">
        <h2>练习进度</h2>
        <div class="numbers"><strong>${total}</strong> / ${days.length*5} 项</div>
        ${meter(total,days.length*5)}
        <div class="attendance">本周打卡</div>
        <div class="calendar">${[...'一二三四五六日'].map((s,i)=>{
          const key=dateKey(i-weekday),active=state.history[key];
          return `<div class="${i===weekday?'now':''}" title="${key}${active?' 已打卡':''}"><small>${s}</small><span class="${active?'visited':''}">${active?icon('check',16):Number(key.slice(-2))}</span></div>`;
        }).join('')}</div>
      </section>
      <section class="panel quote"><div class="cap"><h2>每日一句</h2>${speaker(quote.jp)}</div>
        <p lang="ja">${quote.jp}</p><small>${quote.zh}</small>${sensePanel(quote)}</section>
    </aside>
  </div>`;
}
function heading(label,title,detail){
  return `<div class="heading"><div class="eyebrow"><i></i>${label}</div><h1>${title}</h1><p>${detail}</p></div>`;
}
function plan(){
  const index=currentIndex(),cur=days[index].week.index;
  return heading('COURSE','课程目录',`已完成 ${days.filter(complete).length} / ${days.length} 课 · 每课 30 分钟`)+
  `<div class="plan">${weeks.map(w=>`<details class="panel" ${cur===w.index?'open':''}>
    <summary><span class="wn">第 ${pad(w.index+1)} 周</span><b>${w.title}</b>
      <span class="topic">${w.scene}</span><span class="wcount">${w.days.filter(complete).length} / 7</span>${icon('down',18)}</summary>
    ${w.days.map(d=>btn('day',d.index,`<small>DAY ${pad(d.index+1)}</small><b>${d.title}</b>
      <span class="topic">${d.pattern||d.week.scene}</span><span class="wcount">${complete(d)?icon('check'):count(d)?count(d)+' / 5':d.index===index?'当前':''}</span>${icon('right',16)}`,d.index===index?'selected':'')).join('')}
    </details>`).join('')}</div>`;
}
const filters={all:'全部',explained:'有拆解',learned:'已学',saved:'收藏',due:'待复习',errors:'错词'};
function selectedWords(){
  const q=query.trim().toLowerCase();
  return words.filter(w=>(!q||[w.jp,w.zh,w.kana].some(x=>x.toLowerCase().includes(q)))&&
    ({all:true,explained:!!w.sense,learned:!!state.memory[w.id],saved:state.stars[w.id],due:due(w),errors:state.memory[w.id]?.error})[filter]);
}
function vocabList(){
  const list=selectedWords();
  return `<div class="cap listhead">${list.length} 个单词 ${list.length?btn('drill','','抽查 '+Math.min(10,list.length)+' 词 '+icon('right',15),'textbtn'):''}</div>
    <div class="dict">${list.map(w=>`<article class="panel word">${btn('word',w.id,`<b lang="ja">${w.jp}</b><small lang="ja">${w.kana===w.jp?'':w.kana}</small><span>${w.zh}</span>`,'wordlink')}${speaker(w.kana)}${star(w)}</article>`).join('')||'<p>暂无匹配的单词</p>'}</div>`;
}
function vocab(){
  return heading('VOCABULARY','单词本','选择「有拆解」，看看每一部分在表达什么。')+
    `<div class="filters"><div class="pills">${Object.entries(filters).map(([k,v])=>btn('filter',k,v,filter===k?'on':'')).join('')}</div>
      <label class="search">${icon('search',18)}<input type="search" placeholder="搜索日语、假名或中文" aria-label="搜索单词" value="${esc(query)}"></label></div><div id="results">${vocabList()}</div>`;
}

const kanaRows=[
  ['あいうえお','a i u e o'],['かきくけこ','ka ki ku ke ko'],['さしすせそ','sa shi su se so'],
  ['たちつてと','ta chi tsu te to'],['なにぬねの','na ni nu ne no'],['はひふへほ','ha hi fu he ho'],
  ['まみむめも','ma mi mu me mo'],['や ゆ よ','ya - yu - yo'],['らりるれろ','ra ri ru re ro'],
  ['わ   を','wa - - - o'],['ん    ','n - - - -'],
  ['がぎぐげご','ga gi gu ge go'],['ざじずぜぞ','za ji zu ze zo'],['だぢづでど','da ji zu de do'],
  ['ばびぶべぼ','ba bi bu be bo'],['ぱぴぷぺぽ','pa pi pu pe po'],
  ...['きk','しsh','ちch','にn','ひh','みm','りr','ぎg','じj','びb','ぴp'].map(v=>{
    const stem=v.slice(1)+(v.length===2&&v[1]!=='j'?'y':'');
    return [[v[0]+'ゃ',' ',v[0]+'ゅ',' ',v[0]+'ょ'],stem+'a - '+stem+'u - '+stem+'o'];
  })
];
const readings={'ー':'长音','っ':'促音','ッ':'促音','チェ':'che','ファ':'fa'};
const kata=s=>[...s].map(c=>String.fromCharCode(c.charCodeAt(0)+96)).join('');
const chart=kanaRows.map(([row,rom])=>[...row].map((ch,i)=>{
  if(ch===' ')return null;
  readings[ch]=readings[kata(ch)]=rom.split(' ')[i];
  return ch;
}));
function splitKana(k){
  const parts=[];
  for(const c of k){
    if(parts.length && readings[parts.at(-1)+c]) parts[parts.length-1]+=c;
    else parts.push(c);
  }
  return parts;
}
function kanaCell(ch,word=''){
  if(!ch)return '<span></span>';
  const action=['ー','っ','ッ'].includes(ch)?word:ch;
  return btn('speak',action,`<b lang="ja">${ch}</b><small>${readings[ch]||'·'}</small>`,'phonetic');
}
function breakdown(w){
  return `<details class="breakdown"><summary>假名拆解 ${icon('down',16)}</summary><div class="sounds">${splitKana(w.kana).map(c=>kanaCell(c,w.kana)).join('')}</div></details>`;
}
function kana(){
  return heading('KANA','五十音','点击假名听读音。学新词时也可以随时展开假名拆解。')+
    `<div class="pills">${['平假名','片假名'].map((s,i)=>btn('kana',i,s,i===kanaTab?'on':'')).join('')}</div>
    <div class="charts">${[['清音与拨音',0,11],['浊音与半浊音',11,16],['拗音',16,27]].map(([title,start,end])=>`<div>
      <h2>${title}</h2><div class="kanaGrid">${chart.slice(start,end).flat().map(s=>kanaCell(s&&kanaTab?kata(s):s)).join('')}</div></div>`).join('')}</div>`;
}
// Study flow
function options(right,list){
  const others=shuffle([...new Set(list)].filter(v=>v!==right)).slice(0,3);
  return shuffle([right,...others]);
}
function testWord(w,reverse=false,pool=w.day.week.words){
  const a=reverse?'jp':'zh',q=reverse?'zh':'jp';
  return {kind:'quiz',prompt:reverse?'选出对应的日语':'选出正确含义',question:w[q],answer:w[a],
    choices:options(w[a],pool.map(x=>x[a])),word:w,reverse,detail:w.kana+' · '+w.zh};
}
function testLine(l,pool){
  return {kind:'quiz',prompt:'这句话是什么意思？',question:l.jp,answer:l.zh,line:l,
    choices:options(l.zh,pool.map(x=>x.zh)),detail:l.reading+(l.note?' · '+l.note:'')};
}
function reviewSet(d,n=8){
  const list=d.type==='lesson'?words.filter(w=>state.memory[w.id]):d.week.words;
  const backlog=shuffle(list.filter(due)).sort((a,b)=>state.memory[a.id].due.localeCompare(state.memory[b.id].due));
  const extra=d.type==='lesson'?days[d.index-1].words:list;
  return [...new Set([...backlog,...shuffle(extra)])].slice(0,n);
}
function puzzles(l){
  const tokens=l.chunks.split(' ');
  let scrambled=shuffle(tokens);
  if(scrambled.join('')===tokens.join(''))scrambled.push(scrambled.shift());
  return {kind:'order',line:l,answer:tokens.join(''),scrambled};
}
function activities(day,step){
  const {week,type}=day, scene=type==='scene',review=type==='review';
  const lessons=week.days.slice(0,5);
  const card=word=>({kind:'card',word});
  const listen=line=>({kind:'listen',line});
  if(step===0){
    if(day.index===0) return [...'はじめまして'].map(c=>({kind:'quiz',prompt:'「はじめまして」里，这个假名怎么读？',question:c,
      answer:readings[c],choices:options(readings[c],Object.values(readings).filter(s=>/^[a-z]+$/.test(s))),detail:'はじめまして · 初次见面'}));
    return reviewSet(day).map(w=>testWord(w));
  }
  if(step===1){
    if(scene)return week.lines.map((line,i)=>({kind:'dialogue',line,i}));
    return day.words.map(card);
  }
  if(step===2){
    if(scene)return week.lines.map((line,i)=>({kind:'role',line,i}));
    return (review?lessons:[day]).flatMap(line=>[{kind:'grammar',line},puzzles(line)]);
  }
  if(step===3){
    if(scene)return week.lines.map(listen);
    if(review)return lessons.map(listen);
    return [...day.words.map(w=>listen({...w,sound:w.kana})),listen(day)];
  }
  if(scene)return shuffle([...week.lines.map(l=>testLine(l,week.lines)),...shuffle(day.words).slice(0,4).map(w=>testWord(w,true))]);
  if(review)return shuffle([...lessons.flatMap(l=>shuffle(l.words).slice(0,2).map((w,i)=>testWord(w,!!i))),...lessons.map(l=>testLine(l,lessons))]);
  return shuffle([...shuffle(day.words).slice(0,5).map((w,i)=>testWord(w,!!(i%2),day.words)),testLine(day,lessons)]);
}
function begin(step,day=days[currentIndex()]){
  const drill=step===-1;
  const items=drill?shuffle(selectedWords()).slice(0,10).map(w=>testWord(w)):activities(day,step);
  if(!items.length)return;
  if(!drill){
    preview=day.index;
    if(state.selected!==day.index||state.last!==dateKey()){
      state.selected=day.index;
      state.last=dateKey();
      save();
    }
  }
  session={step,day,items,pos:0,answered:-1,reveal:false,score:0,missed:[],order:[],checked:false};
  show('study');
}
function sensePanel(source,open=false){
  const entry=source?.sense;
  if(!entry)return '';
  const {parts,note}=entry;
  const label=parts.length===1?'用法说明':source.kana?'词义拆解':'句子拆解';
  const row=({jp,kana,gloss})=>`<div class="sense-row"><dt lang="ja">${esc(jp)}${kana?'<small>'+esc(kana)+'</small>':''}</dt><dd>${esc(gloss)}</dd></div>`;
  return `<details class="sense" ${open?'open':''}><summary>${icon('map',17)}${label}${icon('down',16)}</summary>
    <dl>${parts.map(row).join('')}</dl>
    ${note?`<div class="usage">${esc(note)}</div>`:''}
  </details>`;
}
function wordFace(w){
  return `<div class="wordtop"><small>DAY ${pad(w.day.index+1)}</small>${star(w)}</div>
    <div class="bigjp" lang="ja">${w.jp} ${speaker(w.kana,24)}</div>
    <p class="reading" lang="ja">${w.kana===w.jp?'':w.kana}</p>
    <p class="definition">${w.zh}</p>${sensePanel(w,true)}${breakdown(w)}`;
}
function lineFace(l){
  return `<div class="line" lang="ja">${l.jp} ${speaker(l.sound||l.jp,22)}</div>
    ${l.reading||l.kana&&l.kana!==l.jp?'<p class="reading" lang="ja">'+(l.reading||l.kana)+'</p>':''}<p class="translation">${l.zh}</p>${sensePanel(l)}`;
}
function nextBtn(text){
  return btn('next','',(text||(session.pos===session.items.length-1?'完成练习':'下一题'))+icon('right',16),'primary');
}
function quizFace(item){
  const {answered:a}=session,locked=a>=0;
  const correct=item.choices[a]===item.answer;
  return `<p class="hint">${item.prompt}</p>
    <div class="bigjp quiztext" lang="${item.reverse?'zh':'ja'}">${item.question} ${item.reverse?'':speaker(item.word?.kana||item.question,23)}</div>
    <div class="choices">${item.choices.map((v,i)=>`<button data-act="answer" data-id="${i}" class="option ${locked?v===item.answer?'yes':i===a?'no':'':''}" ${locked?'disabled':''}><small>${'ABCD'[i]}</small>${v}${locked&&v===item.answer?icon('check',17):''}</button>`).join('')}</div>
    ${locked?`<div class="feedback"><b>${correct?'回答正确':'正确答案为「'+item.answer+'」'}</b>${item.reverse?speaker(item.word.kana):''}<p>${item.detail}</p>${sensePanel(item.word||item.line)}</div>${nextBtn()}`:''}`;
}
function puzzleFace(item){
  const {order,checked}=session;
  const piece=i=>item.scrambled[i];
  const correct=order.map(piece).join('')===item.answer;
  return `<p class="hint">按例句顺序点选词组，再点一次可撤回</p><h2>${item.line.zh}</h2>
    <div class="drop pieces">${order.map(i=>btn('remove',i,piece(i))).join('')}</div>
    <div class="pieces">${item.scrambled.map((s,i)=>order.includes(i)?'':btn('place',i,s)).join('')}</div>
    ${checked?`<div class="feedback">${correct?'顺序正确':'再试一次，参考原句'}${lineFace(item.line)}</div>`+(correct?nextBtn('完成拼句'):btn('reorder','','重新排列','primary')):
      order.length===item.scrambled.length?btn('check','','检查','primary'):''}`;
}
function itemFace(item){
  const {word:w,line:l,kind,i}=item,{day,reveal}=session;
  switch(kind){
    case 'quiz':return quizFace(item);
    case 'order':return puzzleFace(item);
    case 'card':return wordFace(w)+`<div class="actions">${btn('rate',0,'再复习','secondary')}${btn('rate',1,'记住了 '+icon('check',17),'primary')}</div>`;
    case 'grammar':return `<p class="hint">${day.type==='review'?'本周句型':'今日句型'}</p><h2 class="pattern">${l.pattern}</h2>${lineFace(l)}<div class="note">${l.note}</div>${nextBtn('试着拼句')}`;
    case 'dialogue':return `<p class="hint">${day.week.scene}</p><b class="role">${i%2?'B':'A'}</b>${lineFace(l)}<p class="hint">读一遍，再模仿语气说一遍。</p>${nextBtn(i===3?'完成对话':'下一句')}`;
    case 'role':return `<p class="hint">${day.week.scene}</p>${i?`<div class="note">${i%2?'A':'B'}　${day.week.lines[i-1].jp} ${speaker(day.week.lines[i-1].jp)}</div>`:''}
      <p class="hint">你是 ${i%2?'B':'A'}，试着用日语说</p><h2>${l.zh}</h2>${reveal?`<div class="line" lang="ja">${l.jp} ${speaker(l.jp)}</div><p class="reading" lang="ja">${l.reading}</p>${sensePanel(l)}`+nextBtn():btn('reveal','','查看参考说法','primary')}`;
    case 'listen':return `<p class="hint">先听两遍，再大声跟读</p>
      ${btn('speak',l.sound||l.jp,icon('speaker',38),'audio','播放读音')}
      ${reveal?lineFace(l)+nextBtn('已跟读'):btn('reveal','','查看原文','secondary')}`;
  }
}
function study(){
  const {step,items,day,pos,score,missed}=session;
  const drill=step===-1,finished=pos===items.length;
  const title=drill?'单词抽查':tasks(day)[step][0];
  const result=items[0].kind==='quiz'?`<p>回答正确　${score} / ${items.length}</p>`:'';
  const action=drill?'返回单词本':complete(day)?'查看本课进度':'继续下一项';
  return `<div class="study">
    <div class="cap">${btn('exit','',icon('back',19)+(drill?'单词本':'今日学习'),'textbtn')}
    <span>${drill?'':('DAY '+pad(day.index+1)+'　/　')}${title}</span><small>${Math.min(pos+1,items.length)} / ${items.length}</small></div>
    ${meter(pos,items.length)}<section class="panel activity">
    ${!finished?itemFace(items[pos]):`<div class="seal">${icon('check',35)}</div><h2>${!drill&&complete(day)?'第 '+(day.index+1)+' 天学习完成':title+'完成'}</h2>${result}
      ${!drill&&complete(day)?`<p>${day.week.scene} · ${day.title}</p>`:''}
      ${missed.length?`<div class="note">${missed.map(x=>`<p>${x.question}　·　${x.answer}</p>`).join('')}</div>`:''}
      <div class="actions">${btn('repeat','',icon('review',17)+'再练一次','secondary')}${btn('continue','',action,'primary')}</div>`}
    </section>
  </div>`;
}
function finishTask(s){
  if(s.step<0||s.saved)return;
  s.saved=true;
  const i=s.day.index;
  state.done[i]=(state.done[i]||0)|(1<<s.step);
  if(s.step===4)state.scores[i]=Math.max(state.scores[i]||0,Math.round(100*s.score/s.items.length));
  preview=state.selected=i;
  homeDate=state.last=dateKey();
}
function advance(){
  const s=session;
  s.pos++; s.reveal=false; s.answered=-1; s.checked=false; s.order=[];
  if(s.pos===s.items.length)finishTask(s);
  touch();
  show();
}
function nextTask(day=days[currentIndex()]){
  const done=state.done[day.index]||0;
  begin([0,1,2,3,4].find(i=>!(done&(1<<i)))??0,day);
}
// Preferences and events
function popup(title,content){
  modal.innerHTML=`<div class="cap"><h2 id="modal-title">${title}</h2>${btn('close','',icon('close'),'gear','关闭')}</div>`+content;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
}
function openWord(w){
  popup('单词详情',`<div class="wordinfo">${wordFace(w)}${btn('day',w.day.index,'前往「'+w.day.title+'」'+icon('right',16),'secondary')}</div>`);
}
function previousBackup(){
  try{
    const raw=localStorage.getItem('nihongo.before-sync.v1');
    return raw?validate(raw):null;
  }catch{return null;}
}
function settings(){
  const backup=previousBackup();
  popup('学习设置',`<button data-act="cloud-panel" class="syncRoute">${icon('cloud',22)}跨设备同步<small id="syncStatus">${NihongoSync.statusText()}</small>${icon('right',16)}</button>
    <h3>日语朗读</h3><div class="cap">
    <div class="pills">${['慢速','适中','原速'].map((s,i)=>btn('speed',i,s,state.rate===[.65,.85,1][i]?'on':'')).join('')}</div>
    ${btn('speak','はじめまして。',icon('speaker',18)+'试听','textbtn')}</div>
    <p>使用设备的日语语音。若无法播放，请检查系统语音设置。</p>
    <h3>进度备份</h3><p>${NihongoSync.connected()?'导入会合并并同步进度。备份文件不包含同步链接。':'导入会替换本机进度，建议先导出备份。'}</p>
    <div class="actions">${btn('export','','导出进度','secondary')}${btn('import','','导入进度','secondary')}</div>
    <input type="file" accept=".json,application/json" hidden id="file"><p id="import-status" role="status"></p>
    ${backup?`<h3>连接前的本机备份</h3><p>已完成 ${days.filter(d=>backup.done[d.index]===31).length} 课 · 已学 ${Object.keys(backup.memory).length} 词</p>
      ${btn('export-backup','','导出连接前的备份','textbtn')}`:''}`);
}
function exportFile(progress=state){
  if(!progress)return notice('未找到备份');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([JSON.stringify(progress)],{type:'application/json'}));
  a.download=(progress===state?'Nihongo-':'Nihongo-before-sync-')+dateKey()+'.json';
  a.click(); setTimeout(()=>URL.revokeObjectURL(a.href),4000);
}
document.addEventListener('change',async e=>{
  if(e.target.id!=='file'||!e.target.files[0])return;
  try{
    const file=e.target.files[0];
    if(file.size>2e6) throw Error();
    const incoming=validate(await file.text());
    const effect=NihongoSync.connected()?'将与当前进度合并并同步。':'将替换本机进度。';
    if(!confirm(effect+'确认导入已完成 '+days.filter(d=>incoming.done[d.index]===31).length+' 天的备份？'))return;
    state=NihongoSync.importProgress(incoming); preview=null; persist=true; save(true); modal.close(); show('home');
    if(persist)notice('进度已导入');
  }catch{ if($('#import-status'))$('#import-status').textContent='无法识别，请使用本站导出的 JSON 进度文件。'; }
  finally{e.target.value='';}
});
document.addEventListener('input',e=>{
  if(e.target.type==='search'){query=e.target.value;$('#results').innerHTML=vocabList();}
});
modal.addEventListener('click',e=>{
  const b=modal.getBoundingClientRect();
  if(e.target===modal&&(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom))modal.close();
});
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]');
  if(!b)return;
  const {act,id}=b.dataset,n=Number(id),s=session,item=s?.items[s.pos];
  if(act.startsWith('cloud-'))return NihongoSync.action(act);
  switch(act){
    case 'settings':return settings();
    case 'close':return modal.close();
    case 'speed':state.rate=[.65,.85,1][n];save();return settings();
    case 'export':return exportFile();
    case 'export-backup':return exportFile(previousBackup());
    case 'import':return $('#file').click();
    case 'speak':return speak(id);
    case 'go':if(id==='home')rollover();return show(id);
    case 'filter':filter=id;return show();
    case 'kana':kanaTab=n;return show();
    case 'star':
      if(state.stars[n])delete state.stars[n];else state.stars[n]=true;
      save();
      document.querySelectorAll('[data-act="star"][data-id="'+n+'"]').forEach(el=>el.outerHTML=star(words[n]));
      if(view==='vocab'&&filter==='saved')$('#results').innerHTML=vocabList();
      return;
    case 'word':return openWord(words[n]);
    case 'day':
      if(modal.open)modal.close();
      return selectLesson(n);
    case 'drill':return begin(-1);
    case 'start':{
      const d=days[currentIndex()];
      if(complete(d)&&days[d.index+1])return selectLesson(d.index+1);
      return nextTask(d);
    }
    case 'task':return begin(n);
    case 'exit':return show(s.step<0?'vocab':'home');
    case 'continue':
      if(s.step<0)return show('vocab');
      if(complete(s.day))return show('home');
      return nextTask(s.day);
    case 'repeat':return begin(s.step,s.day);
    case 'answer':
      if(s.answered>=0)return;
      s.answered=n;
      const correct=item.choices[n]===item.answer;
      if(correct)s.score++;else s.missed.push(item);
      // The final answer counts even if the learner closes the feedback screen.
      if(s.pos===s.items.length-1)finishTask(s);
      if(item.word)mark(item.word,correct);else touch();
      break;
    case 'rate':mark(item.word,!!n);return advance();
    case 'reveal':s.reveal=true;break;
    case 'remove':s.order=s.order.filter(i=>i!==n);s.checked=false;break;
    case 'place':if(!s.order.includes(n))s.order.push(n);s.checked=false;break;
    case 'check':s.checked=true;break;
    case 'reorder':s.checked=false;s.order=[];break;
    case 'next':return advance();
    default:return;
  }
  $('.activity').innerHTML=itemFace(item);
});
show();
if(!NihongoSync.start()&&window.location?.search){
  const term=new URLSearchParams(window.location.search).get('word');
  const match=words.find(w=>w.jp===term);
  if(match){
    openWord(match);
    modal.addEventListener('close',()=>{
      const url=new URL(window.location.href);
      url.searchParams.delete('word');
      if(url.protocol!=='file:')history.replaceState(null,'',url);
    },{once:true});
  }
}
if(!persist)notice('未能读取本地进度，请检查浏览器设置。');
