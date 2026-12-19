"use strict";

// This course contains lesson content only. Attempts and plans live in the learner's browser.
const course = (() => {
  const key = "word-studio-course-v1";
  const material = [];
  const catalog = new Map();
  const core = new Map(Object.entries({
    connect:"连接",remove:"移除",then:"然后",right:"正确的／右边的",install:"安装",replace:"更换",
    adjust:"调整",the:"这个",start:"开始；启动",open:"打开",eat:"吃",drink:"喝",wait:"等待",
    help:"帮助",read:"读",change:"改变；更换",on:"开着；有电",close:"关上",filter:"过滤器",
    sensor:"传感器",door:"门",power:"电源；动力",again:"再；重新",broken:"坏了",light:"灯；光",
    ask:"问",look:"看",say:"说",go:"去",sleep:"睡觉",come:"来",give:"给",find:"找到",keep:"保持",
    reset:"重新设置；复位",hot:"热的",clean:"清洁"
  }));
  const contrasts = {
    connect:["adjust","install","replace"],adjust:["connect","remove","install"],
    remove:["replace","adjust","install"],replace:["remove","connect","install"],
    install:["remove","replace","adjust"],the:["then","ten"],then:["the","ten"],ten:["then","the"],
    ask:["say"],say:["ask"],filter:["sensor"],sensor:["filter"],open:["close","start"],
    start:["open","stop"],off:["on"],on:["off"],right:["left"],this:["that"],here:["there","where"],
    there:["here","where"],she:["he"],he:["she"],we:["i"],i:["we"],push:["pull"],pull:["push"],
    what:["where","who","how"],where:["there","here","what"],eat:["ear"]
  };
  const prompts = {
    connect:"con + nect，中间有两个 n。connect the power 表示接通电源。",
    remove:"remove 是移走，replace 是更换，adjust 是调整。",install:"in + stall，结尾有两个 l。",
    adjust:"adjust the sensor 是调整传感器，connect 是连接。",the:"the 用来特指，then 表示然后。",
    then:"the + n，Then start the machine. 然后启动机器。",start:"启动机器用 start，打开门用 open。The machine starts. 别漏掉 s。",
    open:"open the door 是打开门，start the machine 是启动机器。",on:"The power is on. 电源开着，有电。",
    filter:"filter 是过滤器，sensor 是传感器。",wait:"wa + it，先 a 后 i。",eat:"ea + t，和 read 都有 ea。",
    drink:"dr + ink，开头写 d 和 r。",read:"r + ea + d，中间先 e 后 a。",right:"right place 是正确的位置，turn right 是向右转。"
  };
  const stages = [
    ["2026-12","读懂短句",[10,8,8,5,4],"每天读一小段设备说明或传记，听懂动作顺序，开口复述，写一句完整的话。"],
    ["2027-04","连句成段",[10,10,12,8,10],"尝试不看译文读一页书，听完说出两个信息，用 because 解释理由，写 3 至 5 句。"],
    ["2027-09","分项训练",[10,15,15,10,15],"选定考试类型。练限时听读，口语回答加理由和例子，写一段并改一遍。每周用官方样题练一个部分。"],
    ["2028-01","计时与复盘",[10,15,20,10,20],"每周轮换听读计时练习、口语模拟和完整写作。每月做一次四项模考，按最弱项调整下月时间。"]
  ];
  const indexOfDay = date => Date.parse(date)/86400000;
  const today = () => dateLabel(day());
  const stage = () => stages.filter(row => row[0] <= today().slice(0,7)).at(-1) || stages[0];
  const lookup = name => displayWord(state.words.find(row => row.word === name) || catalog.get(name));
  const initialBook = () => ({days:{},mocks:{}});
  let book = initialBook();
  let enabled = true;
  let failed = false;
  function save() {
    if (!failed) {
      try { localStorage.setItem(key,JSON.stringify(book)); return; } catch {}
    }
    message("storage","计划未能保存。请先在进度页导出 JSON 备份。");
  }
  function retain(words) {
    const seen = new Set(state.words.map(row => row.word));
    let added = false;
    for (const item of words) {
      if (!item || seen.has(item.word)) continue;
      seen.add(item.word);
      state.words.push({...item});
      added = true;
    }
    return added;
  }
  function init() {
    material.push(...[...foundationWords,...topicWords].map(makeWord));
    for (const item of material) catalog.set(item.word,item);
    try {
      const stored = localStorage.getItem(key);
      if (stored) book = validateBook(JSON.parse(stored));
    } catch { failed = true; save(); }
    const basics = [...core].map(([w,m]) => makeWord([w,m]));
    for (const [w,m] of seed) if (!core.has(w)) core.set(w,m);
    for (const [w,item] of dailyWords) if (!core.has(w)) core.set(w,item.meaning);
    for (const [w,item] of dayFive.vocab) core.set(w,item.meaning);
    if (retain([...seed.map(makeWord),...dailyWords.values(),...basics])) persist();
    dayFive.ensureLists();
    if (today()!==dayFive.date) prepare();
  }
  function accuracy(rows) {
    return rows.length ? rows.filter(row => row.result === "correct").length/rows.length : null;
  }
  function poorToday() {
    const score = accuracy(dailyRows("recognition"));
    return score !== null && score < .7;
  }
  function build() {
    const dateNow=today();
    if (dateNow===dayFive.date) {
      return {unit:0,review:[],fresh:dayFive.actions,spell:[],results:{},more:false,legacy:false,cycle:0,skip:false};
    }
    const prior = Object.entries(book.days).filter(([date,plan]) => date < dateNow && Object.keys(plan.results).length)
      .sort(([a],[b]) => b.localeCompare(a));
    const recent = state.attempts.filter(row => row.mode === "recognition" && attemptDay(row) < day() && attemptDay(row) >= day()-7);
    const score = accuracy(recent);
    const backlog=Object.entries(state.cards).filter(([word,card])=>catalog.has(word) && card.due!=null && card.due<=day()).length;
    const pace = recent.length >= 4 && score < .7 ? 3 : recent.length >= 12 && score >= .9 ? 8 : 6;
    const goal = backlog>12 ? 1 : backlog>6 ? 2 : pace;
    const cap = Math.min(goal,newWordLimit);
    const done = new Set(dailyRows("recognition","learn").map(row => row.word));
    const seen = new Set([...state.listPractice.map(row => row.word),...state.attempts.map(row => row.word),
      ...state.lessons.filter(row => !row.pending).map(row => row.word),...Object.keys(state.cards)]);
    const assigned = new Set(Object.values(book.days).flatMap(p=>p.fresh));
    const personal = state.words.map(item => item.word).filter(w => !core.has(w) && (!catalog.has(w) || !assigned.has(w)) && !seen.has(w));
    const candidates = [...catalog.keys()].filter(w => !seen.has(w) && !personal.includes(w) && !core.has(w));
    // A completed older lesson earns the minimum. New material stays available by choice.
    const legacy = own(taskDays,today()) && Object.keys(loadDailyTaskFor(today()).results).length >= 5;
    const available = legacy ? sessionLimit : Math.max(0,sessionLimit-dailyRows("recognition","learn").length);
    const fresh = [...personal.slice(0,2),...candidates,...personal.slice(2)].slice(0,cap);
    const past = new Set(prior.slice(0,2).flatMap(([,plan]) => plan.review));
    const reviewed = new Set(prior.flatMap(([,plan]) => plan.review));
    const knownWords=new Set(state.words.map(item=>item.word));
    const names = [...new Set([...core.keys(),...seen])].filter(w => !done.has(w) && knownWords.has(w) &&
      (!dayFive.actions.includes(w) || dateNow>=dayFive.date || seen.has(w)));
    const weak=new Set(state.attempts.filter(row=>row.mode==="recognition" && attemptDay(row)>=day()-2 &&
      ["wrong","unsure"].includes(row.result)).map(row=>row.word));
    const priority = w => {
      const card = state.cards[w];
      const due = card?.due;
      if (due === null || due > day()) return -1;
      const recentError = weak.has(w);
      return (recentError ? 1000 : 0) + (card ? 120+Math.min(50,day()-due)*8 : 0) +
        (["connect","remove","the","then","install","replace"].includes(w) && !reviewed.has(w) ? 55 : 0) +
        (isDifficult(w) ? 35 : 0) + Math.min(10,errorTotal(w)) + (reviewed.has(w) ? 0 : 15) - (past.has(w) ? 25 : 0);
    };
    const ranked = names.map(w=>[w,priority(w)]).filter(([,p])=>p>=0).sort((a,b)=>b[1]-a[1]);
    const slots=Math.max(0,available-fresh.length);
    const review = ranked.slice(0,slots).map(([w])=>w);
    const unseen=ranked.find(([w])=>core.has(w) && !seen.has(w) && !reviewed.has(w));
    if (unseen && slots>4 && !review.includes(unseen[0])) review[slots-1]=unseen[0];
    const known=new Set([...state.attempts.filter(r=>r.mode==="recognition" && !r.error && r.result!=="unsure" ||
      r.mode==="learn" && r.result==="known"),...state.listPractice.filter(r=>r.result==="known"),
      ...state.lessons.filter(r=>["会","先错后对"].includes(r.recognition))].map(r=>r.word));
    const spell = spellingEntries().filter(row => !row.mastered && (!row.last || row.due <= day()) &&
      (known.has(row.item.word) || row.last) && !review.includes(row.item.word) && !done.has(row.item.word))
      .map(row=>({...row,hard:isDifficult(row.item.word)}))
      .sort((a,b)=>Number(b.group==="weak")-Number(a.group==="weak") || Number(b.hard)-Number(a.hard) ||
        (a.due ?? day()+1)-(b.due ?? day()+1)).slice(0,2).map(row=>row.item.word);
    const unit = prior.length % practiceSets.length;
    return {unit,review,fresh,spell,results:{},more:false,legacy,cycle:Math.floor(prior.length/practiceSets.length),skip:false};
  }
  function prepare() {
    const date = today();
    if (!own(book.days,date)) {
      book.days[date] = build();
      save();
    }
    const plan = book.days[date];
    if (retain(plan.fresh.map(w=>catalog.get(w)))) persist();
    return plan;
  }
  function addList(plan) {
    if (!plan.fresh.length || plan.skip || poorToday()) return;
    const date = today();
    const old = state.studyLists[date] || [];
    if (plan.fresh.every(w=>old.includes(w))) return;
    state.studyLists[date] = [...new Set([...old,...plan.fresh])];
    persist();
  }
  function mergeReaderWords() {
    let rows=[];
    try {rows=JSON.parse(localStorage.getItem("english-reading-companion-v1"))?.words || [];} catch {}
    const names=new Set(state.words.map(item=>item.word));
    const additions=[];
    for (const row of Array.isArray(rows)?rows:[]) {
      const word=row?.word;
      if (typeof word!=="string" || !spelling.test(word) || names.has(word) || typeof row.definition!=="string" || !row.definition.trim()) continue;
      names.add(word);
      // Only the learner-selected word and meaning can enter home sync. Keep the book private.
      additions.push(catalog.get(word) || makeWord([word,row.definition.trim()]));
    }
    if (additions.length) {
      retain(additions);
      if (!persist()) return;
      renderLibrary();
    }
    $("readerImportStatus").textContent=additions.length ?
      "已加 "+additions.length+" 个词，下次排课时选用。" : "暂无可添加的生词。可在「阅读 → 英文伴读」里收藏带释义的新词。";
  }
  function optIn(word,result) {
    const plan = prepare();
    if (!plan.fresh.includes(word) || own(state.cards,word)) return;
    schedule(word,result==="known"?1:0);
  }
  function loadDailyTaskFor(date) {
    try { return JSON.parse(localStorage.getItem("word-studio-task-"+date)) || {results:{}}; }
    catch {return {results:{}};}
  }
  function tasks(plan) {
    const result = [];
    const add = (mode,name="") => result.push({mode,name,id:name ? mode+"-"+name : mode});
    for (const w of plan.review.slice(0,4)) add("review",w);
    for (let n=plan.review.length;n<4;n++) {
      const item=material[((plan.cycle*practiceSets.length+plan.unit)*4+n)%material.length];
      add("context",item.word);
    }
    add("listen");
    for (const w of plan.review.slice(4)) add("review",w);
    if (!plan.skip) for (const w of plan.fresh) add("new",w);
    for (const w of plan.spell) add("spell",w);
    for (const mode of ["read","speak","write"]) add(mode);
    return result;
  }
  function syncToday(plan) {
    // Count work already done in another tab without adding a second attempt.
    const todayRows = dailyRows("recognition","spell","learn");
    const practiced = state.listPractice.filter(row=>attemptDay(row)===day());
    for (const {mode,name,id} of tasks(plan)) {
      if (!name || mode==="context" || plan.results[id]) continue;
      const row = mode==="new" ? practiced.find(r=>r.word===name) || todayRows.find(r=>r.word===name && r.mode==="learn") :
        todayRows.find(r=>r.word===name && r.mode===(mode==="review"?"recognition":"spell"));
      if (row) plan.results[id]={grade:row.result || "done",done:true};
    }
    if (!plan.more && own(taskDays,today()) && Object.keys(loadDailyTaskFor(today()).results).length>=5) plan.legacy=true;
    if (poorToday() && plan.review.every(w=>plan.results["review-"+w]?.done) &&
        !plan.fresh.some(w=>plan.results["new-"+w])) plan.skip=true;
    if (plan.spell.length<2) {
      const existing = new Set(dailyRows("spell").map(r=>r.word));
      for (const w of plan.review) {
        if (plan.spell.length>=2) break;
        if (!plan.spell.includes(w) && !existing.has(w) && plan.results["review-"+w]?.grade==="correct" &&
            !spellingStatus(spellingHistories().get(w)).mastered) plan.spell.push(w);
      }
    }
    save();
  }
  function meter(label,n,total) {
    $("dailyCount").textContent = label;
    const bar = $("dailyProgress");
    bar.hidden=false;
    bar.max=Math.max(1,total);
    bar.value=n;
  }
  function pick(legacy) {
    enabled=!legacy;
    $("courseOverview").hidden=legacy;
    $("courseDetails").hidden=legacy;
    const picker=$("taskPicker");
    $("tomorrowLesson").hidden=legacy || today()>=dayFive.date;
    $("dayFiveStage").hidden=true;
    const choices=taskDates.map(d=>new Option(d===dayFive.date ? "第 5 天 · "+taskLabel(d) : "原任务 · "+taskLabel(d),d));
    if (today()!==dayFive.date) choices.unshift(new Option("今天 · "+taskLabel(today()),"course"));
    picker.replaceChildren(...choices);
    picker.value=legacy ? taskDate : "course";
  }
  function open() {
    if (today()===dayFive.date) return legacy(dayFive.date);
    enabled=true;
    show("task");
  }
  function legacy(date) {
    enabled=false;
    openTask(date);
  }
  function details(title) {
    const el=node("details","","plan-fold");
    el.append(node("summary",title));
    return el;
  }
  function link(label,url) {
    const a=node("a",label);
    a.href=url;
    a.target="_blank";
    a.rel="noopener noreferrer";
    return a;
  }
  function summary(plan,unit) {
    const [,label,minutes]=stage();
    const sum=minutes.reduce((a,b)=>a+b,0);
    const overview=$("courseOverview");
    const line=node("div","","course-line");
    line.append(node("strong","雅思 6.0 · 2028"),node("span",label+" · 建议 "+sum+" 分钟"));
    const info=node("div","","course-intro");
    const words=plan.skip || poorToday() ? [] : plan.fresh;
    const progress=plan.review.filter(w=>plan.results["review-"+w]?.done).length;
    info.append(line,node("p","认读 "+progress+"/"+plan.review.length+"　新词 "+words.length+"　默写最多 2 词　听说读写"));
    if (words.length) {
      const launch=button(words.every(w=>plan.results["new-"+w]?.done)?"再学一遍":"先学新词",()=>{ selectedList=null; show("learn"); },"direct-learn");
      info.append(node("p",words.join("  ·  "),"plan-words"),launch);
    }
    else info.append(node("p",plan.skip || poorToday() ? "认读低于 70%，先巩固旧词。" :
      "今天以复习和运用为主。可在进度页添加书里的生词。","plan-words"));
    overview.replaceChildren(info);
    const guide=details("今天怎么练 · "+unit.title);
    const ops=[
      "认读优先。遇到不熟的词，读例句，再合上提示回忆。",
      "先正常听两遍，选答案，再看原文慢速跟读。",
      "读任务短文，再读一段设备资料或《乔布斯传》，圈出关键动作。",
      "先自己说，再听示例。把其中一个细节换成自己的经历，重说一遍。",
      "先独立写，再看范例。检查 the 和 then、动词结尾的 s 和词序。"
    ];
    minutes.forEach((value,i)=>{
      const row=node("p","");
      row.append(node("strong",["词汇","听力","阅读","口语","写作"][i]+" "+value+" 分钟　"),ops[i]);
      guide.append(row);
    });
    guide.append(node("p",stage()[3],"hint"),button("读英文书或 TXT",()=>{show("reading");selectReading(true);},"soft"));
    const track=details("2028 学习安排与每月自测");
    track.append(node("p","词汇每天从 6 个新词起步，按近 7 天认读结果和到期复习量调至 1 至 8 个。当日认读不足 70% 暂停新词。"),
      node("p","现有 "+material.length+" 个扩展词和 "+practiceSets.length+" 组短练习。练完后轮换复练。每周从英文书或设备资料补词，在「进度」里加入伴读生词。"));
    for (const [month,name,values,goal] of stages) {
      track.append(node("h3",month+" 起 · "+name+" · "+values.reduce((a,b)=>a+b,0)+" 分钟"),node("p",goal));
    }
    track.append(node("p","每月用官方样题检查一次。听读核对答案，口语和写作请老师按评分标准反馈。做题数不折算成雅思分数。"),
      link("雅思官方样题（联网）","https://ielts.org/take-a-test/preparation-resources/sample-test-questions"),
      button("记录模考四项成绩",()=>{show("library");$("mockRecord").open=true;$("courseReport").scrollIntoView({block:"center"});},"soft"));
    const previous=details("之前的任务");
    for (const date of taskDates.filter(date=>date<=today())) {
      const count=Object.keys(loadDailyTaskFor(date).results).length;
      previous.append(button(taskLabel(date)+" · 已做 "+count+" 题",()=>legacy(date)));
    }
    $("courseDetails").replaceChildren(guide,track,previous);
  }
  function audio(text,label="听发音") {
    const row=node("div","","actions course-audio");
    row.append(button(label,()=>speak(text),"soft"),button("慢速",()=>speak(text,true)));
    return row;
  }
  function questionChoices(item) {
    const list=choicesFor(item);
    const targets=(contrasts[item.word]||[]).map(w=>w==="ear" ? "耳朵" : lookup(w).meaning);
    return shuffle([...new Set([item.meaning,...targets,...list])].slice(0,4));
  }
  function lesson(plan) {
    const base=practiceSets[plan.unit];
    if (!plan.cycle) return base;
    // Revisit the longer passage with fresh listening, speaking and writing prompts.
    const word=[...plan.fresh,...plan.review].find(w=>catalog.has(w));
    const pos=word ? material.findIndex(x=>x.word===word) : (plan.cycle*practiceSets.length+plan.unit)%material.length;
    const target=material[pos];
    const other=n=>material[(pos+n)%material.length].translation;
    return {...base,title:base.title+" · 复练",listen:target.example,lq:"听到的句子是什么意思？",
      la:[target.translation,other(1),other(2)],speak:base.speak+" 再用 "+target.word+" 另说一句。",
      write:base.write+" 再用 "+target.word+" 写一个自己的例子。"};
  }
  function render() {
    const plan=prepare();
    const unit=lesson(plan);
    const date=today();
    syncToday(plan);
    pick(false);
    $("dailyTitle").textContent="今日任务";
    summary(plan,unit);
    const root=$("dailyCard");
    root.replaceChildren();
    const list=tasks(plan);
    const minimum=Math.min(5,list.length);
    const hasCredit=plan.legacy && !plan.more;
    const next=list.findIndex(t=>!plan.results[t.id]?.done);
    const done=list.filter(t=>plan.results[t.id]?.done).length;
    const baseDone=list.slice(0,minimum).filter(t=>plan.results[t.id]?.done).length;
    if (next<0 || hasCredit || (baseDone===minimum && !plan.more)) {
      meter(next<0 ? "今日完成" : "保底已完成",1,1);
      const grades=Object.values(plan.results).filter(r=>r.done && ["correct","wrong","unsure","near"].includes(r.grade));
      root.append(node("h3",next<0 ? "今天已完成" : hasCredit ? "原任务已完成保底" : "今天已完成 · 保底 "+minimum+" 题"));
      if (grades.length) root.append(node("p","已核对 "+grades.length+" 题 · 答对 "+grades.filter(r=>r.grade==="correct").length+
        " 题 · 拼写差一点 "+grades.filter(r=>r.grade==="near").length+" 题"));
      if (next>=0) {
        root.append(node("p","可以在这里结束。剩余 "+(list.length-done)+" 项自选。","hint"),
          button("继续今天的练习",()=>{plan.more=true;save();render();},"primary"));
      } else {
        root.append(node("p","今天学过的新词 "+plan.fresh.filter(w=>plan.results["new-"+w]?.done).length+" 个 · 明天按实际记录安排。","hint"));
      }
      return;
    }
    const baseline=next<minimum && !plan.legacy;
    const count=baseline ? baseDone : plan.legacy ? done : done-baseDone;
    const total=baseline ? minimum : plan.legacy ? list.length : list.length-minimum;
    meter((baseline?"保底 ":"选做 ")+(count+1)+" / "+total,count,total);
    const {id,name,mode}=list[next];
    const item=mode==="context" ? catalog.get(name) : name ? lookup(name) : null;
    const stored=plan.results[id];
    const caption={review:"认读",context:"读句子选意思",new:"学新词",spell:"无提示默写",listen:"听力",read:"阅读",speak:"开口说",write:"动笔写"};
    root.append(node("p",caption[mode]+(name ? "" : " · "+unit.title),"course-mode"));
    function freshPage(){
      if (today()===date && book.days[date]===plan) return true;
      render();
      return false;
    }
    function complete(grade,answer="") {
      if (!freshPage()) return;
      plan.results[id]={grade,answer,done:true};
      save();
      render();
      $("dailyCard").scrollIntoView({block:"nearest"});
    }
    function gradeChoice(value,correct,assisted=false) {
      if (!freshPage() || plan.results[id]) return;
      let grade=value===null ? "unsure" : value===correct ? "correct" : "wrong";
      if (assisted) grade="aided";
      if (mode==="review") {
        markStudied(name,grade==="wrong");
        schedule(name,nextLevel(previousLevel(state.cards[name]),grade));
        state.attempts.push({word:name,entered:value ?? "不确定",at:new Date().toISOString(),mode:"recognition",
          error:grade==="wrong"?"认读错误":null,studyDay:day(),result:grade});
        persist();
      }
      plan.results[id]={grade,answer:value??"不确定",done:false};
      save();
      render();
    }
    function options(answers,correct,help=()=>false) {
      const grid=node("div","","recognition-options");
      for (const answer of answers) grid.append(button(answer,()=>gradeChoice(answer,correct,help())));
      grid.append(button("不确定",()=>gradeChoice(null,correct,help()),"soft"));
      root.append(grid);
    }
    function entry(placeholder,submit,label,copy=false) {
      const form=node("form","",copy ? "spell-correction" : "");
      const input=spellingInput(copy ? "dailyCopy" : "dailyAnswer",placeholder);
      const check=node("button",label,"primary");
      check.type="submit";
      const row=node("div","","spell-actions");
      if (!copy) row.append(button("不会",()=>submit(null)));
      row.append(check);
      if (copy) form.append(input,check);
      else form.append(input,row);
      form.addEventListener("submit",e=>{
        e.preventDefault();
        if (!input.value.trim()) return;
        if (copy && normalize(input.value)!==name) {
          input.setCustomValidity("照上面的单词再写一次。");
          input.reportValidity();
          return;
        }
        submit(normalize(input.value));
      });
      root.append(form);
    }
    if (stored) {
      const feedback=node("div","","feedback"+(stored.grade==="wrong" ? " wrong" : ""));
      const label={correct:"答对了",near:"意思对、拼写待改进",wrong:"正确答案",unsure:"再看一遍",aided:"看过原文 · 本题跟练",model:"对照示例"};
      feedback.append(node("strong",label[stored.grade] || "参考"));
      if (item) {
        feedback.append(node("span",wordLabel(name)+" · "+item.meaning+"  "+item.ipa));
        if (dayFive.tips[name] || prompts[name]) feedback.append(node("span",dayFive.tips[name] || prompts[name]));
        if (item.chunks) feedback.append(node("span",spellingBreakdown(item)));
        if (item.example) feedback.append(node("span",item.example),node("span",item.translation));
        root.append(feedback,audio(name,"听单词"));
        if (item.example) root.append(audio(item.example,"听例句"));
      } else {
        if (mode==="listen") feedback.append(node("span",unit.listen),node("span",unit.la[0]));
        if (mode==="read") feedback.append(node("span",unit.ra[0]));
        if (mode==="speak") feedback.append(node("span",unit.model));
        if (mode==="write") {
          if (stored.answer) feedback.append(node("span","你的句子　"+stored.answer));
          feedback.append(node("span",unit.sample));
        }
        root.append(feedback);
        if (mode==="listen" || mode==="speak") root.append(audio(mode==="listen" ? unit.listen : unit.model,"听示例"));
      }
      if (mode==="new") {
        const actions=node("div","","actions controls");
        function remember(result) {
          if (!freshPage()) return;
          if (!own(state.cards,name)) schedule(name,result==="known" ? 1 : 0);
          if (!state.listPractice.some(r=>r.date===date && r.word===name && r.round===1 && !r.regular)) {
            state.listPractice.push({date,word:name,round:1,result,at:new Date().toISOString()});
          }
          persist();
          complete(result);
        }
        actions.append(button("还不熟",()=>remember("unsure")),button("记住了",()=>remember("known"),"primary"));
        root.append(actions);
      } else if (mode==="spell" && stored.grade!=="correct") {
        root.append(node("p","照着写一遍　"+(spellingBreakdown(item)||wordLabel(name)),"meaning"));
        entry("照着拼写一遍",()=>complete(stored.grade,stored.answer),"确认",true);
      } else {
        const proceed=button(mode==="speak" ? "已开口跟练" : mode==="write" ? "我已核对" : "下一题",()=>complete(stored.grade,stored.answer),"primary");
        root.append(proceed);
      }
      return;
    }
    if (mode==="context") {
      const i=material.findIndex(row=>row.word===name);
      const row=material[i];
      root.append(node("h3",row.example),audio(row.example,"听例句"));
      options(shuffle([row.translation,material[(i+1)%material.length].translation,material[(i+2)%material.length].translation]),row.translation);
    } else if (mode==="review" || mode==="new") {
      if (mode==="new") addList(plan);
      const heading=node("h3",wordLabel(name),"word");
      heading.lang="en";
      root.append(heading,audio(name,"听单词"),node("p","选择中文意思","hint"));
      options(questionChoices(item),item.meaning);
    } else if (mode==="spell") {
      root.append(node("h3",item.meaning),audio(name));
      entry("独立写出英文",answer=>{
        if (!freshPage() || plan.results[id]) return;
        const last=spellingStatus(spellingHistories().get(name)).last;
        const row=last?.studyDay===day() && !last.reported ? last : saveSpelling(item,answer,{last});
        plan.results[id]={grade:row.result,answer:answer||"",done:false};
        save();
        render();
      },"检查答案");
    } else if (mode==="listen") {
      root.append(node("h3",unit.lq),audio(unit.listen,"播放听力"));
      const reveal=details("听不清，查看原文");
      reveal.append(node("p",unit.listen));
      let helped=false;
      reveal.addEventListener("toggle",()=>{if(reveal.open) helped=true;});
      root.append(reveal);
      options(shuffle([...unit.la]),unit.la[0],()=>helped || reveal.open);
    } else if (mode==="read") {
      root.append(readingWithGlosses(unit.read),node("h3",unit.rq));
      options(shuffle([...unit.ra]),unit.ra[0]);
    } else {
      const speaking=mode==="speak";
      root.append(node("h3",speaking ? unit.speak : unit.write));
      if (plan.cycle) root.append(node("p","复练 · 换一个场景，再补充一个原因或例子。","hint"));
      const field=node("textarea","");
      if (!speaking) {
        field.rows=4;
        field.lang="en";
        field.maxLength=3000;
        field.placeholder="先试着写一句英文";
        field.value=plan.draft || "";
        field.addEventListener("input",()=>{plan.draft=field.value;save();});
        root.append(field);
      }
      root.append(node("p",speaking ? "先用英语说一遍。这里不录音，之后听示例跟读。" : "对照范例自己修改，不自动打分。","hint"),
        button(speaking ? "我说过了，看示例" : "对照参考写法",()=>{
          if (!freshPage()) return;
          plan.results[id]={grade:"model",answer:field.value.trim(),done:false};
          delete plan.draft;
          save();render();
        },"primary"));
    }
  }
  function report() {
    const host=$("courseReport");
    const dates=Object.keys(book.days).filter(date=>Object.values(book.days[date].results).some(row=>row.done)).sort();
    const n=material.filter(row=>learned(row.word) || state.listPractice.some(r=>r.word===row.word)).length;
    host.replaceChildren(node("h3","雅思 6.0 · 2028"),node("p","计划实际练习 "+dates.length+" 天 · 扩展词已学 "+n+" / "+material.length));
    const recent=details("最近 7 天的练习");
    for (const date of dates.slice().reverse().filter(date=>indexOfDay(date)>=day()-6)) {
      const p=book.days[date];
      const completed=Object.keys(p.results).filter(id=>p.results[id].done);
      recent.append(node("p",date+" · "+practiceSets[p.unit].title+" · 完成 "+completed.length+" 项"));
      if (p.results.write?.answer) recent.append(node("p",p.results.write.answer,"hint"));
    }
    if (recent.childElementCount===1) recent.append(node("p","还没有完成的计划题。"));
    const mock=details("记录每月模考成绩");
    mock.id="mockRecord";
    mock.append(node("p","填实际模考分数。写作和口语可请老师评分。每月保留最近一次。","hint"));
    const month=today().slice(0,7);
    const form=node("form","","mock-form");
    const scores=["听力","阅读","写作","口语"].map((name,i)=>{
      const label=node("label",name);
      const input=node("input","");
      Object.assign(input,{type:"number",min:"0",max:"9",step:"0.5",required:true,inputMode:"decimal"});
      input.value=book.mocks[month]?.[i] ?? "";
      label.append(input);form.append(label);
      return input;
    });
    const submit=node("button","保存 "+month+" 模考","primary");
    submit.type="submit";form.append(submit);
    form.addEventListener("submit",e=>{
      e.preventDefault();
      book.mocks[month]=scores.map(field=>field.valueAsNumber);
      save();report();$("mockRecord").open=true;
    });
    mock.append(form,link("官方成绩说明（联网）","https://ielts.org/take-a-test/your-results/ielts-scoring-in-detail"));
    for (const date of Object.keys(book.mocks).sort().reverse()) {
      const values=book.mocks[date];
      const avg=Math.round(values.reduce((a,b)=>a+b,0)/2)/2;
      const lowest=["听力","阅读","写作","口语"].filter((_,i)=>values[i]===Math.min(...values));
      mock.append(node("p",date+" · 模考总分 "+avg.toFixed(1)+" · 听读写说 "+values.join(" / ")));
      if (lowest.length<4) mock.append(node("p","优先加练"+lowest.join("、")+"。","hint"));
    }
    const insert=button("加入伴读生词",mergeReaderWords,"soft");
    const note=node("p","只加入单词和释义，原文保留在伴读里。","hint");
    note.id="readerImportStatus";
    note.setAttribute("role","status");
    host.append(recent,mock,insert,note);
  }
  function validateBook(data) {
    if (!data || !data.days || !data.mocks || Array.isArray(data.days) || Array.isArray(data.mocks)) throw Error("计划备份格式错误。");
    const output=initialBook();
    const invalid=()=>{throw Error("计划日期或内容无效。");};
    for (const [date,p] of Object.entries(data.days)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(indexOfDay(date)) ||
          !p || !Number.isInteger(p.unit) || !practiceSets[p.unit] || !p.results ||
          ![p.review,p.fresh,p.spell].every(list=>Array.isArray(list) && list.length<=15 && list.every(w=>typeof w==="string" && spelling.test(w)))) invalid();
      const saved={unit:p.unit,review:p.review,fresh:p.fresh,spell:p.spell,legacy:!!p.legacy,
        more:!!p.more,skip:!!p.skip,cycle:Number.isInteger(p.cycle)?p.cycle:0,results:{}};
      if (typeof p.draft==="string") saved.draft=p.draft.slice(0,3000);
      const ids=new Set(tasks({...saved,skip:false}).map(t=>t.id));
      for (const [id,r] of Object.entries(p.results)) {
        if (!ids.has(id) || !r || typeof r.grade!=="string" || typeof r.done!=="boolean") invalid();
        saved.results[id]={grade:r.grade,done:r.done,answer:typeof r.answer==="string"?r.answer.slice(0,3000):""};
      }
      output.days[date]=saved;
    }
    for (const [date,values] of Object.entries(data.mocks)) {
      if (!/^\d{4}-\d{2}$/.test(date) || !Array.isArray(values) || values.length!==4 ||
          !values.every(n=>n>=0 && n<=9 && Number.isInteger(n*2) && typeof n==="number")) invalid();
      output.mocks[date]=values;
    }
    return output;
  }
  function merge(data) {
    if (!data) return;
    for (const [date,p] of Object.entries(data.days)) {
      const existing=book.days[date];
      if (!existing || !Object.keys(existing.results).length && !existing.draft) book.days[date]=p;
      else if (existing.unit===p.unit) {
        for (const {id} of tasks(existing)) {
          if (p.results[id] && !existing.results[id]?.done) existing.results[id]=p.results[id];
        }
        existing.more ||= p.more;
      }
    }
    book.mocks={...data.mocks,...book.mocks};
    save();
  }
  return {init,open,legacy,pick,render,report,prepare,addList,optIn,poorToday,validateBook,merge,catalog,contrasts,
    get active(){return enabled;},get backup(){return book;}};
})();
