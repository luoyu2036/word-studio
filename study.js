"use strict";

const recognitionDays = [0,1,3,7,14,30,60];
const difficultDays = [0,1,2,4,7,14,30];
const sessionLimit = 12;
const reviewLimit = 15;
const spellLimit = 6;
let newWordLimit = 8;
try {
  const limit = Number(localStorage.getItem("word-studio-new-word-limit"));
  if (Number.isInteger(limit) && limit >= 5 && limit <= 15) newWordLimit = limit;
} catch {}

function errorTotal(word) {
  const count = state.attempts.filter(row => row.word === word && row.error).length;
  const historical = state.lessons.filter(row => row.word === word)
    .reduce((max,row) => Math.max(max,Number(/错过\s*(\d+)\s*次/.exec(row.note)?.[1] || 0)),0);
  return Math.max(count,state.learning[word]?.error_count || 0,historical);
}
function isDifficult(word) {
  return focusWords.has(word) || state.lessons.some(row => row.word === word && row.difficult) || errorTotal(word) >= 4;
}
function dailyRows(...modes) {
  return state.attempts.filter(row => row.studyDay === day() && modes.includes(row.mode));
}
function learned(word) {
  return own(state.cards,word) || state.lessons.some(row => row.word === word && !row.pending) ||
    state.attempts.some(row => row.word === word);
}
function recognized(word) {
  return state.attempts.some(row => row.word === word && row.mode === "recognition" && !row.error && row.result !== "unsure") ||
    state.lessons.some(row => row.word === word && ["会","先错后对"].includes(row.recognition));
}
function reviewPriority(word) {
  const row = state.lessons.filter(row => row.word === word && row.priority)
    .sort((a,b) => b.date.localeCompare(a.date))[0];
  if (!row) return 6;
  const since = Date.parse(row.date)/86400000;
  return state.attempts.some(item => item.word === word && item.mode === "recognition" &&
    Number.isInteger(item.studyDay) && item.studyDay >= since) ? 6 : row.priority;
}
function compareCards(left,right) {
  return reviewPriority(left.word)-reviewPriority(right.word) || Number(isDifficult(right.word))-Number(isDifficult(left.word)) ||
    state.cards[left.word].due-state.cards[right.word].due;
}
function replan() {
  const today = day();
  const waiting = state.words.filter(({word}) => own(state.cards,word) && state.cards[word].due !== null && state.cards[word].due <= today).sort(compareCards);
  const completed = dailyRows("recognition","learn").length;
  const todayCapacity = Math.max(0,Math.min(sessionLimit-completed,reviewLimit-dailyRows("recognition").length));
  let kept = 0;
  let nextDate = today + 1;
  const calendar = new Map();
  for (const card of Object.values(state.cards)) {
    if (card.due > today) calendar.set(card.due,(calendar.get(card.due) || 0)+1);
  }
  let changed = false;
  for (const {word} of waiting) {
    const card = state.cards[word];
    if (today-card.due <= 3 && kept < todayCapacity) {
      kept++;
      continue;
    }
    while ((calendar.get(nextDate) || 0) >= reviewLimit) nextDate++;
    state.cards[word] = {...card,due:nextDate};
    calendar.set(nextDate,(calendar.get(nextDate) || 0)+1);
    markStudied(word);
    changed = true;
  }
  if (changed) persist();
}
function queue() {
  if (dailyRows("recognition","learn").length >= sessionLimit || dailyRows("recognition").length >= reviewLimit) return [];
  return state.words.filter(({word}) => own(state.cards,word) && state.cards[word].due !== null && state.cards[word].due <= day()).sort(compareCards);
}
function newQueue() {
  const reviews = dailyRows("recognition");
  if (queue().length || (reviews.length && reviews.filter(row => row.result === "correct").length / reviews.length < .7)) return [];
  const available = Math.min(sessionLimit-dailyRows("recognition","learn").length,newWordLimit-dailyRows("learn").length);
  return available > 0 ? state.words.filter(item => !learned(item.word)).slice(0,available) : [];
}
function previousLevel(card) {
  return card?.scheme === 2 ? card.stage : card?.due === null ? 7 : (card?.stage ?? -1)+1;
}
function nextLevel(level,result) {
  return result === "correct" ? Math.min(7,level+1) : result === "wrong" ? 1 : level;
}
function nextDate(word,level) {
  return level === 7 ? null : day()+Math.max(1,(isDifficult(word) ? difficultDays : recognitionDays)[level]);
}
function schedule(word,level) {
  markStudied(word);
  state.cards[word] = {stage:level,due:nextDate(word,level),scheme:2};
}
function attemptDay(row) {
  return row.studyDay ?? day(new Date(row.at));
}
function studiedDays() {
  return new Set([...state.attempts.map(attemptDay),...state.listPractice.map(attemptDay),
    ...state.lessons.filter(row => !row.pending).map(row => Date.parse(row.date)/86400000)]);
}
function streak() {
  const dates = studiedDays();
  let cursor = day();
  if (!dates.has(cursor)) cursor--;
  let count = 0;
  while (dates.has(cursor--)) count++;
  return count;
}
function completeStudy(root, modes = ["recognition","learn"]) {
  const rows = dailyRows(...modes);
  const quiz = rows.filter(row => row.mode !== "learn");
  const right = quiz.filter(row => ["correct","near"].includes(row.result)).length;
  const fresh = new Set(rows.filter(row => row.mode === "learn" && row.result === "known").map(row => row.word)).size;
  root.replaceChildren(node("h3","今天已完成"),node("p",(quiz.length ? "这次答对 " + right + "/" + quiz.length + " · " : "") +
    "新记住 " + fresh + " 个 · 连续学习 " + streak() + " 天"));
}
function weeklyRetention(start,end) {
  const first = new Map();
  for (const row of state.lessons) {
    const date = Date.parse(row.date)/86400000;
    first.set(row.word,Math.min(first.get(row.word) ?? date,date));
  }
  for (const row of state.attempts) {
    const date = attemptDay(row);
    first.set(row.word,Math.min(first.get(row.word) ?? date,date));
  }
  return new Set(state.attempts.filter(row => row.mode === "recognition" && !row.error && row.result !== "unsure" &&
    attemptDay(row) >= start && attemptDay(row) <= end && attemptDay(row)-first.get(row.word) >= 7).map(row => row.word)).size;
}
function renderSunday() {
  const root = $("weeklyRetention");
  root.hidden = new Date().getDay() !== 0 || (page !== "review" && page !== "library");
  if (root.hidden) return;
  const today = day();
  const count = weeklyRetention(today-6,today);
  const previous = weeklyRetention(today-13,today-7);
  root.replaceChildren(node("h2","每周回顾"),node("p","留存 7 天以上还能答对的词数"),
    node("p","本周 " + count + " 词 · 上周 " + previous + " 词 · 变化 " + (count > previous ? "+" : "") + (count-previous)));
}
function refreshBadge() {
  $("dueCount").hidden = true;
}
let selectedList = null;
let learnDay = null;
let replay = null;
let revealedWord = "";
let displayedTurn = "";

