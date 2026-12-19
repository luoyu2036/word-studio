"use strict";

// Dated course content only. No personal answers or mistake history are shipped.
const dayFive = (() => {
  const date = "2026-12-19";
  const vocab = new Map(dec19Vocabulary.map(([word,meaning,ipa,chunks,example,translation])=>
    [word,{word,meaning,ipa,chunks,example,translation}]));
  const groups = {
    "2026-12-15":"not in it then right now and or".split(" "),
    "2026-12-16":"this that here there what where who how".split(" "),
    "2026-12-17":"one two three four five ten first last".split(" "),
    "2026-12-18":"i you he she we they my your".split(" "),
    [date]:"take put get turn move push pull hold".split(" ")
  };
  const actions = groups[date];
  const focus = new Set("the then ten here there where one two three five close change first she we they my that what who connect eat drink read remove".split(" "));
  const contrasts = {the:["这个","然后","十"],ten:["十","然后","这个"],there:["那里","这里","哪里"]};
  const meaningOptions = {
    remove:["移除","更换","调整","安装"],here:["这里","那里","哪里","什么"],
    four:["四","三","五","十"],there:["那里","这里","哪里","谁"],where:["哪里","这里","那里","怎么、如何"],
    who:["谁","怎么、如何","什么","哪里"],how:["怎么、如何","什么","谁","哪里"],
    my:["我的","我","我们","你的；你们的"],your:["你的；你们的","你；你们","我的","他们"]
  };
  const tips = {
    two:"t + w + o，w 夹在中间。",three:"thr + ee，末尾有两个 e。",one:"o 在前，e 在最后。",
    five:"fi + v + e，词尾保留 e。",first:"先记 fir，再加 st。",four:"four 是四，three 是三。",
    i:"表示“我”时，I 永远大写。",she:"she 是她，he 是他。",he:"he 是他，she 是她。",
    we:"we 是我们，I 是我。",they:"they 是他们，my 是我的。",my:"my 是我的，your 是你的。",
    the:"the 表示特指，then 是然后，ten 是十。",then:"then 是然后，ten 是十。",ten:"ten minutes 是十分钟，then 表示然后。",
    here:"here 这里，there 那里，where 哪里。",there:"there 那里，here 这里，where 哪里。",where:"where 问位置，here 和 there 指位置。",
    that:"that 是那个，this 是这个。",what:"what 问什么，who 问谁。",who:"who 问谁，how 问怎么。",
    turn:"turn on 打开，turn off 关闭。",move:"move 表示移动，re + move 表示移走。",
    push:"push 推，pull 拉。",hold:"hold it 拿着它。"
  };
  const chunks = {the:"t + h + e",then:"the + n",remove:"re + move",change:"c + hang + e",close:"cl + os + e",
    eat:"ea + t",read:"r + ea + d",drink:"dr + ink",connect:"con + nect",we:"w + e",he:"h + e",my:"m + y"};
  const passage = "Take the filter. Put it here.\nTurn the power on. Wait ten minutes.\nPush the door. Pull the door. Hold it.";
  const sentences = [
    ["拿过滤器。","Take the filter."],
    ["他们等十分钟。","They wait ten minutes."],
    ["把传感器放在这里。","Put the sensor here."]
  ];
  const reading = [
    ["要等多久？","十分钟","三分钟","五分钟","一分钟"],
    ["Turn the power on. 是让人做什么？","把电源打开","把电源关掉","检查过滤器","移走传感器"]
  ];
  const questions = [
    ["spell","two"],["spell","she"],["spell","they"],["recognition","here"],["recognition","remove"],
    ...["five","first","we","that","what"].map(w=>["spell",w]),
    ...["four","there","where","who","how","my","your"].map(w=>["recognition",w]),
    ...["the","ten","there"].map(w=>["contrast",w]),
    ["pair","take","put"],["pair","get","turn"],["intro","move"],["pair","push","pull"],["intro","hold"],
    ["sentence",0],["sentence",1],["sentence",2],["reading",0],["reading",1]
  ];
  const lesson={questions,passage,reading,sentences,contrasts,meaningOptions};
  function ensureLists() {
    let changed=false;
    const today=dateLabel(day());
    for (const [date,words] of Object.entries(groups)) {
      if (date>today) continue;
      const prior=state.studyLists[date] || [];
      if (words.every(w=>prior.includes(w))) continue;
      state.studyLists[date]=[...new Set([...prior,...words])];
      changed=true;
    }
    if (changed) persist();
  }
  function advice(index) {
    if (index<5) return "保底 · 做完这 5 题就可以结束";
    if (index<10) return "拼写复习 · 保底已练的词不重复";
    if (index<17) return "认读 · 选出中文意思";
    if (index<20) return "辨析 · 看清相似的词";
    if (index<25) return "动作词 · 先认读，再看例句和练写";
    if (index<28) return "写句子 · 按中文意思写英文";
    return "短文理解 · 点英文单词查意思";
  }
  function cue(word) {
    const entry=vocab.get(word) || dailyWords.get(word) || dailyFallback.get(word);
    const split=chunks[word] || entry?.chunks;
    return split ? wordLabel(word)+" = "+split : wordLabel(word);
  }
  return {date,groups,actions,focus,vocab,tips,chunks,lesson,ensureLists,advice,cue};
})();

function renderFocusRows() {
  const root=$("focusRows");
  const histories=spellingHistories();
  const labels={correct:"写对",near:"意思对、拼写待改进",wrong:"待加强",unsure:"需再练"};
  const children=[node("p","按最近一次结果安排复习。带提示、记法和抄写不计独立首答。","hint")];
  for (const word of dayFive.focus) {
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
