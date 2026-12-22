"use strict";

const $ = id => document.getElementById(id);
const storageKey = "word-studio-v1";

const lessonFormat = "word-studio-lesson-v1";
const seed = [
  ["use", "使用", "/juːz/", "u·se", "I use a tool.", "我用一个工具。"],
  ["open", "打开", "/ˈəʊpən/", "o·pen", "Open the door.", "打开门。"],
  ["stop", "停止", "/stɒp/", "st·op", "Stop the machine.", "停下机器。"],
  ["check", "检查", "/tʃek/", "ch·e·ck", "Check the power.", "检查电源。"],
  ["help", "帮助", "/help/", "he·lp", "Can you help me?", "你能帮我吗？"],
  ["need", "需要", "/niːd/", "n·ee·d", "I need help.", "我需要帮助。"],
  ["work", "工作；运转", "/wɜːk/", "w·or·k", "The machine does not work.", "机器不运转了。"],
  ["start", "开始；启动", "/stɑːt/", "st·art", "Start the machine.", "启动机器。"],
  ["make", "制作", "/meɪk/", "m·a·ke", "Make a plan.", "做个计划。"],
  ["change", "改变；更换", "/tʃeɪndʒ/", "ch·a·nge", "Change the part.", "更换零件。"],
  ["try", "尝试", "/traɪ/", "t·ry", "Try again.", "再试一次。"],
  ["fix", "修理", "/fɪks/", "f·ix", "Fix the problem.", "解决问题。"],
  ["machine", "机器", "/məˈʃiːn/", "ma·chine", "Change the machine to work faster.", "更换机器，让它运转更快。"]
];
const spelling = /^[a-z]+(?:['-][a-z]+)*$/;
const errorLabels = ["漏字母", "顺序换了", "拼成别的词", "其他拼写错误"];
const makeWord = ([word, meaning, ipa = "", chunks = "", example = "", translation = ""]) => ({word, meaning, ipa, chunks, example, translation});
const focusWords = new Set(["help","change","start","try",...dayFive.focus]);
const wordLabel = word => word==="i" ? "I" : word;
const initial = () => ({
  words:seed.map(makeWord),
  cards:{},
  attempts:[], lessons:[], learning:{}, accent:"en-US", studyLists:{}, listPractice:[], spellGoal:null, spellPractice:[]
});
const normalize = text => text.trim().normalize("NFKC").toLowerCase().replace(/’/g, "'");
let state = initial();
let protectUnreadableProgress = false;
let page = "learn";
let learnIndex = 0;

let activeDue = null;
const own = (object, name) => Object.hasOwn(object, name);

function day(date = new Date()) {
  return Date.UTC(date.getFullYear(), date.getMonth(), date.getDate()) / 86400000;
}
function dateLabel(serial) { return new Date(serial * 86400000).toISOString().slice(0,10); }
function node(tag, text, className) {
  const element = document.createElement(tag);
  element.textContent = text;
  if (className) element.className = className;
  return element;
}
function button(text, click, className) {
  const element = node("button", text, className);
  element.type = "button";
  element.addEventListener("click", click);
  return element;
}
function message(id, text) {
  $(id).textContent = text;
  $(id).hidden = !text;
}
function persist() {
  if (protectUnreadableProgress) {
    message("storage","原进度暂时无法读取，已保留原数据。请先导出本次进度。");
    return false;
  }
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    $("storage").hidden = true;
    return true;
  } catch {
    $("storage").hidden = false;
    return false;
  }
}
function mergeStudyLists(previous, incoming) {
  const lists = {...previous};
  for (const [date,words] of Object.entries(incoming)) {
    lists[date] = [...new Set([...(lists[date] || []), ...words])];
  }
  return lists;
}
function validateLists({studyLists = {},listPractice = []},names) {
  function validDate(date) {
    return /^\d{4}-\d{2}-\d{2}$/.test(date) && Number.isFinite(Date.parse(date)) &&
      dateLabel(Date.parse(date)/86400000) === date;
  }
  if (!studyLists || typeof studyLists !== "object" || Array.isArray(studyLists) || !Array.isArray(listPractice)) {
    throw Error("词单格式有误。");
  }
  for (const [date,words] of Object.entries(studyLists)) {
    if (!validDate(date) || !Array.isArray(words) || !words.length || words.some(word => !names.has(word))) {
      throw Error("词单日期或单词有误。");
    }
  }
  const records = listPractice.map(({date,round,word,at,result,regular = false,finished = false}) => {
    if (!validDate(date) || !Number.isInteger(round) || round < 1 || round > 999999 ||
        !names.has(word) || typeof at !== "string" || !Number.isFinite(Date.parse(at)) ||
        !["known","unsure"].includes(result) || typeof regular !== "boolean" || typeof finished !== "boolean") {
      throw Error("词单练习记录有误。");
    }
    return {date,round,word,at,result,...(regular ? {regular} : {}),...(finished ? {finished} : {})};
  });
  return {studyLists:mergeStudyLists({},studyLists),listPractice:records};
}
function validateSpellPractice(rows = [],names) {
  if (!Array.isArray(rows)) throw Error("默写加练记录有误。");
  return rows.map(({word,studyDay,round,at,entered,result}) => {
    if (!names.has(word) || !Number.isInteger(studyDay) || studyDay < 0 || studyDay > 999999 ||
        !Number.isInteger(round) || round < 1 || round > 999999 ||
        typeof at !== "string" || !Number.isFinite(Date.parse(at)) ||
        typeof entered !== "string" || !entered.trim() || entered.length > 1000 ||
        !["correct","near","wrong","unsure"].includes(result)) throw Error("默写加练记录有误。");
    return {word,studyDay,round,at,entered,result};
  });
}
function validateSpellGoal(goal) {
  if (goal == null) return null;
  if (!Number.isInteger(goal.day) || goal.day < 0 || goal.day > 999999 ||
      !Number.isInteger(goal.count) || goal.count < 1 || goal.count > 9999 ||
      typeof goal.at !== "string" || !Number.isFinite(Date.parse(goal.at))) {
    throw Error("默写目标格式有误。");
  }
  return {day:goal.day,count:goal.count,at:goal.at};
}
function latestSpellGoal(current,incoming) {
  if (!incoming) return current;
  return !current || Date.parse(incoming.at) > Date.parse(current.at) ? incoming : current;
}
function validate(payload) {
  if (payload?.format !== storageKey) throw Error("请选择本练习册导出的 JSON 备份。");
  const {words, cards, attempts, lessons = [], accent} = payload.data || {};
  if (!Array.isArray(words) || !words.length || !Array.isArray(attempts) ||
      !cards || typeof cards !== "object" || Array.isArray(cards) || !["en-US","en-GB"].includes(accent)) {
    throw Error("备份缺少词库或进度。");
  }
  const names = new Set();
  const cleanWords = words.map(item => {
    if (!item || ["word","meaning","ipa","chunks","example"].some(field => typeof item[field] !== "string") ||
        !spelling.test(item.word) || !item.meaning.trim() || names.has(item.word)) throw Error("备份中有无效或重复的词条。");
    names.add(item.word);
    return makeWord([item.word,item.meaning,item.ipa,item.chunks,item.example,typeof item.translation === "string" ? item.translation : ""]);
  });
  const cleanCards = Object.fromEntries(Object.entries(cards).map(([name, card]) => {
    const completed = card?.scheme === 2 ? 7 : 4;
    if (!names.has(name) || !Number.isInteger(card?.stage) || card.stage < 0 || card.stage > completed ||
        !(card.stage === completed ? card.due === null : Number.isInteger(card.due) && card.due >= 0 && card.due < 1000000)) {
      throw Error("备份中有无效的复习记录。");
    }
    return [name, {stage:card.stage,due:card.due,...(card.scheme === 2 ? {scheme:2} : {})}];
  }));
  const cleanAttempts = attempts.map(item => {
    if (!item || !names.has(item.word) || !["spell","review","recognition","learn"].includes(item.mode) ||
        typeof item.entered !== "string" || !item.entered.trim() || typeof item.at !== "string" ||
        !Number.isFinite(Date.parse(item.at)) || (item.error !== null && ![...errorLabels,"认读错误"].includes(item.error)) ||
        (item.near && (item.mode !== "spell" || item.error !== null))) {
      throw Error("备份中有无效的默写记录。");
    }
    const {word, entered, at, mode, error} = item;
    const entry = {word,entered,at,mode,error,...(item.near === true ? {near:true} : {})};
    if (Number.isInteger(item.studyDay) && item.studyDay >= 0) {
      entry.studyDay = item.studyDay;
      entry.result = item.result;
      if (mode === "spell") {
        entry.level = item.level;
        entry.nextDue = item.nextDue;
      }
    }
    return entry;
  });
  const cleanLessons = validateLessons(lessons);
  if (cleanLessons.some(item => !names.has(item.word))) throw Error("学习记录关联的词条不存在。");
  const learning = Object.fromEntries(Object.entries(payload.data.learning || {}).filter(([word,item]) =>
    names.has(word) && typeof item?.last_studied_at === "string" &&
    (!item.last_studied_at || Number.isFinite(Date.parse(item.last_studied_at))) &&
    Number.isInteger(item.error_count) && item.error_count >= 0
  ).map(([word,item]) => [word,{last_studied_at:item.last_studied_at,error_count:item.error_count}]));
  return activeVocabulary({words:cleanWords,cards:cleanCards,attempts:cleanAttempts,lessons:cleanLessons,learning,accent,
    ...validateLists(payload.data,names),spellGoal:validateSpellGoal(payload.data.spellGoal),
    spellPractice:validateSpellPractice(payload.data.spellPractice,names)});
}
function validateLessons(rows) {
  if (!Array.isArray(rows)) throw Error("学习记录格式有误。");
  return rows.map(row => {
    const {word,meaning,date,due,recognition,spellingResult,variants,note,difficult,confuses = []} = row || {};
    if (typeof word !== "string" || !spelling.test(word) ||
        ![meaning,date,recognition,spellingResult,note].every(value => typeof value === "string") ||
        !meaning.trim() || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) ||
        !Number.isInteger(due) || due <= Date.parse(date) / 86400000 || due >= 1000000 ||
        typeof difficult !== "boolean" || !Array.isArray(variants) || !Array.isArray(confuses) ||
        ![...variants,...confuses].every(value => typeof value === "string" && spelling.test(value))) {
      throw Error("学习记录有无效词条或日期。");
    }
    const edits = {};
    for (const field of ["meaning","chunks","example"]) {
      const value = row.edits?.[field];
      if (value !== undefined) {
        if (typeof value !== "string" || !value.trim()) throw Error("词条更新格式有误。");
        edits[field] = value;
      }
    }
    if (row.passage !== undefined && (typeof row.passage !== "string" || row.passage.length > 4000)) throw Error("短文格式有误。");
    if (row.reviewToday !== undefined && typeof row.reviewToday !== "boolean") throw Error("复习日期格式有误。");
    if (row.priority !== undefined && (!Number.isInteger(row.priority) || row.priority < 1 || row.priority > 5)) throw Error("复习优先级格式有误。");
    if (row.pending !== undefined && typeof row.pending !== "boolean") throw Error("待学状态格式有误。");
    if (row.readingStatus !== undefined && (typeof row.readingStatus !== "string" || row.readingStatus.length > 200)) throw Error("阅读状态格式有误。");
    return {word,meaning,date,due,recognition,spellingResult,variants,note,difficult,confuses,
      ...(Object.keys(edits).length ? {edits} : {}),...(row.passage ? {passage:row.passage} : {}),
      ...(row.reviewToday ? {reviewToday:true} : {}),...(row.priority ? {priority:row.priority} : {}),
      ...(row.pending ? {pending:true} : {}),...(row.readingStatus ? {readingStatus:row.readingStatus} : {})};
  });
}