// The same card can be answered on two devices before they sync.
// A word counts only once in a given list and round.
function learningCounts() {
  const counts = new Map();
  const seen = new Set();
  function count(word) {
    counts.set(word,(counts.get(word) || 0)+1);
  }
  for (const row of state.attempts) if (row.mode === "learn") count(row.word);
  for (const row of state.listPractice) {
    const key = [row.date,Boolean(row.regular),row.round,row.word].join("/");
    if (seen.has(key)) continue;
    seen.add(key);
    count(row.word);
  }
  return counts;
}

function listProgress(date,words,regular) {
  const rounds = new Map();
  function record(number,row) {
    if (!rounds.has(number)) rounds.set(number,{answers:new Map(),finished:false});
    const round = rounds.get(number);
    const previous = round.answers.get(row.word);
    if (!previous || Date.parse(previous.at) <= Date.parse(row.at)) round.answers.set(row.word,row);
    // A later addition to the day's list must not undo a completed pass.
    if (row.finished) round.finished = true;
  }
  if (regular) {
    for (const row of state.attempts) {
      if (row.mode === "learn" && row.studyDay === Date.parse(date)/86400000) record(1,row);
    }
  }
  for (const row of state.listPractice) {
    if (row.date === date && Boolean(row.regular) === regular) record(row.round,row);
  }
  let number = 1;
  let completed = 0;
  for (const [index,round] of rounds) {
    number = Math.max(number,index);
    if (words.every(word => round.answers.has(word))) round.finished = true;
    if (round.finished) completed++;
  }
  const last = rounds.get(number);
  const answers = last?.answers || new Map();
  const remaining = words.filter(word => !answers.has(word));
  const repeat = replay?.date === date && replay.regular === regular && replay.number === number+1;
  if (last?.finished && (repeat || remaining.length)) {
    return {number:number+1,completed,answers:new Map(),next:remaining[0] || words[0]};
  }
  return {number,completed,answers,next:remaining[0]};
}

