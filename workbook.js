"use strict";
const reviewDate="2026-12-31";
const assignedVocabulary = [
  ["open","打开；开着的","/ˈəʊpən/","o + pen","Open the door.","打开门。"],
  ["keep","保持","/kiːp/","k + ee + p","Keep the door open.","让门保持开着。"],
  ["still","仍然；还","/stɪl/","st + ill","The door is still open.","门仍然开着。"],
  ["ready","准备好的","/ˈredi/","rea + dy","The machine is ready.","机器准备好了。"],
  ["yet","还；尚未","/jet/","y + et","I am not ready yet.","我还没准备好。"],
  ["wait","等待","/weɪt/","wa + it","You need to wait.","你需要等待。"],
  ["until","直到","/ənˈtɪl/","un + til","Wait until I am ready.","等到我准备好。"],
  ["already","已经","/ɔːlˈredi/","al + ready","The door is already open.","门已经开了。"],
  ["again","再次；再一遍","/əˈɡen/","a + gain","I need to check the machine again.","我需要再检查一次机器。"],
  ["first","首先；先","/fɜːst/","f + ir + st","Check the machine first.","先检查机器。"]
];
const assignedNames=assignedVocabulary.map(row=>row[0]);
const assignedLists={[reviewDate]:assignedNames};
const suppliedWords=new Set(assignedNames);
const dailyWords=new Map(assignedVocabulary.map(([word,meaning,ipa,chunks,example,translation])=>
  [word,{word,meaning,ipa,chunks,example,translation}]));
const dailyFallback=new Map(Object.entries({the:"特指这扇门或这台机器",door:"门",is:"是；处于某种状态",machine:"机器",i:"我",am:"是；处于某种状态",not:"不",it:"它",check:"检查",to:"用于动词前",need:"需要",you:"你"}).map(([word,meaning])=>[word,{word,meaning}]));
const dailyTips={
  ready:"rea + dy，注意中间是 ea。",still:"still 表示状态持续，放在 is 后面。",yet:"not … yet 表示还没有，yet 常放在句末。",
  already:"already 表示已经。对比 still 仍然和 not … yet 还没有。",until:"wait until 只用一次 wait。",first:"先做某事，可以把 first 放在句末。"
};
const workbook={
  focus:new Set(["ready","still","yet","already"]),
  tips:dailyTips,
  cue(w){return dailyWords.has(w)?w+" = "+dailyWords.get(w).chunks:w;}
};
const sentencePractice=[["保持门开着。","Keep the door open."],["等到我准备好。","Wait until I am ready."]];
const taskDays={
  [reviewDate]:{
    questions:[...["still","yet","already","keep","until","open","wait","again","first"].map(w=>["recognition",w]),
      ["spell","ready"],["sentence",0],["sentence",1],["reading",0],["reading",1]],
    passage:"The door is still open. Keep it open.\nThe machine is not ready yet.\nWait until the machine is ready. Check it again.",
    reading:[["门现在是什么状态？","仍然开着","已经关上了"],["要等到什么时候？","机器准备好","门关上"]]
  }
};
function todaysWords(date){
  const list=assignedLists[date] || [];
  // Ten already taught words are a review list. New assignments retain the daily limit.
  return date===reviewDate?list:list.slice(0,6);
}
function isCurrentBook(data){
  return assignedNames.every(w=>data.studyLists?.[reviewDate]?.includes(w));
}
function activeVocabulary(data){
  if(isCurrentBook(data)) return data;
  // An old tab or backup may still know the old list. Keep only actual work on today's words.
  const fresh=initial();
  fresh.accent=data.accent;
  fresh.spellGoal=data.spellGoal;
  const cutoff=Date.parse(reviewDate)/86400000;
  for(const key of ["attempts","listPractice","spellPractice"]) {
    fresh[key]=data[key].filter(row=>suppliedWords.has(row.word) && attemptDay(row)>=cutoff &&
      (key!=="listPractice" || row.date>=reviewDate));
  }
  fresh.lessons=data.lessons.filter(r=>suppliedWords.has(r.word) && !r.pending && r.date>=reviewDate);
  return fresh;
}
function inWorkbook(item){return !!item.word;}

function renderFocusRows() {
  const root=$("focusRows");
  const histories=spellingHistories();
  const labels={correct:"写对",near:"意思对、拼写待改进",wrong:"待加强",unsure:"需再练"};
  const children=[node("p","按最近一次结果安排复习。带提示、记法和抄写不计独立首答。","hint")];
  for (const word of workbook.focus) {
    const source=state.words.find(item=>item.word===word);
    if (!source) continue;
    const item=displayWord(source);
    const details=node("details","");
    const latest=spellingStatus(histories.get(word)).last;
    const old=state.lessons.filter(row=>row.word===word && !row.pending);
    const actual=state.attempts.filter(row=>row.word===word);
    const reading=[
      ...old.filter(r=>!["未提供","未测","未学、未测"].includes(r.recognition)).map(r=>[r.date,r.recognition]),
      ...actual.filter(r=>r.mode==="recognition").map(r=>[dateLabel(attemptDay(r)),r.result==="correct"?"会":r.result==="unsure"?"不确定":"需再练"])
    ].sort((a,b)=>a[0].localeCompare(b[0])).at(-1);
    const lastLabel=latest?.reported ? old.filter(r=>r.date===dateLabel(latest.studyDay) && reportedResult(r)).at(-1)?.spellingResult : labels[latest?.result];
    details.append(node("summary",wordLabel(word)+" · "+item.meaning+" · 易错"));
    if (reading) details.append(node("p",reading[0]+" 认读 · "+reading[1],"hint"));
    if (latest) details.append(node("p",dateLabel(latest.studyDay)+" 拼写 · "+lastLabel,"hint"));
    const variants=[
      ...old.filter(row=>row.variants.length).map(r=>[r.date,r.variants.join("、")]),
      ...actual.filter(r=>r.mode==="spell" && r.entered!=="不会" && normalize(r.entered)!==word)
        .map(r=>[dateLabel(attemptDay(r)),r.entered])
    ].sort((a,b)=>b[0].localeCompare(a[0]));
    for (const [date,text] of variants) details.append(node("p",date+" · "+text,"hint"));
    if (item.chunks) details.append(node("p",spellingBreakdown(item)));
    if (dailyTips[word]) details.append(node("p",dailyTips[word],"hint"));
    children.push(details);
  }
  root.replaceChildren(...children);
}