function mergeImport(payload) {
  if (payload?.format !== lessonFormat && payload?.format !== storageKey) {
    throw Error("请选择t的备份或学习记录 JSON。");
  }
  let incoming;
  let lessonOnly = false;
  if (payload.format === lessonFormat) {
    const lessons = validateLessons(payload.lessons);
    if (!lessons.length || new Set(lessons.map(row => row.word+" "+row.date)).size !== lessons.length) throw Error("导入文件没有词条或有重复词条。");
    const studyLists = {};
    for (const row of lessons) {
      if (!row.pending) (studyLists[row.date] ??= []).push(row.word);
    }
    incoming = {words:[...new Map(lessons.map(row => [row.word,makeWord([row.word,row.meaning])])).values()],
      cards:{}, attempts:[], lessons,studyLists,listPractice:[]};
    lessonOnly = true;
  } else {
    incoming = validate(payload);
  }
  const words = new Map(state.words.map(item => [item.word,item]));
  const cards = Object.fromEntries(Object.entries(state.cards));
  const attempts = state.attempts.slice();
  const lessons = state.lessons.slice();
  let added = 0;
  for (const item of incoming.words) {
    const incomingStamp=Date.parse(incoming.learning?.[item.word]?.last_studied_at)||0;
    const existingStamp=Date.parse(state.learning[item.word]?.last_studied_at)||0;
    const newer=incomingStamp>existingStamp;
    if (!words.has(item.word)) {
      words.set(item.word,item);
      added++;
    } else if (!lessonOnly) {
      const old = words.get(item.word);
      words.set(item.word,Object.fromEntries(Object.entries(old).map(([key,value]) => [key,newer ? item[key]||value : value||item[key]])));
    }
    if ((!own(cards,item.word) || newer) && own(incoming.cards,item.word)) {
      Object.defineProperty(cards,item.word,{value:incoming.cards[item.word],enumerable:true,writable:true,configurable:true});
    }
  }
  const occurrence = new Map();
  for (const item of attempts) {
    const key = JSON.stringify(item);
    occurrence.set(key,(occurrence.get(key) || 0) + 1);
  }
  for (const item of incoming.attempts) {
    const key = JSON.stringify(item);
    if (occurrence.get(key)) occurrence.set(key,occurrence.get(key) - 1);
    else attempts.push(item);
  }
  const present = new Set(lessons.map(item => JSON.stringify(item)));
  for (const row of incoming.lessons) {
    const key = JSON.stringify(row);
    if (present.has(key)) continue;
    const alreadyScheduled = lessons.some(item => item.word === row.word && item.date >= row.date);
    lessons.push(row);
    present.add(key);
    if (lessonOnly && !row.pending && !alreadyScheduled && (row.reviewToday || !row.edits || !own(cards,row.word))) {
      const existing = own(cards,row.word) ? cards[row.word] : null;
      const stage = existing?.due !== null ? existing?.stage || 0 : 0;
      const due = row.reviewToday ? Date.parse(row.date + "T00:00:00Z") / 86400000 : row.due;
      Object.defineProperty(cards,row.word,{value:{stage,due,...(existing?.scheme === 2 ? {scheme:2} : {})},
        enumerable:true,writable:true,configurable:true});
    }
  }
  const learning = {...state.learning};
  for (const [word,meta] of Object.entries(incoming.learning || {})) {
    const existing = own(learning,word) ? learning[word] : null;
    Object.defineProperty(learning,word,{value:{
      last_studied_at: Date.parse(meta.last_studied_at) > (Date.parse(existing?.last_studied_at) || 0)
        ? meta.last_studied_at : existing?.last_studied_at || "",
      error_count: Math.max(existing?.error_count || 0,meta.error_count)
    },enumerable:true,writable:true,configurable:true});
  }
  const studyLists = mergeStudyLists(state.studyLists,incoming.studyLists);
  function mergePractice(previous,added = []) {
    return [...new Map([...previous,...added].map(row => [JSON.stringify(row),row])).values()];
  }
  state = {...state,words:[...words.values()],cards,attempts,lessons,learning,studyLists,
    listPractice:mergePractice(state.listPractice,incoming.listPractice),
    spellPractice:mergePractice(state.spellPractice,incoming.spellPractice),
    spellGoal:latestSpellGoal(state.spellGoal,incoming.spellGoal)};
  return {added,merged:incoming.words.length - added};
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) {
    const original=JSON.parse(saved);
    state=validate({format:storageKey,data:original});
    if (original.words.length>state.words.length) {
      if (!localStorage.getItem("t-before-cleanup-1223")) localStorage.setItem("t-before-cleanup-1223",saved);
      persist();
    }
  }
  else persist();
} catch {
  protectUnreadableProgress = true;
  $("storage").hidden = false;
}
let playingAudio;
let courseAudioURL;
function speak(text, slow = false) {
  playingAudio?.pause();
  if (courseAudioURL) {
    URL.revokeObjectURL(courseAudioURL);
    courseAudioURL=null;
  }
  const synth = window.speechSynthesis;
  synth?.cancel();
  const localVoices = (synth?.getVoices() || []).filter(voice => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
  const exact = localVoices.find(voice => voice.lang.replace("_","-").toLowerCase() === state.accent.toLowerCase());
  const builtIn = audioClips.get(text);
  const voice = exact || localVoices[0];
  if ((!exact || !navigator.onLine) && playCourseAudio(text,slow)) return;
  if (builtIn && (!exact || !navigator.onLine)) {
    playBundled(builtIn,slow);
    return;
  }
  if (!voice || !("SpeechSynthesisUtterance" in window)) {
    if (playCourseAudio(text,slow)) return;
    if (!synth) message("speechStatus","当前浏览器不支持朗读。");
    else message("speechStatus","没有可用的离线英语语音。请安装设备的英语语音后重试。");
    return;
  }
  message("speechStatus",exact ? "" : "所选口音未安装，正在使用设备上的其他英语语音。");
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.voice = voice;
  utterance.lang = voice.lang;
  utterance.rate = slow ? 0.65 : 1;
  utterance.onerror = event => {
    if (["canceled","interrupted"].includes(event.error)) return;
    if (playCourseAudio(text,slow)) return;
    if (builtIn) {
      playBundled(builtIn,slow);
    } else {
      message("speechStatus","朗读未成功。请检查系统英语语音和媒体音量。");
    }
  };
  synth.speak(utterance);
}
function playCourseAudio(text,slow) {
  const blob=typeof courseAudio==="function" && courseAudio(text);
  if (!blob) return false;
  courseAudioURL=URL.createObjectURL(blob);
  const player=new Audio(courseAudioURL);
  if (slow) player.defaultPlaybackRate=player.playbackRate=.72;
  playingAudio=player;
  message("speechStatus",state.accent==="en-GB"?"离线录音使用美音。":"");
  player.play().catch(()=>{
    if (playingAudio===player) message("speechStatus","请检查媒体音量，重新点播放。");
  });
  return true;
}
function playBundled(clip,slow) {
  const audio = new Audio("./audio/" + clip.file + (slow && clip.slowFile ? "-slow" : "") + ".wav");
  if (slow && !clip.slowFile) audio.defaultPlaybackRate = audio.playbackRate = .72;
  playingAudio = audio;
  message("speechStatus",state.accent === "en-GB" ? "离线录音使用美音。" : "");
  audio.play().catch(() => {
    if (playingAudio === audio) message("speechStatus","音频未能播放，请检查媒体音量和离线下载状态。");
  });
}
function markStudied(word, error = false) {
  const existing = own(state.learning,word) ? state.learning[word] : null;
  const count = existing?.error_count ?? state.attempts.filter(item => item.word === word && item.error).length;
  Object.defineProperty(state.learning,word,{value:{last_studied_at:new Date().toISOString(),
    error_count:count + (error ? 1 : 0)},enumerable:true,writable:true,configurable:true});
}
function classify(answer, target) {
  if (answer === target) return null;
  if (answer.length < target.length) {
    let found = 0;
    for (const letter of target) if (letter === answer[found]) found++;
    if (found === answer.length) return "漏字母";
  }
  if (answer.length === target.length && [...answer].sort().join("") === [...target].sort().join("")) return "顺序换了";
  if (state.words.some(item => item.word === answer)) return "拼成别的词";
  return "其他拼写错误";
}
function oneSpellingEdit(answer, target) {
  if (!spelling.test(answer) || answer === target || Math.abs(answer.length-target.length) > 1) return false;
  if (answer.length===target.length && [...answer].sort().join("")===[...target].sort().join("")) return true;
  let index = 0;
  while (index < Math.min(answer.length,target.length) && answer[index] === target[index]) index++;
  if (answer.length !== target.length) {
    const [shorter,longer] = answer.length < target.length ? [answer,target] : [target,answer];
    return shorter.slice(index) === longer.slice(index + 1);
  }
  return answer.slice(index+1) === target.slice(index+1) ||
    (answer[index] === target[index+1] && answer[index+1] === target[index] && answer.slice(index+2) === target.slice(index+2));
}
function shuffle(items) {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
function show(tab) {
  if (page !== tab) window.scrollTo(0,0);
  page = tab;
  message("speechStatus","");
  message("appStatus","");
  for (const control of document.querySelectorAll("[data-tab]")) {
    const active = control.dataset.tab === tab;
    $(control.dataset.tab).hidden = !active;
    if (active) control.setAttribute("aria-current","page");
    else control.removeAttribute("aria-current");
  }
  refreshBadge();
  if (tab === "learn") renderLearn();
  if (tab === "spell") {
    setGoalOpen(false);
    refreshSpelling(!$("spellCopy"));
    const field = $("spellAnswer") || $("spellCopy");
    if (navigator.userActivation?.isActive || !window.matchMedia("(pointer: coarse)").matches) {
      field?.focus({preventScroll:true});
    }
  }
  if (tab === "review") renderRecognition();
  renderSunday();
  if (tab === "library") renderLibrary();
  if (tab === "reading") renderReading();
  if (tab === "task") renderDailyTask();
}
const equipmentExamples = new Map([
  ["adjust",["/əˈdʒʌst/","ad·just","Adjust the sensor.","调整传感器。"]],
  ["again",["/əˈɡen/","a·gain","Start again.","重新开始。"]],
  ["ask",["/ɑːsk/","a·sk","Ask for help.","请求帮助。"]],
  ["broken",["/ˈbrəʊkən/","bro·ken","The door is broken.","门坏了。"]],
  ["close",["/kləʊz/","clos·e","Close the door.","关上门。"]],
  ["come",["/kʌm/","co·me","Come and look.","过来看看。"]],
  ["drink",["/drɪŋk/","dr·ink","Drink some water.","喝点水。"]],
  ["eat",["/iːt/","e·at","I eat at home.","我在家吃饭。"]],
  ["find",["/faɪnd/","f·ind","Find the problem.","找到问题。"]],
  ["give",["/ɡɪv/","gi·ve","Give me the tool.","把工具给我。"]],
  ["go",["/ɡəʊ/","g·o","Go to the door.","走到门口去。"]],
  ["keep",["/kiːp/","k·ee·p","Keep the sensor clean.","保持传感器清洁。"]],
  ["light",["/laɪt/","l·ight","Check the light.","检查指示灯。"]],
  ["look",["/lʊk/","l·oo·k","Look at the light.","看一看指示灯。"]],
  ["on",["/ɒn/","o·n","The power is on.","电源已接通。"]],
  ["power",["/ˈpaʊə/","pow·er","Check the power.","检查电源。"]],
  ["read",["/riːd/","r·ea·d","Read the instructions.","阅读说明书。"]],
  ["remove",["/rɪˈmuːv/","re·move","Remove the filter.","取下过滤器。"]],
  ["reset",["/ˌriːˈset/","re·set","Reset the machine.","将机器复位。"]],
  ["say",["/seɪ/","s·ay","Say it again.","再说一遍。"]],
  ["sleep",["/sliːp/","sl·ee·p","I need to sleep.","我需要睡觉。"]],
  ["wait",["/weɪt/","wa·it","Wait for the light.","等指示灯亮。"]],
  ["connect",["/kəˈnekt/","con·nect","Connect the power.","接通电源。"]],
  ["install",["/ɪnˈstɔːl/","in·stall","Install the sensor.","安装传感器。"]],
  ["replace",["/rɪˈpleɪs/","re·place","Replace the sensor.","更换传感器。"]],
  ["machine",["/məˈʃiːn/","ma·chin·e","Stop the machine.","停下机器。"]],
  ["door",["/dɔː/","do·or","Open the door.","打开门。"]],
  ["check",["/tʃek/","ch·eck","Check the sensor.","检查传感器。"]],
  ["sensor",["/ˈsensə/","sens·or","The sensor is broken.","传感器坏了。"]],
  ["hot",["/hɒt/","h·ot","The machine is hot.","机器很烫。"]],
  ["clean",["/kliːn/","cl·ean","Clean the sensor.","清洁传感器。"]],
  ["filter",["/ˈfɪltə/","fil·ter","Replace the filter.","更换过滤器。"]],
  ["then",["/ðen/","th·en","Then start the machine.","然后启动机器。"]]
]);
const audioClips = new Map();
for (const [word,,,,example] of seed) {
  audioClips.set(word,{file:word,slowFile:true});
  audioClips.set(example,{file:word+"-example",slowFile:true});
}
for (const [word,[,,example]] of equipmentExamples) {
  if (!audioClips.has(word)) audioClips.set(word,{file:word});
  audioClips.set(example,{file:word+"-context"});
}
function displayWord(item) {
  const word = {...item};
  const history = state.lessons.filter(row => row.word === item.word && row.edits)
    .sort((a,b) => a.date.localeCompare(b.date));
  for (const {edits} of history) Object.assign(word,edits);
  if (word.example !== item.example) word.translation = "";
  const lesson=assignedVocabulary.find(row=>row[0]===word.word);
  if (lesson) {
    word.ipa ||= lesson[2];
    word.chunks ||= lesson[3];
    word.example ||= lesson[4];
    if (word.example===lesson[4]) word.translation ||= lesson[5];
  }
  if (equipmentExamples.has(word.word)) {
    const [ipa,chunks,example,translation] = equipmentExamples.get(word.word);
    word.ipa ||= ipa;
    word.chunks ||= chunks;
    word.example ||= example;
    if (word.example === example) word.translation ||= translation;
  }
  if (dailyWords.has(word.word)) {
    const extra = dailyWords.get(word.word);
    word.ipa ||= extra.ipa;
    word.chunks ||= extra.chunks;
    word.example ||= extra.example;
    if (word.example === extra.example) word.translation ||= extra.translation;
  }
  if (["in","it","or"].includes(word.word)) word.chunks = "";
  if (word.word === "start") word.chunks = "star + t";
  if (dayFive.actions.includes(word.word) && !history.some(row=>row.date>dayFive.date)) {
    Object.assign(word,dayFive.vocab.get(word.word));
  }
  if (dayFive.chunks[word.word]) word.chunks=dayFive.chunks[word.word];
  return word;
}
function spellingBreakdown(item) {
  if (!item.chunks) return "";
  return wordLabel(item.word) + " = " + item.chunks.replace(/\s*[·+]\s*/g," + ");
}
function selectReading(book) {
  const reader = $("bookReader");
  if (!reader) return;
  if (book && !reader.hasAttribute("src")) reader.src = "./reader.html";
  reader.hidden = !book;
  $("readingPassages").hidden = book;
  $("showPassages").setAttribute("aria-pressed",String(!book));
  $("showBook").setAttribute("aria-pressed",String(book));
}
function renderReading() {
  const root = $("readingPassages");
  const passages = new Map();
  for (const row of state.lessons) if (row.passage) passages.set(row.passage,row.readingStatus || "");
  root.replaceChildren(node("p","点带下划线的词，查看中文和发音。","description"));
  for (const date of taskDates) {
    const {passage,hint} = taskDays[date];
    if (!passage) continue;
    passages.delete(passage);
    const article = node("article","","card");
    article.append(node("h3",taskLabel(date)+"短文"));
    if (hint) article.append(node("p",hint,"hint"));
    article.append(readingWithGlosses(passage));
    if (date===dayFive.date || date===reviewDate) {
      article.append(button("听短文",()=>speak(passage),"soft"),button("慢速",()=>speak(passage,true)));
    }
    article.append(button("进入这天的任务",() => course.legacy(date),"soft"));
    root.append(article);
  }
  for (const [text,status] of passages) {
    const article = node("article","","card");
    if (status) article.append(node("p",status,"hint"));
    article.append(readingWithGlosses(text));
    root.append(article);
  }
}
function readingWithGlosses(text) {
    const words = new Map([...course.catalog,...dailyFallback,...dailyWords,...state.words.map(item => [item.word,item])]);
    const content = node("div","");
    const passage = node("p","","reading-passage");
    passage.lang = "en";
    const definition = node("div","","reading-definition");
    definition.setAttribute("aria-live","polite");
    let selected;
    for (const part of text.split(/([a-z]+(?:['’-][a-z]+)*)/i)) {
      const item = words.get(normalize(part));
      if (!item) {
        passage.append(part);
        continue;
      }
      const link = button(part,() => {
        selected?.removeAttribute("aria-pressed");
        definition.replaceChildren();
        if (selected === link) {
          selected = null;
          return;
        }
        selected = link;
        link.setAttribute("aria-pressed","true");
        const word = displayWord(item);
        definition.append(node("strong",wordLabel(word.word)+" · "+word.meaning));
        if (dayFive.tips[word.word]) definition.append(node("p",dayFive.tips[word.word],"hint"));
        if (word.word === "right") definition.append(node("p",dailyTips.right,"hint"));
        if (word.chunks) definition.append(node("p",spellingBreakdown(word),"hint"));
        const audio = node("div","","actions");
        audio.append(button("听单词",() => speak(word.word),"soft"),button("慢速",() => speak(word.word,true)));
        definition.append(audio);
        definition.scrollIntoView({block:"nearest"});
      },"reading-word");
      passage.append(link);
    }
    content.append(passage,definition);
    return content;
}
function renderLibrary() {
  course.report();
  renderFocusRows();
  renderSpellingLibrary();
  $("libraryCount").textContent = state.words.filter(inWorkbook).length + " 个单词";
  const errors = state.attempts.filter(item => item.error);
  const recognition = state.attempts.filter(item => item.mode === "recognition");
  const correct = recognition.filter(item => !item.error && item.result !== "unsure").length;
  $("progressSummary").textContent = "已加入复习 " + Object.keys(state.cards).length + " 词" +
    (recognition.length ? " · 认读答对 " + correct + " / " + recognition.length + " 次" : "");
  const history = $("lessonHistory");
  history.replaceChildren();
  if (!state.lessons.length) history.append(node("p","暂无导入的学习记录。","hint"));
  for (const record of state.lessons.slice().reverse().sort((a,b)=>b.date.localeCompare(a.date))) {
    if (record.pending && (!inWorkbook(record) || learned(record.word))) continue;
    const row = node("div","","error-entry");
    row.append(node("strong",wordLabel(record.word) + " · " + record.meaning + (record.difficult ? " · 难点" : "")),
      node("p",record.date + " · 认读 " + record.recognition + " · 拼写 " + record.spellingResult +
      (record.variants.length ? " · 历史拼法 " + record.variants.join("、") : "") +
      (record.note ? " · " + record.note : ""),"hint"));
    if (record.pending) row.append(node("p",learned(record.word) ? "导入时待学 · 现已学习" : "待学 · 未计入已学词","hint"));
    if (record.edits?.chunks) row.append(node("p","拆分记拼写 · " + record.word + " = " + record.edits.chunks,"hint"));
    history.append(row);
  }
  const container = $("errors");
  container.replaceChildren();
  if (!errors.length) container.append(node("p","暂无错词记录。","hint"));
  for (const item of errors.slice().reverse()) {
    const row = node("div","","error-entry");
    row.append(node("strong",wordLabel(item.word) + " · " + item.error),node("p","输入 " + item.entered + " · " + new Date(item.at).toLocaleString("zh-CN"),"hint"));
    container.append(row);
  }
}
function parsePaste(text) {
  const lines = text.trim().split(/\r?\n/).filter(line => line.trim());
  if (!lines.length) throw Error("请先粘贴至少一个词条。");
  return lines.map((line,index) => {
    const fields = line.split(line.includes("\t") ? "\t" : "|").map(field => field.trim());
    const [word, meaning] = fields;
    fields[0] = normalize(word);
    if (!spelling.test(fields[0]) || !meaning || fields.length > 6) throw Error("第 " + (index + 1) + " 个词条格式有误，请检查英文、中文和分隔符。");
    return makeWord(fields);
  });
}
function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text],{type}));
  const link = node("a","");
  link.href = url;
  link.download = name;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url),30000);
}
function teacherText() {
  const lines = ["t · 学习进度","词库 " + state.words.filter(inWorkbook).length + " 词",""];
  const counts = learningCounts();
  const writing = new Map(spellingEntries().map(entry => [entry.item.word,entry]));
  for (const item of state.words.filter(inWorkbook)) {
    const card = own(state.cards,item.word) ? state.cards[item.word] : null;
    const review = card ? card.due === null ? "已完成复习" : "复习日期 " + dateLabel(card.due) : "未加入复习";
    const entry = writing.get(item.word);
    const status = entry.mastered ? "掌握组" : entry.group ?
      spellingLabels[entry.group]+" · 下次默写 "+dateLabel(entry.due) : "尚未默写";
    lines.push([item.word,item.meaning,review,"学新词累计 " + (counts.get(item.word) || 0) + " 次",status].join("\t"));
  }
  lines.push("","词单学习遍数");
  for (const [date,words] of Object.entries(state.studyLists)) {
    const progress = listProgress(date,words,false);
    lines.push([date,"已完成 " + progress.completed + " 遍",words.join("、")].join("\t"));
  }
  lines.push("","导入的学习记录");
  for (const row of state.lessons.filter(inWorkbook)) lines.push([row.date,row.word,row.meaning,row.recognition,row.spellingResult,
    row.variants.join("、"),row.note, row.difficult ? "难点" : ""].join("\t"));
  lines.push("","默写与复习记录");
  for (const attempt of state.attempts) {
    lines.push([new Date(attempt.at).toLocaleString("zh-CN"),attempt.mode === "recognition" ? "认读" : attempt.mode === "review" ? "复习" : attempt.mode === "learn" ? "学新词" : "默写",attempt.word,attempt.entered,attempt.near ? "意思对、拼写待改进" : attempt.error || (attempt.result === "unsure" ? "不确定" : "正确")].join("\t"));
  }
  if (state.spellPractice.length) {
    const labels = {correct:"写对",near:"差一点",wrong:"写错",unsure:"不会"};
    lines.push("","默写加练（单独统计）");
    for (const row of state.spellPractice) {
      lines.push([dateLabel(row.studyDay),"第 "+row.round+" 轮",row.word,row.entered,labels[row.result]].join("\t"));
    }
  }
  return "\uFEFF" + lines.join("\n");
}
// Mobile browsers may shrink either the layout or just the visible viewport.
function setupWritingView() {
  const viewport = window.visualViewport;
  const compact = window.matchMedia("(max-width: 760px), (max-height: 520px), (pointer: coarse)");
  let restingHeight = window.innerHeight;
  let pending = false;
  function alignInput() {
    pending = false;
    const field = document.activeElement;
    const editing = compact.matches && field?.matches("input:not([type=file]),textarea") && !field.readOnly;
    const height = viewport?.height ?? window.innerHeight;
    if (!editing) restingHeight = window.innerHeight;
    const keyboard = height < restingHeight-80 || height <= 520;
    document.body.classList.toggle("writing",Boolean(editing && keyboard));
    if (!editing) return;
    const top = viewport?.offsetTop ?? 0;
    const bottom = top+height;
    const card = field.closest("#spellCard, #spellSettings, #dailyCard");
    let target = card || field;
    if (target.getBoundingClientRect().height > height-16) target = field.form || field;
    if (target.getBoundingClientRect().height > height-16) target = field;
    const box = target.getBoundingClientRect();
    if (box.top < top+8 || box.bottom > bottom-8) {
      window.scrollBy(0,box.top-top-Math.max(8,Math.min(28,(height-box.height)/2)));
    }
  }
  function queueAlignment() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(alignInput);
  }
  document.addEventListener("focusin",queueAlignment);
  document.addEventListener("focusout",queueAlignment);
  window.addEventListener("resize",queueAlignment);
  viewport?.addEventListener("resize",queueAlignment);
  viewport?.addEventListener("scroll",queueAlignment);
  // Avoid collapsing the keyboard between pressing a control and its click.
  $("spellCard").addEventListener("pointerdown",event => {
    if (event.target.closest("button") && document.activeElement?.matches("#spellAnswer,#spellCopy")) {
      event.preventDefault();
    }
  });
}