function learningPlan() {
  const today = dateLabel(day());
  const date = selectedList ?? today;
  if (date && state.studyLists[date]) {
    const words = state.studyLists[date];
    return {date,words,regular:false,...listProgress(date,words,false)};
  }
  const done = dailyRows("learn");
  const words = [...new Set(done.map(row => row.word))];
  const available = newQueue();
  if (available.length || !words.length) {
    return {date:today,regular:true,number:1,completed:0,next:available[0]?.word,
      words:words.concat(available.map(item => item.word)),answers:new Map(done.map(row => [row.word,row]))};
  }
  return {date:today,words,regular:true,...listProgress(today,words,true)};
}

function renderLearnSource(plan) {
  const source = $("learnSource");
  const today = dateLabel(day());
  const dates = Object.keys(state.studyLists).sort().reverse();
  source.hidden = !dates.length;
  source.replaceChildren();
  for (const date of dates) {
    const label = date === today ? "今日词单" : date + " 词单";
    const option = node("option",label + " · " + state.studyLists[date].length + " 词");
    option.value = date;
    source.append(option);
  }
  const regular = node("option","常规新词");
  regular.value = "";
  source.append(regular);
  source.value = plan.regular ? "" : plan.date;
}

function renderListCounts(plan) {
  const counts = learningCounts();
  $("learnTotals").hidden = !plan.words.length;
  const rows = $("learnWordCounts");
  rows.replaceChildren();
  for (const word of plan.words) {
    const line = node("div","","word-count");
    line.append(node("strong",word),node("span","累计 " + (counts.get(word) || 0) + " 次","hint"));
    rows.append(line);
  }
}

function renderListEnd(plan) {
  const root = $("learnEmpty");
  const unsure = [...plan.answers.values()].filter(row => row.result === "unsure").map(row => row.word);
  root.replaceChildren(node("h3","已学完第 " + plan.number + " 遍"),
    node("p","记住了 " + (plan.answers.size-unsure.length) + " 个 · 还不熟 " + unsure.length + " 个"));
  if (unsure.length) root.append(node("p",unsure.join("、"),"hint"));
  root.append(button("再学一遍",() => {
    replay = {date:plan.date,regular:plan.regular,number:plan.number+1};
    renderLearn();
  },"primary"));
}

