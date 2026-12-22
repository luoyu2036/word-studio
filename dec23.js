"use strict";

// Dated teaching materials only. Results stay on the device and private LAN.
const assignedVocabulary = [
  ["new","新的","/njuː/","n + ew","The filter is new.","过滤器是新的。"],
  ["old","旧的","/əʊld/","o + ld","The old filter is here.","旧过滤器在这里。"],
  ["big","大的","/bɪɡ/","b + ig","This machine is big.","这台机器很大。"],
  ["small","小的","/smɔːl/","sm + all","The part is small.","这个零件很小。"],
  ["good","好的","/ɡʊd/","g + oo + d","The wire is good.","这根电线是好的。"],
  ["bad","坏的","/bæd/","b + ad","The sensor is bad.","传感器坏了。"],
  ["hot","热的","/hɒt/","h + ot","The water is hot.","水很热。"],
  ["cold","冷的","/kəʊld/","c + old","The water is cold.","水很冷。"],
  ["water","水","/ˈwɔːtə/","wa + ter","The water is here.","水在这里。"],
  ["air","空气","/eə/","ai + r","The air is cold.","空气很冷。"],
  ["oil","油","/ɔɪl/","oi + l","Check the oil.","检查油液。"],
  ["gas","气体；燃气","/ɡæs/","g + as","Turn off the gas.","关掉燃气。"],
  ["wire","电线","/waɪə/","w + ire","Check the wire.","检查电线。"],
  ["tool","工具","/tuːl/","t + oo + l","I need a tool.","我需要一个工具。"],
  ["part","零件；部分","/pɑːt/","p + art","Replace the part.","更换零件。"],
  ["size","尺寸；大小","/saɪz/","s + ize","Check the size.","检查尺寸。"],
  ["time","时间","/taɪm/","t + ime","We need time.","我们需要时间。"],
  ["day","天；白天","/deɪ/","d + ay","I work every day.","我每天工作。"],
  ["night","夜晚","/naɪt/","n + ight","They work at night.","他们在夜里工作。"],
  ["week","星期；周","/wiːk/","w + ee + k","Check it every week.","每周检查一次。"]
];
const assignedLists = {
  "2026-12-21":"new old big small good bad hot cold".split(" "),
  "2026-12-24":"water air oil gas wire tool".split(" "),
  "2026-12-25":"part size time day night week".split(" ")
};
function todaysWords(date) {
  return date < "2026-12-24" ? [] : (assignedLists[date] || []).slice(0,6);
}
const reviewDate = "2026-12-23";
const filterLesson = {
  questions:[
    ["spell","they"],["spell","that"],["spell","right"],["pick","here"],["pick","take"],
    ..."there here push pull take put hold".split(" ").map(w=>["spell",w]),
    ..."here there they push pull take put hold".split(" ").map(w=>["pick",w]),
    ["sentence",0],["sentence",1],["sentence",2],["reading",0],["reading",1]
  ],
  choices:{
    here:["这里","here","there","the"],there:["那里","here","there","that"],
    they:["他们","they","the","then"],push:["推","push","pull","put"],
    pull:["拉","push","pull","take"],take:["拿、取","take","put","pull"],
    put:["放","put","take","push"],hold:["握住、拿着","hold","old","cold"]
  },
  sentences:[["推门。","Push the door."],["把传感器放在那里。","Put the sensor there."],["他们拿过滤器。","They take the filter."]],
  passage:"The old filter is here. The new filter is there.\nTake the old filter. Put it here.\nTake the new filter. Put it there.\nThey push the door. We pull the door.",
  reading:[["旧过滤器在哪里？","这里","那里"],["新过滤器放到了哪里？","那里","这里"]]
};
for (const word of "the then ten here there they that push pull take put one two three five close change right good wait connect eat drink read remove".split(" ")) dayFive.focus.add(word);
Object.assign(dayFive.tips,{
  two:"t + wo，记住 w 在中间。",they:"they 是他们，there 是那里。",that:"that 是那个，they 是他们。",
  take:"take 是拿，t 在前。put 是放，t 在后。",put:"put 是放，t 在后。take 是拿，t 在前。",
  pull:"pull 拉，push 推。",good:"g + oo + d，中间两个 o。",right:"r + ight，注意 i 后面是 g。"
});
Object.assign(dayFive.chunks,{two:"t + wo",wait:"wa + it"});
function ensureAssigned() {
  const today=dateLabel(day());
  const known=new Set(state.words.map(w=>w.word));
  let changed=false;
  for (const [date,list] of Object.entries(assignedLists)) {
    if (date>today) continue;
    for (const name of list) if (!known.has(name)) {
      state.words.push(makeWord(assignedVocabulary.find(row=>row[0]===name)));
      known.add(name);
      changed=true;
    }
    const old=state.studyLists[date] || [];
    if (!list.every(w=>old.includes(w))) {
      state.studyLists[date]=[...new Set([...list,...old])];
      changed=true;
    }
  }
  return changed;
}

// The full history remains in backups. Only studied or assigned words enter practice.
const suppliedWords=new Set(("use open stop check help need work start make change try fix machine wait ask look say go eat drink sleep read replace adjust connect install come give find keep reset remove door sensor broken again light power close on off filter the").split(" ").concat(...Object.values(dayFive.groups),...Object.values(assignedLists)));
// Manual additions after the cleanup can remain in the library, never in the daily queue.
const additionsKey="t-library-additions";
const explicitWords=new Set();
try {
  for (const w of JSON.parse(localStorage.getItem(additionsKey) || "[]")) explicitWords.add(w);
} catch {}
function keepAdditions(items) {
  for (const item of items) explicitWords.add(item.word);
  try { localStorage.setItem(additionsKey,JSON.stringify([...explicitWords])); } catch {}
}
function activeVocabulary(data) {
  const names=new Set([...suppliedWords,...explicitWords,...Object.keys(data.cards)]);
  for (const rows of [data.attempts,data.listPractice,data.spellPractice,data.lessons]) {
    for (const r of rows) if (!r.pending || r.variants?.length) names.add(r.word);
  }
  for (const [w,meta] of Object.entries(data.learning)) {
    if (meta.last_studied_at || meta.error_count) names.add(w);
  }
  const keep=row=>names.has(row.word);
  data.words=data.words.filter(keep);
  data.lessons=data.lessons.filter(keep);
  for (const w of Object.keys(data.learning)) if (!names.has(w)) delete data.learning[w];
  for (const [date,words] of Object.entries(data.studyLists)) {
    const kept=words.filter(w=>names.has(w));
    if (kept.length) data.studyLists[date]=kept;
    else delete data.studyLists[date];
  }
  return data;
}
function inWorkbook({word}) {
  return !Object.entries(assignedLists).some(([date,words])=>date>dateLabel(day()) && words.includes(word)) || learned(word);
}
