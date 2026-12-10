"use strict";

const $ = id => document.getElementById(id);
const storageKey = "word-studio-v1";
const phases = [1, 3, 7, 14];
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
  attempts:[], accent:"en-US"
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
  const {words, cards, attempts, accent} = payload.data || {};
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
    if (!item || !names.has(item.word) || !["spell","review"].includes(item.mode) ||
        typeof item.entered !== "string" || !item.entered.trim() || typeof item.at !== "string" ||
        !Number.isFinite(Date.parse(item.at)) || (item.error !== null && !errorLabels.includes(item.error))) {
      throw Error("备份中有无效的默写记录。");
    }
    const {word, entered, at, mode, error} = item;
    return {word, entered, at, mode, error};
  });
  return {words:cleanWords,cards:cleanCards,attempts:cleanAttempts,accent};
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
function queue() {
  const today = day();
  return state.words.filter(({word}) => own(state.cards,word) && state.cards[word].due !== null && state.cards[word].due <= today)
    .sort((a,b) => state.cards[a.word].due - state.cards[b.word].due);
}
function schedule(word, stage) {
  state.cards[word] = {stage,due:stage === phases.length ? null : day() + (focusWords.has(word) ? [1,2,4,7] : phases)[stage]};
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
function record(item, answer, mode) {
  const error = classify(answer,item.word);
  state.attempts.push({word:item.word, entered:answer, at:new Date().toISOString(), mode, error});
  if (error) schedule(item.word,0);
  else if (mode === "review") schedule(item.word,state.cards[item.word].stage + 1);
  persist();
  refreshBadge();
  return error;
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
  if (tab === "spell" || tab === "review") renderQuestion(tab);
  if (tab === "library") renderLibrary();
}
function renderLearn() {
  const item = state.words[learnIndex];
  $("learnCount").textContent = (learnIndex + 1) + " / " + state.words.length;
  for (const field of ["word","ipa","chunks","meaning","example","translation"]) $(field).textContent = item[field];
  $("exampleBlock").hidden = !item.example;
  $("previous").disabled = learnIndex === 0;
  $("translation").hidden = !item.translation;
}
function renderQuestion(mode) {
  const due = mode === "review" ? queue() : [];
  const item = mode === "review" ? due[0] : state.words[spellIndex];
  
  activeDue = mode === "review" ? item?.word : null;
  const root = $(mode + "Card");
  root.replaceChildren();
  $(mode + "Count").textContent = mode === "review" ? "待复习 " + due.length : (spellIndex + 1) + " / " + state.words.length;
  if (!item) {
    const future = Object.values(state.cards).map(card => card.due).filter(value => value !== null).sort((a,b) => a-b)[0];
    root.append(node("p",future === undefined
      ? "今天没有待复习单词。可以去「学新词」加入复习。"
      : "今天的复习已完成。下次复习 " + dateLabel(future) + "。"));
    return;
  }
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
  const next = button(mode === "review" ? "继续复习" : "下一题", () => {
    if (mode === "spell") spellIndex = (spellIndex + 1) % state.words.length;
    message("speechStatus","");
    renderQuestion(mode);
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
    const error = record(item,answer,mode);
    feedback.hidden = false;
    feedback.classList.toggle("wrong",Boolean(error));
    feedback.textContent = error ? "答错 · " + error + "。正确拼写是 " + item.word + "。" : "答对了！";
    if (error) feedback.textContent += " 明天复习。";
    if (mode === "review" && !error) {
      const card = state.cards[item.word];
      feedback.textContent += card.due === null ? " 已完成这轮复习。" : " 下次复习 " + dateLabel(card.due) + "。";
    }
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
  lines.push("","默写与复习记录");
  for (const attempt of state.attempts) {
    lines.push([new Date(attempt.at).toLocaleString("zh-CN"),attempt.mode === "review" ? "复习" : "默写",attempt.word,attempt.entered,attempt.error || "正确"].join("\t"));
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
$("speakExample").addEventListener("click",() => speak(state.words[learnIndex].example));
$("slowExample").addEventListener("click",() => speak(state.words[learnIndex].example,true));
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
    const restored = validate(JSON.parse(text));
    if (!confirm("导入将替换当前浏览器的词库和进度。继续吗？")) return;
    state = restored;
    learnIndex = 0;
    spellIndex = 0;
    $("accent").value = state.accent;
    const saved = persist();
    show("library");
    message("appStatus",saved ? "词库和进度已恢复。" : "已恢复到当前页面，本地保存失败。");
  } catch (error) {
    message("appStatus","导入失败。请检查 JSON 备份文件。");
  }
});
document.addEventListener("visibilitychange",() => {
  if (document.hidden) return;
  refreshBadge();
  if (page === "review" && !activeDue && queue().length) renderQuestion("review");
});
if ("serviceWorker" in navigator && isSecureContext) {
  message("offlineStatus","正在下载离线课程…");
  navigator.serviceWorker.register("./sw.js").then(() => navigator.serviceWorker.ready).then(() => {
    message("offlineStatus","已准备好离线使用");
  }).catch(() => message("offlineStatus","离线下载未完成，请联网刷新重试。"));
}
show("learn");