function renderLearn() {
  if (learnDay !== null && learnDay !== day()) {
    selectedList = replay = null;
  }
  learnDay = day();
  if (!state.studyLists[selectedList ?? dateLabel(learnDay)]) replan();
  const plan = learningPlan();
  renderLearnSource(plan);
  renderListCounts(plan);
  const next = plan.next;
  const turn = [plan.date,plan.regular,plan.number,next].join("/");
  if (turn !== displayedTurn) revealedWord = "";
  displayedTurn = turn;
  $("learnCard").hidden = !next;
  $("learnControls").hidden = true;
  $("learnEmpty").hidden = Boolean(next);
  $("learnCount").textContent = plan.words.length ? "已完成 " + plan.completed + " 遍" : "";
  $("learnStep").hidden = !next;
  $("learnStep").textContent = "第 " + plan.number + " 遍 · " + (plan.answers.size+1) + " / " + plan.words.length;
  $("learnProgress").hidden = !next;
  $("learnProgress").max = Math.max(1,plan.words.length);
  $("learnProgress").value = plan.answers.size;
  $("learnNote").textContent = plan.regular && plan.number === 1 ?
    "选好后进入下一词，明天开始认读复习。" : "选好后记录本次学习，保留原来的复习安排。";
  if (!next) {
    revealedWord = "";
    if (plan.completed) {
      renderListEnd(plan);
    } else if (queue().length) {
      $("learnEmpty").replaceChildren(node("p","先完成今天的认读，再决定是否学新词。"),button("开始认读",() => show("review"),"primary"));
    } else {
      completeStudy($("learnEmpty"));
      const reviews = dailyRows("recognition");
      if (reviews.length && reviews.filter(row => row.result === "correct").length/reviews.length < .7) {
        $("learnEmpty").append(node("p","今天认读正确率低于 70%，新词留到下次。","hint"));
      } else if (!state.words.some(item => !learned(item.word))) {
        $("learnEmpty").append(node("p","词库里没有待学词了。","hint"),
          button("添加待学词",() => { show("library"); $("wordPaste").focus(); },"soft"));
      }
    }
    return;
  }
  learnIndex = state.words.findIndex(item => item.word === next);
  const item = displayWord(state.words[learnIndex]);
  if (revealedWord !== item.word) revealedWord = "";
  for (const field of ["word","ipa","chunks","meaning","example","translation"]) $(field).textContent = item[field];
  $("exampleBlock").hidden = !item.example;
  const options = $("learnOptions");
  function reveal(answer) {
    if (turn !== displayedTurn) return;
    revealedWord = item.word;
    options.hidden = $("learnPrompt").hidden = true;
    $("meaning").hidden = $("learnControls").hidden = false;
    $("translation").hidden = !item.translation;
    $("learnResult").textContent = answer == null ? "中文意思" :
      answer === item.meaning ? "选对了" : "正确意思";
    $("learnResult").hidden = false;
  }
  const breakdown = spellingBreakdown(item);
  $("spellingBreakdown").textContent = breakdown;
  $("spellingBreakdownRow").hidden = !breakdown;
  if (revealedWord) {
    reveal();
    return;
  }
  $("meaning").hidden = $("translation").hidden = $("learnResult").hidden = true;
  options.hidden = $("learnPrompt").hidden = false;
  options.replaceChildren();
  const choices = choicesFor(item);
  $("learnPrompt").textContent = choices.length > 1 ? "猜一猜，它是什么意思？" : "先想想它的意思";
  if (choices.length > 1) {
    for (const choice of choices) options.append(button(choice,() => reveal(choice)));
  }
  options.append(button("直接看答案",() => reveal(),"soft"));
}
function finishLearning(result) {
  const plan = learningPlan();
  const word = plan.next;
  if (learnDay !== day() || !word || word !== revealedWord ||
      displayedTurn !== [plan.date,plan.regular,plan.number,word].join("/")) {
    renderLearn();
    return;
  }
  revealedWord = "";
  replay = null;
  const at = new Date().toISOString();
  if (plan.regular && plan.number === 1) {
    schedule(word,result === "known" ? 1 : 0);
    state.attempts.push({word,entered:result === "known" ? "记住了" : "还不熟",at,
      mode:"learn",error:null,studyDay:day(),result});
  } else {
    state.listPractice.push({date:plan.date,round:plan.number,word,at,result,
      ...(plan.regular ? {regular:true} : {}),
      ...(plan.answers.size+1 === plan.words.length ? {finished:true} : {})});
  }
  persist();
  renderLearn();
}
function distractorScore(target,other,confused) {
  if (confused.has(other.word)) return 100;
  if (oneSpellingEdit(target.word,other.word)) return 30;
  const prefixes = Math.min(target.word.length,other.word.length);
  let score = 0;
  for (let i=0;i<prefixes && target.word[i]===other.word[i];i++) score += 2;
  for (const letter of new Set(other.meaning)) if (target.meaning.includes(letter)) score += 3;
  return score;
}
function choicesFor(item) {
  const metadata = state.lessons.filter(row => row.word === item.word);
  const confuses = new Set(metadata.flatMap(row => row.confuses));
  const meanings = text => text.split(/[；;、/]/).map(part => part.trim());
  const synonyms = new Set([item.meaning,...metadata.map(row => row.meaning)].flatMap(meanings));
  const options = state.words.map(displayWord);
  if (confuses.has("ear") && !options.some(word => word.word === "ear")) options.push({word:"ear",meaning:"耳朵"});
  const alternatives = shuffle(options.filter(other => other.word !== item.word &&
    !meanings(other.meaning).some(part => synonyms.has(part))))
    .sort((a,b) => distractorScore(item,b,confuses)-distractorScore(item,a,confuses));
  return shuffle([item.meaning,...[...new Set(alternatives.map(other => other.meaning))].slice(0,3)]);
}
function renderRecognition() {
  replan();
  const nextWord = queue()[0];
  const root = $("reviewCard");
  root.replaceChildren();
  activeDue = nextWord?.word || null;
  $("reviewCount").textContent = "今日 " + dailyRows("recognition","learn").length + "/" + sessionLimit;
  if (!nextWord) {
    if (newQueue().length) {
      root.append(node("h3","今天的认读已完成"),button("继续常规新词",() => {
        selectedList = "";
        show("learn");
      },"primary"));
    } else {
      completeStudy(root);
    }
    return;
  }
  const item = displayWord(nextWord);
  const version = JSON.stringify(state.cards[item.word]);
  const title = node("h3",item.word,"word");
  title.lang = "en";
  const options = node("div","","recognition-options");
  const feedback = node("p","","feedback");
  feedback.setAttribute("role","status");
  feedback.hidden = true;
  const next = button("继续",renderRecognition,"primary");
  next.hidden = true;
  const grade = answer => {
    if (!feedback.hidden) return;
    if (version !== JSON.stringify(state.cards[item.word]) || !queue().some(row => row.word === item.word)) {
      renderRecognition();
      return;
    }
    const result = answer === null ? "unsure" : answer === item.meaning ? "correct" : "wrong";
    markStudied(item.word,result === "wrong");
    schedule(item.word,nextLevel(previousLevel(state.cards[item.word]),result));
    state.attempts.push({word:item.word,entered:answer ?? "不确定",at:new Date().toISOString(),mode:"recognition",
      error:result === "wrong" ? "认读错误" : null,studyDay:day(),result});
    persist();
    for (const control of options.children) control.disabled = true;
    feedback.classList.toggle("wrong",result === "wrong");
    feedback.textContent = result === "correct" ? "认读正确。" : "正确意思是「" + item.meaning + "」。" +
      (result === "unsure" ? "保留当前复习级别。" : "");
    feedback.hidden = next.hidden = false;
    next.focus();
  };
  for (const choice of choicesFor(item)) options.append(button(choice,() => grade(choice)));
  options.append(button("不确定",() => grade(null)));
  if (isDifficult(item.word)) root.append(node("p","难点词","hint"));
  root.append(title,button("🔊 听发音",() => speak(item.word),"soft"),node("p","选择正确的中文意思","hint"),options,feedback,next);
}
function spellingHistories() {
  const histories = new Map();
  for (const row of state.attempts) {
    if (row.mode !== "spell" || !["correct","near","wrong","unsure"].includes(row.result) ||
        !Number.isInteger(row.studyDay)) continue;
    if (!histories.has(row.word)) histories.set(row.word,new Map());
    const days = histories.get(row.word);
    const first = days.get(row.studyDay);
    // Later attempts may follow feedback. Only the first attempt on each day measures recall.
    if (!first || Date.parse(row.at) < Date.parse(first.at)) days.set(row.studyDay,row);
  }
  return histories;
}
function spellingStatus(days) {
  const recent = Array.from(days?.values() || []).sort((a,b) => b.studyDay-a.studyDay).slice(0,5);
  const correct = recent.filter(row => row.result === "correct");
  const last = recent[0];
  const mastered = last?.result === "correct" && correct.length >= 4 &&
    correct.length / recent.length >= .8 && correct[0].studyDay-correct[1].studyDay >= 7;
  return {last,mastered,correct:correct.length,total:recent.length};
}
function spellingDue({last,mastered}) {
  if (!last) return null;
  const interval = (isDifficult(last.word) ? difficultDays : recognitionDays)[last.level] ?? 60;
  if (last.result === "wrong" || last.result === "unsure") return last.studyDay+1;
  if (last.result === "near") return last.studyDay+Math.min(3,Math.max(1,interval));
  return last.studyDay+(mastered ? Math.max(14,interval) : Math.min(7,Math.max(1,interval)));
}
function spellCandidates() {
  const today = day();
  const rows = dailyRows("spell");
  const histories = spellingHistories();
  return state.words.filter(({word}) => {
    return recognized(word) || histories.has(word);
  }).map(item => {
    const status = spellingStatus(histories.get(item.word));
    return {item,last:status.last,due:spellingDue(status),
      count:rows.filter(row => row.word === item.word).length,difficult:isDifficult(item.word)};
  }).filter(({last,due,count,difficult}) => count ?
    count < 2 && difficult && last?.result !== "correct" : due === null || due <= today
  ).sort((a,b) => a.count-b.count || Number(b.difficult)-Number(a.difficult) ||
    (a.due ?? today)-(b.due ?? today));
}
function renderSpellingLibrary() {
  const histories = spellingHistories();
  const consolidating = $("spellingConsolidating");
  const mastered = $("spellingMastered");
  consolidating.replaceChildren();
  mastered.replaceChildren();
  for (const word of state.words) {
    const status = spellingStatus(histories.get(word.word));
    if (!status.last) continue;
    const item = displayWord(word);
    const row = node("div","","error-entry");
    const label = status.mastered ? "熟练" : status.last.result === "correct" ? "巩固中" : "待加强";
    row.append(node("strong",item.word + " · " + item.meaning),node("p",label + " · 最近 " +
      status.total + " 个练习日首次默写写对 " + status.correct + " 次 · 下次 " +
      dateLabel(spellingDue(status)),"hint"));
    (status.mastered ? mastered : consolidating).append(row);
  }
  if (!consolidating.children.length) consolidating.append(node("p","暂无默写记录。","hint"));
  if (!mastered.children.length) mastered.append(node("p","达到熟练标准的词会出现在这里。","hint"));
}
function renderQuestion() {
  const root = $("spellCard");
  const count = dailyRows("spell").length;
  const selected = count < spellLimit ? spellCandidates()[0] : null;
  $("spellCount").textContent = "今日 " + count + "/" + spellLimit;
  if (!selected) {
    completeStudy(root,["spell"]);
    return;
  }
  const item = displayWord(selected.item);
  root.replaceChildren();
  const form = node("form","");
  const label = node("label","输入对应的英文");
  label.htmlFor = "spellAnswer";
  const input = node("input","");
  input.type = "text";
  input.id = label.htmlFor;
  input.autocapitalize = "none";
  input.autocomplete = "off";
  input.spellcheck = false;
  input.lang = "en";
  const submit = node("button","检查答案","primary");
  submit.type = "submit";
  const unsure = button("不会",() => grade(null),"soft");
  const feedback = node("p","","feedback");
  feedback.setAttribute("role","status");
  feedback.hidden = true;
  const next = button("继续",renderQuestion,"primary");
  next.hidden = true;
  function grade(answer) {
    if (submit.disabled) return;
    const current = spellCandidates().find(candidate => candidate.item.word === item.word);
    if (dailyRows("spell").length >= spellLimit || !current || current.count !== selected.count ||
        current.last?.at !== selected.last?.at) {
      renderQuestion();
      return;
    }
    const near = answer !== null && oneSpellingEdit(answer,item.word);
    const result = answer === null ? "unsure" : answer === item.word ? "correct" : near ? "near" : "wrong";
    const level = current.count ? current.last?.level || 0 : nextLevel(current.last?.level || 0,result);
    const error = result === "wrong" ? classify(answer,item.word) : null;
    const entry = {word:item.word,entered:answer ?? "不会",at:new Date().toISOString(),mode:"spell",error,
      ...(near ? {near:true} : {}),studyDay:day(),result,level,nextDue:null};
    state.attempts.push(entry);
    const status = spellingStatus(spellingHistories().get(item.word));
    if (level < 7) entry.nextDue = spellingDue(status);
    persist();
    input.readOnly = submit.disabled = unsure.disabled = true;
    feedback.hidden = false;
    feedback.classList.toggle("wrong",result === "wrong");
    feedback.textContent = result === "correct" ? (current.count ? "这次练习拼写正确。" :
      "拼写正确。" + (status.mastered ? "已进入熟练单词库。" : "巩固中。")) +
      "下次默写 " + dateLabel(spellingDue(status)) + "。" :
      (result === "near" ? "意思对、拼写待改进。" : result === "unsure" ? "看过答案再练一次。" : "正确拼写如下。");
    if (result === "correct") {
      next.hidden = false;
      next.focus();
      return;
    }
    const copyLabel = node("label","照着拼写打一遍");
    copyLabel.htmlFor = "spellCopy";
    const copy = node("input","");
    copy.id = copyLabel.htmlFor;
    copy.type = "text";
    copy.autocapitalize = "none";
    copy.autocomplete = "off";
    copy.spellcheck = false;
    copy.lang = "en";
    const check = button("确认",() => {
      if (normalize(copy.value) !== item.word) {
        copy.setCustomValidity("请照上方的答案拼写。");
        copy.reportValidity();
        return;
      }
      next.hidden = false;
      copy.readOnly = check.disabled = true;
      next.focus();
    });
    copy.addEventListener("input",() => copy.setCustomValidity(""));
    copy.addEventListener("keydown",event => {
      if (event.key === "Enter") {event.preventDefault();check.click();}
    });
    const hint = node("p",spellingBreakdown(item) || item.word,"meaning");
    hint.lang = "en";
    form.insertBefore(hint,next);
    form.insertBefore(copyLabel,next);
    form.insertBefore(copy,next);
    form.insertBefore(check,next);
    copy.focus();
  }
  form.addEventListener("submit",event => {
    event.preventDefault();
    const answer = normalize(input.value);
    if (!answer) {
      input.setCustomValidity("请输入英文，或点「不会」。");
      input.reportValidity();
      return;
    }
    grade(answer);
  });
  input.addEventListener("input",() => input.setCustomValidity(""));
  form.append(label,input,submit,unsure,feedback,next);
  root.append(node("p",item.meaning,"meaning"),button("🔊 听发音",() => speak(item.word),"soft"),form);
}