document.querySelectorAll("[data-tab]").forEach(control => control.addEventListener("click",() => show(control.dataset.tab)));
setupSpellGoal();
setupWritingView();
taskDate = latestTask();
$("taskPicker").addEventListener("change",event => event.target.value==="course" ? course.open() : course.legacy(event.target.value));
$("tomorrowLesson").addEventListener("click",()=>course.legacy(reviewDate));
$("showPassages")?.addEventListener("click",() => selectReading(false));
$("showBook")?.addEventListener("click",() => selectReading(true));
ensureDailyWords();
if (ensureAssigned()) persist();
course.init();
$("accent").value = state.accent;
$("accent").addEventListener("change",() => {
  state.accent = $("accent").value;
  message("speechStatus","");
  persist();
});
$("speakWord").addEventListener("click",() => speak(state.words[learnIndex].word));
$("slowWord").addEventListener("click",() => speak(state.words[learnIndex].word,true));
$("speakExample").addEventListener("click",() => speak(displayWord(state.words[learnIndex]).example));
$("slowExample").addEventListener("click",() => speak(displayWord(state.words[learnIndex]).example,true));
$("remembered").addEventListener("click",() => finishLearning("known"));
$("unsure").addEventListener("click",() => finishLearning("unsure"));
$("learnSource").addEventListener("change",event => {
  selectedList = event.target.value;
  replay = null;
  revealedWord = "";
  renderLearn();
});
$("addWords").addEventListener("click",() => {
  try {
    const items = parsePaste($("wordPaste").value);
    const known = new Set(state.words.map(item => item.word));
    const additions = items.filter(item => {
      if (known.has(item.word)) return false;
      known.add(item.word);
      return true;
    });
    keepAdditions(additions);
    state.words.push(...additions);
    persist();
    $("wordPaste").value = "";
    message("pasteStatus","添加 " + additions.length + " 词，跳过 " + (items.length - additions.length) + " 个重复词。");
    renderLibrary();
  } catch (error) {
    message("pasteStatus",error.message);
  }
});
$("exportJson").addEventListener("click",() => download("t备份.json",JSON.stringify({format:storageKey,data:state,course:course.backup},null,2),"application/json"));
$("exportText").addEventListener("click",() => download("单词学习进度.txt",teacherText(),"text/plain;charset=utf-8"));
$("importJson").addEventListener("click",() => $("importFile").click());
$("importFile").addEventListener("change",async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const text = new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    const incoming = JSON.parse(text);
    const courseData = incoming.course ? course.validateBook(incoming.course) : null;
    const result = mergeImport(incoming);
    course.merge(courseData);
    const saved = persist();
    show("library");
    message("appStatus",saved ? "导入成功 · 新增 " + result.added + " 词 · 合并 " + result.merged + " 词。" :
      "已合并到当前页面，本地保存失败。请立即导出 JSON 备份。");
  } catch (error) {
    message("appStatus","导入失败。"+(error instanceof SyntaxError ? "请检查 JSON 文件。" : error.message));
  }
});
let workbookDay=day();
document.addEventListener("visibilitychange",() => {
  if (document.hidden) return;
  if (workbookDay!==day()) {
    workbookDay=day();
    dayFive.ensureLists();
    if (ensureAssigned()) persist();
    if (page==="task" && !$("dailyAnswer")?.value && !$("dailyCopy")?.value) course.open();
  }
  refreshBadge();
  if (page === "learn" && learnDay !== day()) renderLearn();
  if (page === "spell") refreshSpelling(!spellView);
  if (page === "review" && !activeDue && queue().length) renderRecognition();
  renderSunday();
});
if ("serviceWorker" in navigator && isSecureContext) {
  // Let an active learner finish their answer before switching to a new version.
  if (navigator.serviceWorker.controller) {
    navigator.serviceWorker.addEventListener("controllerchange",() => {
      $("offlineStatus").replaceChildren("新版已就绪 ",button("刷新使用",() => location.reload(),"soft"));
      $("offlineStatus").hidden = false;
    });
  }
  message("offlineStatus","正在下载离线课程…");
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    message("offlineStatus","已准备好离线使用");
  }).catch(() => message("offlineStatus","离线下载未完成，请联网刷新重试。"));
}
function openWorkbookPage() {
  const date = location.hash.slice(6);
  const unified = location.pathname.endsWith("/spell.html");
  if (location.hash.startsWith("#task-") && own(taskDays,date)) course.legacy(date);
  else if (location.hash === "#spell") show("spell");
  else if (location.hash === "#reader" && $("bookReader")) {
    show("reading");
    selectReading(true);
  } else if (unified) course.open();
  else show(unified ? "spell" : "review");
  // Preserve the local sync service's pairing fragment on its own origin.
  if (unified && location.hash) history.replaceState(null,"",location.pathname);
}
window.addEventListener("hashchange",openWorkbookPage);
openWorkbookPage();


