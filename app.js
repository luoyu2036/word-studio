"use strict";

const $ = id => document.getElementById(id);
const storageKey = "word-studio-v1";
const phases = [1, 3, 7, 14];
const hardPhases = [1, 2, 4, 7];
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
const focusWords = new Set(["help","change","start","try"]);
const initial = () => ({
  words:seed.map(makeWord),
  cards:{},
  attempts:[], lessons:[], accent:"en-US"
});
const normalize = text => text.trim().normalize("NFKC").toLowerCase().replace(/’/g, "'");
let state = initial();
let page = "learn";
let learnIndex = 0;
let spellIndex = 0;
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
  try {
    localStorage.setItem(storageKey, JSON.stringify(state));
    $("storage").hidden = true;
    return true;
  } catch {
    $("storage").hidden = false;
    return false;
  }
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
    if (!names.has(name) || !Number.isInteger(card?.stage) || card.stage < 0 || card.stage > phases.length ||
        !(card.stage === phases.length ? card.due === null : Number.isInteger(card.due) && card.due >= 0 && card.due < 1000000)) {
      throw Error("备份中有无效的复习记录。");
    }
    return [name, {stage:card.stage,due:card.due}];
  }));
  const cleanAttempts = attempts.map(item => {
    if (!item || !names.has(item.word) || !["spell","review","recognition"].includes(item.mode) ||
        typeof item.entered !== "string" || !item.entered.trim() || typeof item.at !== "string" ||
        !Number.isFinite(Date.parse(item.at)) || (item.error !== null && ![...errorLabels,"认读错误"].includes(item.error)) ||
        (item.near && (item.mode !== "spell" || item.error !== null))) {
      throw Error("备份中有无效的默写记录。");
    }
    const {word, entered, at, mode, error} = item;
    return item.near === true ? {word, entered, at, mode, error, near:true} : {word, entered, at, mode, error};
  });
  const cleanLessons = validateLessons(lessons);
  if (cleanLessons.some(item => !names.has(item.word))) throw Error("学习记录关联的词条不存在。");
  return {words:cleanWords,cards:cleanCards,attempts:cleanAttempts,lessons:cleanLessons,accent};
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
    return {word,meaning,date,due,recognition,spellingResult,variants,note,difficult,confuses,
      ...(Object.keys(edits).length ? {edits} : {}),...(row.passage ? {passage:row.passage} : {}),
      ...(row.reviewToday ? {reviewToday:true} : {})};
  });
}

