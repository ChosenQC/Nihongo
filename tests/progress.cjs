// Run with node tests/progress.cjs. Each tab has its own JS realm. Only the
// fake localStorage map is shared. No browser or network access is needed.
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const src=['course','meanings','sync','app'].map(file=>
  readFileSync(join(__dirname,'..',file+'.js'),'utf8')).join('\n');
const key='nihongo.v1';
function tab(disk){
  const events={},elements=new Map();
  const listen=(type,fn)=>events[type]=fn;
  const location={protocol:'https:',hash:'',search:''};
  const document={addEventListener:listen,querySelectorAll:()=>[],querySelector(sel){
    if(!elements.has(sel))elements.set(sel,{addEventListener(){},focus(){},classList:{add(){},remove(){}}});
    return elements.get(sel);
  }};
  const localStorage={getItem:k=>disk.get(k)??null,setItem:(k,v)=>disk.set(k,v)};
  const ctx=vm.createContext({document,localStorage,location,navigator:{},clearTimeout(){},setTimeout(){},
    window:{location,addEventListener:listen,scrollTo(){}}});
  const run=code=>vm.runInContext(code,ctx);
  run(src);
  const click=(act,id='')=>events.click({target:{closest:()=>({dataset:{act,id:String(id)}})}});
  return {run,click,events,day:()=>run('currentIndex()+1'),html:()=>elements.get('main').innerHTML};
}
const disk=new Map(),one=tab(disk);
assert.equal(one.day(),1);
one.run('state.done[0]=15;state.last=dateKey(-1);state.history[dateKey(-1)]=true;save()');
const old=tab(disk);
assert.equal(old.day(),1);
assert.match(old.html(),/本周打卡/);
assert.match(old.run('plan()'),/4 \/ 5/);
old.click('start');
assert.equal(old.run('session.step'),4);

// Finish lesson 2 even though lesson 1 lacks an exercise. Close on the
// last answer, before clicking the feedback screen's completion button.
one.click('day',1);
one.run('state.done[1]=15;save()');
one.click('start');
while(one.run('session.pos<session.items.length-1')){
  one.click('answer',0);
  one.click('next');
}
one.click('answer',1);
const completed=JSON.parse(disk.get(key));
assert.deepEqual(completed.done,{0:15,1:31});
assert.equal(typeof completed.scores[1],'number');
assert.equal(tab(disk).day(),3);
one.click('next');
one.click('continue');
assert.equal(one.day(),2);
one.run('homeDate=dateKey(-1)');
one.events.visibilitychange();
assert.match(one.html(),/DAY 03/);

// A sleeping, disconnected tab edits the old lesson before its storage
// event arrives. The newer word, score and completed tasks must survive.
const monitor=tab(disk);
old.run('state.stars[99]=true;mark(words[0],true)');
assert.equal(tab(disk).day(),3);
assert.deepEqual(JSON.parse(disk.get(key)).scores,completed.scores);
assert.ok(Object.keys(JSON.parse(disk.get(key)).memory).length>=6);
monitor.events.storage({key});
assert.equal(monitor.run('state.stars[99]'),true);
assert.equal(monitor.day(),3);
one.run('state.done[2]=3;state.selected=0;state.last=dateKey(-1);save()');
const resumed=tab(disk);
assert.equal(resumed.day(),3);
resumed.click('start');
assert.equal(resumed.run('session.step'),2);
resumed.click('exit');
resumed.click('day',0);
assert.equal(resumed.day(),1);
assert.equal(tab(disk).day(),3);
resumed.run('state.done[2]=31;save()');
assert.equal(tab(disk).day(),4);
resumed.run('state.done[181]=31;save()');
assert.equal(tab(disk).day(),182);
resumed.run('state=empty();save(true)');
assert.equal(tab(disk).day(),1);
resumed.click('day',2);
assert.equal(tab(disk).day(),3);
assert.deepEqual(JSON.parse(disk.get(key)).done,{});
assert.deepEqual(JSON.parse(disk.get(key)).history,{});
console.log('Lesson resume, attendance, final answers, multiple tabs, imports and last lesson passed.');