function mergeImport(payload) {
  if (payload?.format !== lessonFormat && payload?.format !== storageKey) {
    throw Error("请选择单词练习册的备份或学习记录 JSON。");
  }
  let incoming;
  let lessonOnly = false;
  if (payload.format === lessonFormat) {
    const lessons = validateLessons(payload.lessons);
    if (!lessons.length || new Set(lessons.map(row => row.word)).size !== lessons.length) throw Error("导入文件没有词条或有重复词条。");
    incoming = {words:lessons.map(row => makeWord([row.word,row.meaning])), cards:{}, attempts:[], lessons};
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
    if (!words.has(item.word)) {
      words.set(item.word,item);
      added++;
    } else if (!lessonOnly) {
      const old = words.get(item.word);
      words.set(item.word,Object.fromEntries(Object.entries(old).map(([key,value]) => [key,value || item[key]])));
    }
    if (!own(cards,item.word) && own(incoming.cards,item.word)) {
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
    if (lessonOnly && !alreadyScheduled && (row.reviewToday || !row.edits || !own(cards,row.word))) {
      const existing = own(cards,row.word) ? cards[row.word] : null;
      const stage = existing?.due !== null ? existing?.stage || 0 : 0;
      Object.defineProperty(cards,row.word,{value:{stage,due:row.reviewToday ? Date.parse(row.date + "T00:00:00Z") / 86400000 : row.due},enumerable:true,writable:true,configurable:true});
    }
  }
  state = {...state,words:[...words.values()],cards,attempts,lessons};
  return {added,merged:incoming.words.length - added};
}

try {
  const saved = localStorage.getItem(storageKey);
  if (saved) state = validate({format:storageKey,data:JSON.parse(saved)});
  else persist();
} catch {
  $("storage").hidden = false;
}
let playingAudio;
function speak(text, slow = false) {
  playingAudio?.pause();
  const synth = window.speechSynthesis;
  synth?.cancel();
  const localVoices = (synth?.getVoices() || []).filter(voice => voice.localService && /^en(?:[-_]|$)/i.test(voice.lang));
  const exact = localVoices.find(voice => voice.lang.replace("_","-").toLowerCase() === state.accent.toLowerCase());
  const builtIn = seed.find(item => item[0] === text || item[4] === text);
  const voice = exact || localVoices[0];
  if (builtIn && (!exact || !navigator.onLine)) {
    playBundled(builtIn[0],builtIn[4] === text,slow);
    return;
  }
  if (!voice || !("SpeechSynthesisUtterance" in window)) {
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
    if (builtIn) {
      playBundled(builtIn[0],builtIn[4] === text,slow);
    } else {
      message("speechStatus","朗读未成功。请检查系统英语语音和媒体音量。");
    }
  };
  synth.speak(utterance);
}
function playBundled(word, example, slow) {
  const audio = new Audio("./audio/" + word + (example ? "-example" : "") + (slow ? "-slow" : "") + ".wav");
  playingAudio = audio;
  message("speechStatus",state.accent === "en-GB" ? "离线录音使用美音。" : "");
  audio.play().catch(() => {
    if (playingAudio === audio) message("speechStatus","音频未能播放，请检查媒体音量和离线下载状态。");
  });
}
function isDifficult(word) {
  return focusWords.has(word) || state.lessons.some(item => item.word === word && item.difficult);
}
function queue() {
  const today = day();
  return state.words.filter(({word}) => own(state.cards,word) && state.cards[word].due !== null && state.cards[word].due <= today)
    .sort((a,b) => Number(isDifficult(b.word)) - Number(isDifficult(a.word)) || state.cards[a.word].due - state.cards[b.word].due);
}
function schedule(word, stage) {
  state.cards[word] = {stage,due:stage === phases.length ? null : day() + (isDifficult(word) ? hardPhases : phases)[stage]};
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
  let index = 0;
  while (index < Math.min(answer.length,target.length) && answer[index] === target[index]) index++;
  if (answer.length !== target.length) {
    const [shorter,longer] = answer.length < target.length ? [answer,target] : [target,answer];
    return shorter.slice(index) === longer.slice(index + 1);
  }
  return answer.slice(index+1) === target.slice(index+1) ||
    (answer[index] === target[index+1] && answer[index+1] === target[index] && answer.slice(index+2) === target.slice(index+2));
}
function recordSpelling(item, answer) {
  const near = oneSpellingEdit(answer,item.word);
  const error = near ? null : classify(answer,item.word);
  state.attempts.push({word:item.word,entered:answer,at:new Date().toISOString(),mode:"spell",error,...(near ? {near:true} : {})});
  persist();
  return {error,near};
}
function shuffle(items) {
  const result = [...items];
  for (let i=result.length-1;i>0;i--) {
    const j=Math.floor(Math.random()*(i+1));
    [result[i],result[j]]=[result[j],result[i]];
  }
  return result;
}
function renderRecognition(practice = false, index = 0) {
  const due = queue();
  const words = (practice ? state.words : due).map(displayWord);
  const item = words[index];
  activeDue = !practice ? item?.word : null;
  const root = $("reviewCard");
  root.replaceChildren();
  $("reviewCount").textContent = practice ? "自由练习" : "待复习 " + due.length;
  if (!item) {
    const future = Object.values(state.cards).map(card => card.due).filter(value => value !== null).sort((a,b) => a-b)[0];
    root.append(node("p",future === undefined ? "今天没有待复习单词。" : "下次复习 " + dateLabel(future) + "。"),
      button("现在练认读",() => renderRecognition(true),"primary"));
    return;
  }
  const word = node("h3",item.word,"word");
  word.lang = "en";
  const metadata = state.lessons.filter(row => row.word === item.word);
  const synonyms = new Set([item.meaning,...metadata.map(row => row.meaning)].flatMap(text => text.split(/[；;、/]/).map(part => part.trim())));
  const otherWords = shuffle(state.words.map(displayWord).filter(other => other.word !== item.word &&
    !other.meaning.split(/[；;、/]/).some(part => synonyms.has(part.trim()))));
  const confused = new Set(metadata.flatMap(row => row.confuses));
  otherWords.sort((left,right) => Number(confused.has(right.word)) - Number(confused.has(left.word)));
  const choices = shuffle([item.meaning,...[...new Set(otherWords.map(other => other.meaning))].slice(0,3)]);
  const answers = node("div","","recognition-options");
  const feedback = node("p","","feedback");
  feedback.setAttribute("role","status");
  feedback.hidden = true;
  const next = button("下一题",() => {
    renderRecognition(practice,practice ? (index + 1) % words.length : 0);
    root.querySelector(".recognition-options button")?.focus();
  },"primary");
  next.hidden = true;
  const grade = entered => {
    if (!feedback.hidden) return;
    const correct = entered === item.meaning;
    state.attempts.push({word:item.word,entered,at:new Date().toISOString(),mode:"recognition",error:correct ? null : "认读错误"});
    if (!practice) schedule(item.word,correct ? state.cards[item.word].stage + 1 : 0);
    persist();
    refreshBadge();
    for (const control of answers.querySelectorAll("button")) control.disabled = true;
    feedback.classList.toggle("wrong",!correct);
    feedback.textContent = (correct ? "认读正确。" : "正确意思是「" + item.meaning + "」。") +
      (practice ? "" : state.cards[item.word].due === null ? " 这轮复习已完成。" : " 下次复习 " + dateLabel(state.cards[item.word].due) + "。");
    feedback.hidden = false;
    next.hidden = false;
    next.focus();
  };
  for (const choice of choices) answers.append(button(choice,() => grade(choice)));
  answers.append(button("不确定",() => grade("不确定")));
  if (isDifficult(item.word)) root.append(node("p","难点词","hint"));
  root.append(word,button("🔊 听发音",() => speak(item.word),"soft"),node("p","选择正确的中文意思","hint"),answers,feedback,next);
}
function refreshBadge() {
  const count = queue().length;
  $("dueCount").textContent = count;
  $("dueCount").hidden = count === 0;
}
function show(tab) {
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
  if (tab === "spell") renderQuestion();
  if (tab === "review") renderRecognition();
  if (tab === "library") renderLibrary();
}
function displayWord(item) {
  const word = {...item};
  const history = state.lessons.filter(row => row.word === item.word && row.edits)
    .sort((a,b) => a.date.localeCompare(b.date));
  for (const {edits} of history) Object.assign(word,edits);
  if (word.example !== item.example) word.translation = "";
  return word;
}
function spellingBreakdown(item) {
  if (!item.chunks) return "";
  return item.word + " = " + item.chunks.replace(/\s*[·+]\s*/g," + ");
}
function renderLearn() {
  const item = displayWord(state.words[learnIndex]);
  $("learnCount").textContent = (learnIndex + 1) + " / " + state.words.length;
  for (const field of ["word","ipa","chunks","meaning","example","translation"]) $(field).textContent = item[field];
  $("exampleBlock").hidden = !item.example;
  $("previous").disabled = learnIndex === 0;
  $("translation").hidden = !item.translation;
  const breakdown = spellingBreakdown(item);
  $("spellingBreakdown").textContent = breakdown;
  $("spellingBreakdownRow").hidden = !breakdown;
}
function renderQuestion() {
  const mode = "spell";
  const item = displayWord(state.words[spellIndex]);
  const root = $("spellCard");
  root.replaceChildren();
  $("spellCount").textContent = (spellIndex + 1) + " / " + state.words.length;
  const prompt = node("p",item.meaning,"meaning");
  const listen = button("🔊 听发音", () => speak(item.word), "soft");
  const form = node("form","");
  const label = node("label","输入对应的英文");
  label.htmlFor = mode + "Answer";
  const input = node("input","");
  input.type = "text";
  input.id = label.htmlFor;
  input.required = true;
  input.autocomplete = "off";
  input.autocapitalize = "none";
  input.spellcheck = false;
  input.setAttribute("autocorrect","off");
  input.lang = "en";
  const submit = node("button","检查答案","primary");
  submit.type = "submit";
  const feedback = node("p","","feedback");
  feedback.setAttribute("role","status");
  feedback.hidden = true;
  const next = button("下一题", () => {
    spellIndex = (spellIndex + 1) % state.words.length;
    message("speechStatus","");
    renderQuestion();
    root.querySelector("input")?.focus();
  },"primary");
  next.hidden = true;
  form.addEventListener("submit", event => {
    event.preventDefault();
    if (submit.disabled) return;
    const answer = normalize(input.value);
    if (!answer) {
      feedback.hidden = false;
      feedback.textContent = "请输入英文。";
      return;
    }
    const {error,near} = recordSpelling(item,answer);
    feedback.hidden = false;
    feedback.classList.toggle("wrong",Boolean(error));
    feedback.textContent = near ? "意思对、拼写待改进。正确拼写是 " + item.word + "。" :
      error ? "拼写待练习 · " + error + "。正确拼写是 " + item.word + "。" : "拼写正确！";
    input.readOnly = true;
    submit.disabled = true;
    submit.hidden = true;
    next.hidden = false;
    next.focus();
  });
  form.append(label,input,submit,feedback,next);
  root.append(prompt,listen,form);
}
function renderLibrary() {
  $("libraryCount").textContent = state.words.length + " 个单词";
  const errors = state.attempts.filter(item => item.error);
  const correct = state.attempts.length - errors.length;
  $("progressSummary").textContent = "已加入复习 " + Object.keys(state.cards).length + " 词 · 答对 " + correct + " 次 · 答错 " + errors.length + " 次";
  const passages = [...new Set(state.lessons.map(row => row.passage).filter(Boolean))];
  $("readingCard").hidden = !passages.length;
  $("readingPassages").replaceChildren(...passages.map(text => node("p",text,"reading-passage")));
  const history = $("lessonHistory");
  history.replaceChildren();
  if (!state.lessons.length) history.append(node("p","暂无导入的学习记录。","hint"));
  for (const record of state.lessons.slice().reverse()) {
    const row = node("div","","error-entry");
    row.append(node("strong",record.word + " · " + record.meaning + (record.difficult ? " · 难点" : "")),
      node("p",record.date + " · 认读 " + record.recognition + " · 拼写 " + record.spellingResult +
      (record.variants.length ? " · 历史拼法 " + record.variants.join("、") : "") +
      (record.note ? " · " + record.note : ""),"hint"));
    if (record.edits?.chunks) row.append(node("p","拆分记拼写 · " + record.word + " = " + record.edits.chunks,"hint"));
    history.append(row);
  }
  const container = $("errors");
  container.replaceChildren();
  if (!errors.length) container.append(node("p","暂无错词记录。","hint"));
  for (const item of errors.slice().reverse()) {
    const row = node("div","","error-entry");
    row.append(node("strong",item.word + " · " + item.error),node("p","输入 " + item.entered + " · " + new Date(item.at).toLocaleString("zh-CN"),"hint"));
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
  const lines = ["单词练习册 · 学习进度","词库 " + state.words.length + " 词",""];
  for (const item of state.words) {
    const card = own(state.cards,item.word) ? state.cards[item.word] : null;
    const review = card ? card.due === null ? "已完成复习" : "复习日期 " + dateLabel(card.due) : "未加入复习";
    lines.push(item.word + "\t" + item.meaning + "\t" + review);
  }
  lines.push("","导入的学习记录");
  for (const row of state.lessons) lines.push([row.date,row.word,row.meaning,row.recognition,row.spellingResult,
    row.variants.join("、"),row.note, row.difficult ? "难点" : ""].join("\t"));
  lines.push("","默写与复习记录");
  for (const attempt of state.attempts) {
    lines.push([new Date(attempt.at).toLocaleString("zh-CN"),attempt.mode === "recognition" ? "认读" : attempt.mode === "review" ? "复习" : "默写",attempt.word,attempt.entered,attempt.near ? "意思对、拼写待改进" : attempt.error || "正确"].join("\t"));
  }
  return "\uFEFF" + lines.join("\n");
}
document.querySelectorAll("[data-tab]").forEach(control => control.addEventListener("click",() => show(control.dataset.tab)));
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
$("previous").addEventListener("click",() => {learnIndex--;renderLearn();});
function finishLearning(unsure) {
  const {word} = state.words[learnIndex];
  if (unsure || !own(state.cards,word)) {
    schedule(word,0);
    persist();
    refreshBadge();
  }
  learnIndex = (learnIndex + 1) % state.words.length;
  renderLearn();
}
$("remembered").addEventListener("click",() => finishLearning(false));
$("unsure").addEventListener("click",() => finishLearning(true));
$("addWords").addEventListener("click",() => {
  try {
    const items = parsePaste($("wordPaste").value);
    const known = new Set(state.words.map(item => item.word));
    const additions = items.filter(item => {
      if (known.has(item.word)) return false;
      known.add(item.word);
      return true;
    });
    state.words.push(...additions);
    persist();
    $("wordPaste").value = "";
    message("pasteStatus","添加 " + additions.length + " 词，跳过 " + (items.length - additions.length) + " 个重复词。");
    renderLibrary();
  } catch (error) {
    message("pasteStatus",error.message);
  }
});
$("exportJson").addEventListener("click",() => download("单词练习册备份.json",JSON.stringify({format:storageKey,data:state},null,2),"application/json"));
$("exportText").addEventListener("click",() => download("单词学习进度.txt",teacherText(),"text/plain;charset=utf-8"));
$("importJson").addEventListener("click",() => $("importFile").click());
$("importFile").addEventListener("change",async event => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const text = new TextDecoder("utf-8",{fatal:true}).decode(await file.arrayBuffer());
    const result = mergeImport(JSON.parse(text));
    const saved = persist();
    show("library");
    message("appStatus",saved ? "导入成功 · 新增 " + result.added + " 词 · 合并 " + result.merged + " 词。" :
      "已合并到当前页面，本地保存失败。请立即导出 JSON 备份。");
  } catch (error) {
    message("appStatus","导入失败。"+(error instanceof SyntaxError ? "请检查 JSON 文件。" : error.message));
  }
});
document.addEventListener("visibilitychange",() => {
  if (document.hidden) return;
  refreshBadge();
  if (page === "review" && !activeDue && queue().length) renderRecognition();
});
if ("serviceWorker" in navigator && isSecureContext) {
  message("offlineStatus","正在下载离线课程…");
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    message("offlineStatus","已准备好离线使用");
  }).catch(() => message("offlineStatus","离线下载未完成，请联网刷新重试。"));
}
show("review");


