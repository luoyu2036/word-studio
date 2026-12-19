"use strict";

const recognitionDays = [0,1,3,7,14,30,60];
const difficultDays = [0,1,2,4,7,7,7];
const sessionLimit = 12;
const reviewLimit = 15;
const defaultSpellGoal = 6;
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
    state.attempts.some(row => row.word === word && row.mode !== "spell");
}
function recognized(word) {
  return state.attempts.some(row => row.word === word &&
    ((row.mode === "recognition" && !row.error && row.result !== "unsure") ||
     (row.mode === "learn" && row.result === "known"))) ||
    state.listPractice.some(row => row.word === word && row.result === "known") ||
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
  const fresh = new Set(course.prepare().fresh);
  return available > 0 ? state.words.filter(item => fresh.has(item.word) && !learned(item.word) &&
    !state.listPractice.some(row=>row.word===item.word)).slice(0,available) : [];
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
    ...state.spellPractice.map(attemptDay),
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
    if (date===dayFive.date) {
      const words=dayFive.actions;
      return {date,words,regular:false,...listProgress(date,words,false)};
    }
    const plan=course.prepare();
    const words = date===today && (course.poorToday() || plan.skip) ?
      state.studyLists[date].filter(w=>!plan.fresh.includes(w) || learned(w)) : state.studyLists[date];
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
  const dates = Object.keys(state.studyLists).filter(date=>date<=today).sort().reverse();
  source.hidden = !dates.length;
  source.replaceChildren();
  for (const date of dates) {
    const label = date===dayFive.date ? "第 5 天 · 动作词" : date === today ? "今日词单" : date + " 词单";
    const option = node("option",label + " · " + (date===dayFive.date ? dayFive.actions : state.studyLists[date]).length + " 词");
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
    line.append(node("strong",wordLabel(word)),node("span","累计 " + (counts.get(word) || 0) + " 次","hint"));
    rows.append(line);
  }
}

function renderListEnd(plan) {
  const root = $("learnEmpty");
  const unsure = [...plan.answers.values()].filter(row => row.result === "unsure").map(row => row.word);
  root.replaceChildren(node("h3","已学完第 " + plan.number + " 遍"),
    node("p","记住了 " + (plan.answers.size-unsure.length) + " 个 · 还不熟 " + unsure.length + " 个"));
  if (unsure.length) root.append(node("p",unsure.map(wordLabel).join("、"),"hint"));
  root.append(button("再学一遍",() => {
    replay = {date:plan.date,regular:plan.regular,number:plan.number+1};
    renderLearn();
  },"primary"));
}

function renderLearn() {
  dayFive.ensureLists();
  const current = course.prepare();
  if (!dayFive.groups[dateLabel(day())]) course.addList(current);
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
  $("word").textContent=wordLabel(item.word);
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
    $("learnControls").scrollIntoView({block:"nearest"});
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
    if (plan.date===dayFive.date && !own(state.cards,word)) schedule(word,result==="known"?1:0);
    else if (plan.date===dateLabel(day())) course.optIn(word,result);
    state.listPractice.push({date:plan.date,round:plan.number,word,at,result,
      ...(plan.regular ? {regular:true} : {}),
      ...(plan.answers.size+1 === plan.words.length ? {finished:true} : {})});
  }
  persist();
  renderLearn();
  $("learnHeading").scrollIntoView({block:"nearest"});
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
  const confuses = new Set([...metadata.flatMap(row => row.confuses),...(course.contrasts[item.word] || [])]);
  const meanings = text => text.split(/[；;、／/]/).map(part => part.trim());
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
  const title = node("h3",wordLabel(item.word),"word");
  title.lang = "en";
  const options = node("div","","recognition-options");
  const prompt = node("p","选择正确的中文意思","hint");
  const feedback = node("p","","feedback");
  feedback.setAttribute("role","status");
  feedback.hidden = true;
  const next = button("继续",() => {
    renderRecognition();
    root.scrollIntoView({block:"nearest"});
  },"primary");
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
    prompt.textContent = result === "correct" ? "认读正确" : "正确答案";
    feedback.textContent = wordLabel(item.word) + " · " + item.meaning;
    if (item.example) {
      feedback.append(node("span",item.example,"review-sentence"));
      if (item.translation) feedback.append(node("span",item.translation,"review-sentence"));
    }
    if (result === "unsure") feedback.append(node("span","不确定，保留当前认读等级。","review-sentence"));
    options.hidden = true;
    feedback.hidden = next.hidden = false;
    next.focus();
  };
  for (const choice of choicesFor(item)) options.append(button(choice,() => grade(choice)));
  options.append(button("不确定",() => grade(null)));
  if (isDifficult(item.word)) root.append(node("p","难点词","hint"));
  root.append(title,button("🔊 听发音",() => speak(item.word),"soft"),prompt,options,feedback,next);
}
const spellingLabels = {weak:"待加强",near:"差一点",known:"会写",mastered:"掌握组"};

function reportedResult(row) {
  const text = row.spellingResult;
  if (text === "意思对、拼写待改进") return "near";
  if (text === "不会" || /带.*提示|抄写|记法后/.test(text)) return "unsure";
  if (text === "错" || text.includes("默写错误")) {
    return row.variants.length && row.variants.every(value => oneSpellingEdit(value,row.word)) ? "near" : "wrong";
  }
  if (text === "对" || text === "默写对" || text.endsWith("写对")) return "correct";
  return null;
}

function spellingHistories() {
  const histories = new Map();
  function add(row) {
    if (!histories.has(row.word)) histories.set(row.word,new Map());
    const days = histories.get(row.word);
    const previous = days.get(row.studyDay);
    if (!previous || previous.reported ||
        (previous.at && row.at && Date.parse(row.at) > Date.parse(previous.at))) {
      days.set(row.studyDay,row);
    }
  }
  // Imported summaries help choose practice words, but do not prove a first-try answer.
  for (const row of state.lessons) {
    if (row.pending) continue;
    const result = reportedResult(row);
    if (result) add({word:row.word,result,studyDay:Date.parse(row.date)/86400000,reported:true,level:1});
  }
  for (const row of state.attempts) {
    if (row.mode !== "spell") continue;
    if (Number.isInteger(row.studyDay) && ["correct","near","wrong","unsure"].includes(row.result)) {
      add(row);
    } else if (row.error || row.entered === row.word || row.near) {
      const result = row.entered === row.word ? "correct" : row.near || oneSpellingEdit(row.entered,row.word) ? "near" : "wrong";
      add({...row,result,studyDay:attemptDay(row),reported:true,level:1});
    }
  }
  return histories;
}

function spellingStatus(days) {
  const history = Array.from(days?.values() || []).sort((a,b) => b.studyDay-a.studyDay);
  const last = history[0];
  const recent = history.filter(row => !row.reported).slice(0,5);
  const correct = recent.filter(row => row.result === "correct").length;
  const mastered = correct >= 4 && recent[0].studyDay-recent[1].studyDay >= 7 &&
    history.every(row => row.studyDay < recent[1].studyDay || row.result === "correct");
  let group = null;
  if (last) {
    if (mastered) group = "mastered";
    else if (last.result === "correct") group = "known";
    else group = last.result === "near" ? "near" : "weak";
  }
  return {last,mastered,correct,total:recent.length,group};
}

function spellingDue({last,mastered}) {
  if (!last || mastered) return null;
  const intervals = isDifficult(last.word) ? difficultDays : recognitionDays;
  const interval = Math.max(1,intervals[last.level] ?? 60);
  if (last.result === "wrong" || last.result === "unsure") return last.studyDay+1;
  if (last.result === "near") return last.studyDay+Math.min(3,interval);
  return last.studyDay+Math.min(7,interval);
}

function spellingEntries() {
  const histories = spellingHistories();
  return state.words.map(item => {
    const status = spellingStatus(histories.get(item.word));
    return {item,...status,due:spellingDue(status)};
  });
}

function useStarterWords() {
  return !state.lessons.length && !state.listPractice.length && !Object.keys(state.cards).length &&
    !Object.keys(state.studyLists).length && state.attempts.every(row => row.mode === "spell");
}

function canDictate(entry,starter) {
  if (entry.mastered) return false;
  const word = entry.item.word;
  return recognized(word) || (entry.last && !entry.last.reported) ||
    (starter && seed.some(([name]) => name === word));
}

function spellCandidates(entries = spellingEntries()) {
  const today = day();
  const weak = [], known = [], fresh = [];
  const starter = useStarterWords();
  let completed = 0;
  for (const entry of entries) {
    const {last,due,group} = entry;
    if (last?.studyDay === today && !last.reported) {
      completed++;
      continue;
    }
    if (!canDictate(entry,starter)) continue;
    if (due !== null && due > today) continue;
    if (!last) fresh.push(entry);
    else if (group === "weak" || group === "near") weak.push(entry);
    else known.push(entry);
  }
  // Resume the rotation after each answer, reload or sync.
  const priority = (a,b) => a.due-b.due || reviewPriority(a.item.word)-reviewPriority(b.item.word) ||
    Number(isDifficult(b.item.word))-Number(isDifficult(a.item.word));
  weak.sort(priority);
  known.sort(priority);
  fresh.sort(priority);
  const ordered = [];
  if (!completed && known.length && weak.length && known[0].due < weak[0].due-2) ordered.push(known.shift());
  const rotation = [weak,known,weak,fresh];
  let cursor = completed + ordered.length;
  while (weak.length || known.length || fresh.length) {
    const group = rotation[cursor++ % rotation.length];
    if (group.length) ordered.push(group.shift());
  }
  return ordered;
}

function spellingPlan() {
  const today = day();
  const entries = spellingEntries();
  const done = entries.filter(entry => entry.last?.studyDay === today && !entry.last.reported);
  const goal = state.spellGoal?.day === today ? state.spellGoal.count : defaultSpellGoal;
  const available = spellCandidates(entries);
  return {today,entries,done,goal,capacity:done.length+available.length,
    next:done.length < goal && available.length ? available[0] : null};
}

// Only opening dictation or explicitly continuing starts another round.
// A background sync can resume a round, but cannot start one by itself.
function dictationPlan(enter = false) {
  const plan = spellingPlan();
  if (plan.next) return plan;
  const starter = useStarterWords();
  const pool = plan.entries.filter(entry => canDictate(entry,starter));
  if (!pool.length) return plan;
  const limit = Math.min(plan.goal,pool.length);
  const answers = new Map();
  const latest = new Map();
  let round = 0;
  for (const row of state.spellPractice) {
    if (row.studyDay !== plan.today) continue;
    if (row.round > round) {
      round = row.round;
      answers.clear();
    }
    const prior = latest.get(row.word);
    if (!prior || row.at > prior.at) latest.set(row.word,row);
    if (row.round === round && (!answers.has(row.word) || row.at < answers.get(row.word).at)) {
      answers.set(row.word,row);
    }
  }
  const continuing = spellView?.day === plan.today && !spellView.graded && spellView.round === round+1;
  if (!round || answers.size >= limit) {
    if (enter || continuing) {
      round++;
      answers.clear();
    } else {
      return {...plan,canContinue:true,round,answers,limit};
    }
  }
  function priority(entry) {
    const extra = latest.get(entry.item.word);
    const result = extra?.result ?? entry.last?.result;
    const attemptedToday = entry.last?.studyDay === plan.today && !entry.last.reported;
    if ((extra || attemptedToday) && (result === "wrong" || result === "unsure")) return -1;
    if (result === "wrong" || result === "unsure") return 0;
    if (result === "near") return 1;
    if (extra) return 4;
    return entry.due === null || entry.due <= plan.today ? 2 : 3;
  }
  const remaining = pool.filter(entry => !answers.has(entry.item.word));
  remaining.sort((a,b) => priority(a)-priority(b) || (a.due ?? plan.today)-(b.due ?? plan.today));
  return {...plan,round,answers,limit,next:remaining[0]};
}

function dueLabel(due) {
  if (due <= day()) return "已到复习日";
  if (due === day()+1) return "明天再练";
  return dateLabel(due).slice(5).replace("-"," 月 ")+" 日再练";
}

function renderSpellingLibrary(root = $("librarySpellGroups"),entries = spellingEntries()) {
  const selected = root.dataset.group;
  const tabs = node("div","","spell-tabs");
  const list = node("div","","spell-list");
  const details = node("details","","spell-rule");
  details.append(node("summary","怎样进入掌握组？"),
    node("p","最近 5 个练习日中，至少 4 天第一次独立写对。最近两次都写对且相隔至少 7 天。照抄和导入的小结不计入掌握判定。","hint"),
    node("p","写错或点「不会」后，明天再练。差一点的词隔 1–3 天再练。会写的词逐步拉长间隔，进入掌握组后退出日常默写。","hint"));
  details.open = Boolean(root.querySelector("details")?.open);
  root.replaceChildren(node("h3","默写分组"),tabs,list,details);
  for (const [key,label] of Object.entries(spellingLabels)) {
    const rows = entries.filter(entry => entry.group === key).sort((a,b) => a.due-b.due);
    const tab = button("",() => {
      root.dataset.group = selected === key ? "" : key;
      renderSpellingLibrary(root,entries);
      root.querySelector('[data-group="' + key + '"]').focus({preventScroll:true});
    },key);
    tab.dataset.group = key;
    tab.setAttribute("aria-expanded",String(selected === key));
    tab.append(node("strong",String(rows.length)),node("span",label));
    tabs.append(tab);
    if (selected !== key) continue;
    if (!rows.length) list.append(node("p","暂时没有这一类单词。","hint"));
    for (const row of rows) {
      const item = displayWord(row.item);
      const line = node("div","","error-entry");
      const title = node("div","","word-count");
      const listen = button("听",() => speak(item.word),"soft");
      listen.setAttribute("aria-label","听 " + wordLabel(item.word));
      title.append(node("strong",wordLabel(item.word)+" · "+item.meaning+(isDifficult(item.word)?" · 易错":"")),listen);
      const record = row.last.reported ? "来自历史记录" : "近 "+row.total+" 次首答写对 "+row.correct+" 次";
      line.append(title,node("p",row.mastered ? record : record+" · "+dueLabel(row.due),"hint"));
      if (item.chunks && (key === "weak" || key === "near")) line.append(node("p",spellingBreakdown(item),"hint"));
      list.append(line);
    }
  }
}

function showSpellProgress(plan) {
  $("spellGoalStatus").textContent = "词量 "+plan.goal+" 个";
  if (document.activeElement !== $("spellGoal")) $("spellGoal").value = plan.goal;
  for (const preset of $("goalPresets").children) {
    preset.setAttribute("aria-pressed",String(Number(preset.dataset.count) === plan.goal));
  }
  message("spellCapacity",plan.goal > plan.capacity && plan.capacity > 0 ?
    "今天可练 "+plan.capacity+" 个词，含已完成的词。其他词会在到期后出现。" : "");
  const count = plan.round ? plan.answers.size : plan.done.length;
  const limit = plan.round ? plan.limit : Math.max(count,Math.min(plan.goal,plan.capacity));
  const title = plan.round ? "加练第 "+plan.round+" 轮 · " : "已默写 ";
  $("spellCount").textContent = limit ? title+count+" / "+limit+" 词" : "今天暂无到期词";
  $("spellProgress").max = Math.max(1,limit);
  $("spellProgress").value = count;
  message("extraNote",plan.round && plan.next ? "加练单独记录，保留首次默写成绩和复习安排。" : "");
  $("spellStarter").hidden = !plan.next || !useStarterWords();
}

function renderSpellSummary(root,plan) {
  const done = plan.done;
  const right = done.filter(row => row.last.result === "correct").length;
  const near = done.filter(row => row.group === "near").length;
  const weak = done.filter(row => row.group === "weak");
  const title = plan.round ? "加练第 "+plan.round+" 轮已完成" : done.length ? "今天已完成" : "今天暂无默写任务";
  root.replaceChildren(node("h3",title));
  if (plan.round) {
    const correct = [...plan.answers.values()].filter(row => row.result === "correct").length;
    root.append(node("p","本轮写对 "+correct+" / "+plan.answers.size+" 个"));
  }
  if (plan.canContinue) {
    root.append(button("继续默写",() => renderQuestion(dictationPlan(true),true),"primary spell-next"));
  }
  if (done.length) {
    root.append(node("p","今日首答 · 写对 "+right+" 个 · 差一点 "+near+" 个 · 待加强 "+weak.length+" 个","hint"));
    if (weak.length) root.append(node("p","明天再练 · "+weak.map(row => wordLabel(row.item.word)).join("、"),"hint"));
  }
  if (plan.capacity < plan.goal && !plan.canContinue) {
    const dates = plan.entries.filter(row => row.due > plan.today && (!row.last.reported || recognized(row.item.word)))
      .map(row => row.due);
    const note = dates.length ? dueLabel(Math.min(...dates)) :
      "在「学新词」点「记住了」或认读答对后，新词会自动加入默写。";
    root.append(node("p",note,"hint"));
  }
}

let spellView = null;

function refreshSpelling(enter = false) {
  const plan = dictationPlan(enter);
  if (spellView?.day === plan.today &&
      ((spellView.graded && !enter) || (!spellView.graded && spellView.round === plan.round && spellView.word === plan.next?.item.word))) {
    // Do not replace a typed answer or an unfinished correction during sync.
    showSpellProgress(plan);
    return;
  }
  renderQuestion(plan);
}

function spellingInput(id,placeholder) {
  const input = node("input","");
  input.id = id;
  input.type = "text";
  input.maxLength = 1000;
  input.inputMode = "text";
  input.autocapitalize = "none";
  input.autocomplete = "off";
  input.setAttribute("autocorrect","off");
  input.spellcheck = false;
  input.lang = "en";
  input.enterKeyHint = "done";
  input.placeholder = placeholder;
  input.setAttribute("aria-label",placeholder);
  input.addEventListener("input",() => input.setCustomValidity(""));
  return input;
}

function saveSpelling(item,answer,selected,round = 0) {
  const result = answer === null ? "unsure" : answer === item.word ? "correct" :
    oneSpellingEdit(answer,item.word) ? "near" : "wrong";
  const error = result === "wrong" ? classify(answer,item.word) : null;
  if (round) {
    state.spellPractice.push({word:item.word,studyDay:day(),round,at:new Date().toISOString(),
      entered:answer ?? "不会",result});
    persist();
    return {result,error,near:result === "near"};
  }
  const level = result === "unsure" ? 1 : Math.min(6,nextLevel(selected.last?.level || 0,result));
  const entry = {word:item.word,entered:answer ?? "不会",at:new Date().toISOString(),mode:"spell",error,
    ...(result === "near" ? {near:true} : {}),studyDay:day(),result,level,nextDue:null};
  state.attempts.push(entry);
  const status = spellingStatus(spellingHistories().get(item.word));
  if (status.mastered) entry.level = 7;
  entry.nextDue = spellingDue(status);
  persist();
  return entry;
}

function nearHint(answer,word) {
  let i = 0;
  while (i < answer.length && answer[i] === word[i]) i++;
  if (answer.length < word.length) return (i === answer.length ? "末尾补 " : "补上 ") + word[i];
  if (answer.length > word.length) return "多写了 " + answer[i];
  if (answer.slice(i+1) === word.slice(i+1)) return answer[i] + " 改成 " + word[i];
  return answer.slice(i,i+2) + " 换成 " + word.slice(i,i+2);
}

function showCorrection(root,item,next) {
  const form = node("form","","spell-correction");
  const hint = node("p",spellingBreakdown(item) || wordLabel(item.word),"meaning");
  hint.lang = "en";
  const copy = spellingInput("spellCopy","照着拼写一遍");
  const submit = node("button","确认","primary");
  submit.type = "submit";
  form.append(hint,copy,submit);
  form.addEventListener("submit",event => {
    event.preventDefault();
    if (normalize(copy.value) !== item.word) {
      copy.setCustomValidity("请照上方的答案拼写。");
      copy.reportValidity();
      return;
    }
    form.replaceChildren(hint);
    next.hidden = false;
    next.focus();
  });
  root.append(form,next);
  copy.focus();
}

function renderQuestion(plan = dictationPlan(),focusInput = false) {
  const root = $("spellCard");
  showSpellProgress(plan);
  const selected = plan.next;
  if (!selected) {
    spellView = null;
    renderSpellSummary(root,plan);
    return;
  }
  const item = displayWord(selected.item);
  const view = {word:item.word,day:plan.today,round:plan.round,graded:false};
  spellView = view;
  const prompt = node("div","","spell-prompt");
  const listen = button("听发音",() => speak(item.word),"soft");
  const slow = button("慢速",() => speak(item.word,true),"soft");
  const audioButtons = node("div","","actions");
  audioButtons.append(listen,slow);
  prompt.append(node("h3",item.meaning,"meaning"),audioButtons);
  const form = node("form","","spell-entry");
  const input = spellingInput("spellAnswer","输入对应的英文");
  const submit = node("button","检查答案","primary");
  submit.type = "submit";
  const unsure = button("不会",() => grade(null));
  const actions = node("div","","spell-actions");
  actions.append(unsure,submit);
  form.append(input,actions);
  root.replaceChildren(prompt,form);
  function grade(answer) {
    if (view !== spellView || view.graded) return;
    const current = dictationPlan();
    if (view.day !== current.today || view.round !== current.round || current.next?.item.word !== item.word) {
      renderQuestion(current);
      return;
    }
    view.graded = true;
    const entry = saveSpelling(item,answer,current.next,view.round);
    const updated = dictationPlan();
    showSpellProgress(updated);
    const status = updated.entries.find(row => row.item.word === item.word);
    const next = button(updated.next ? "下一个" : "查看结果",() => {
      renderQuestion(dictationPlan(),true);
    },"primary spell-next");
    const feedback = node("div","","feedback " + status.group);
    feedback.setAttribute("role","status");
    const messages = {
      correct:status.mastered ? "拼写正确 · 已进入掌握组" : "拼写正确",
      near:"意思对、拼写待改进",
      wrong:"待加强 · "+entry.error,
      unsure:"待加强 · 先看拆分再写"
    };
    feedback.append(node("strong",messages[entry.result]));
    if (!view.round && !status.mastered) feedback.append(node("span",dueLabel(status.due)));
    form.remove();
    if (entry.result === "correct") {
      root.append(node("p",wordLabel(item.word),"spell-solution"),feedback,next);
      next.focus();
    } else {
      if (answer) {
        const tip = entry.near ? " · "+nearHint(answer,item.word) : "";
        feedback.append(node("span","你写了 "+answer+tip,"spell-typed"));
      }
      root.append(feedback);
      next.hidden = true;
      showCorrection(root,item,next);
    }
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
  if (focusInput) input.focus();
}

function setGoalOpen(open) {
  $("spellSettings").hidden = !open;
  $("spellGoalStatus").setAttribute("aria-expanded",String(open));
}

function setupSpellGoal() {
  const settings = $("spellSettings");
  const goal = $("spellGoal");
  $("spellGoalStatus").addEventListener("click",() => {
    setGoalOpen(settings.hidden);
    if (!settings.hidden) goal.value = spellingPlan().goal;
  });
  goal.addEventListener("focus",() => goal.select());
  for (const preset of $("goalPresets").children) {
    preset.addEventListener("click",() => {
      goal.value = preset.dataset.count;
      settings.requestSubmit();
    });
  }
  settings.addEventListener("submit",event => {
    event.preventDefault();
    if (!settings.reportValidity()) return;
    state.spellGoal = {day:day(),count:goal.valueAsNumber,at:new Date().toISOString()};
    persist();
    goal.blur();
    setGoalOpen(false);
    refreshSpelling();
    $("spellAnswer")?.focus({preventScroll:true});
  });
}

const dailyDate = "2026-12-15";
const dailyPassage = "The machine does not start.\nThe sensor is not in the right place.\nRemove it. Then install it again.\nNow the machine starts.";
const dailyWords = new Map([
  ["not","不","/nɒt/","n + ot","The door is not open.","门没开。"],
  ["in","在……里","/ɪn/","i + n","The sensor is in the machine.","传感器在机器里。"],
  ["it","它","/ɪt/","i + t","Check it.","检查它。"],
  ["then","然后","/ðen/","the + n","Stop. Then wait.","停下。然后等一下。"],
  ["right","正确的／右边的","/raɪt/","r + ight","The sensor is in the right place.","传感器在正确的位置。"],
  ["now","现在","/naʊ/","n + ow","Now the machine starts.","现在机器启动了。"]
].map(row => [row[0],{word:row[0],meaning:row[1],ipa:row[2],chunks:row[3],example:row[4],translation:row[5]}]));
const dailyTips = {
  eat:"吃 = ea + t，和 tea、read 一组。",
  drink:"dr 连读有点像 j，拼写时写 d + r。",
  connect:"中间有两个 n。",
  remove:"move 是移动，remove 是移走。",
  right:"right place = 正确的位置；turn right = 向右转。"
};
const dailyFallback = new Map(Object.entries({
  eat:["吃","ea + t"], drink:["喝","dr + ink"], read:["读","r + ea + d"], say:["说","s + ay"],
  wait:["等待","wa + it"], connect:["连接","con + nect"], remove:["移除","re + move"],
  install:["安装","in + stall"], adjust:["调整","ad + just"], replace:["更换","re + place"],
  filter:["过滤器","fil + ter"], sensor:["传感器","sens + or"], again:["再","a + gain"],
  the:["这个"], does:["做；在这里与 not 一起表示否定"], is:["是；在这里表示位置"],
  place:["位置"], starts:["启动"]
}).map(([word,[meaning,chunks = ""]]) => [word,{word,meaning,chunks,ipa:"",example:"",translation:""}]));
const dailyReading = [
  ["机器为什么不启动？","传感器不在正确的位置","机器没接电","门没有关","机器太热了"],
  ["Remove it. Then install it again. 是让人做什么？","把传感器拿下来，再重新装上","检查电源再启动","换一个过滤器","关门后等一下"]
];
const dailyQuestions = [
  ...["eat","drink","read"].map(word => ["spell",word]),["recognition","remove"],["learn","right"],
  ...["say","wait","connect"].map(word => ["spell",word]),
  ...["install","adjust","replace","filter"].map(word => ["recognition",word]),
  ...[...dailyWords.keys()].filter(word => word !== "right").map(word => ["learn",word]),
  ...[...dailyWords.keys()].map(word => ["spell",word]), ["reading",0],["reading",1]
];
const nextTaskDate = "2026-12-16";
const nextPassage = "This machine does not start.\nCheck the power. The power is on.\nCheck the door. The door is open.\nClose it. Then start the machine again.";
const nextReading = [
  ["机器为什么不启动？","门是开着的","电源没接通","传感器坏了","过滤器堵了"],
  ["The power is on. 电源有没有问题？","没问题，有电","没电","电源损坏了","还没有检查"]
];
const sentencePractice = [
  ["门没有开着。","The door is not open."],
  ["检查电源。","Check the power."],
  ["关上门，然后启动机器。","Close the door. Then start the machine."]
];
const nextVocabulary = [
  ["this","这个","/ðɪs/","th + is","This machine does not start.","这台机器启动不了。"],
  ["that","那个","/ðæt/","th + at","That door is open.","那扇门开着。"],
  ["here","这里","/hɪə/","he + re","The sensor is here.","传感器在这里。"],
  ["there","那里","/ðeə/","the + re","The filter is there.","过滤器在那里。"],
  ["what","什么","/wɒt/","wh + at","What is this?","这是什么？"],
  ["where","哪里","/weə/","wh + ere","Where is the door?","门在哪里？"],
  ["who","谁","/huː/","wh + o","Who is here?","谁在这里？"],
  ["how","怎么、如何","/haʊ/","h + ow","How do I start the machine?","我该怎么启动机器？"],
  ["and","和、并且","/ænd/","a + nd","Check the door and the power.","检查门和电源。"],
  ["or","或者","/ɔː/","","Is it on or off?","它是开着还是关着？"],
  ["the","这个","/ðə/","t + h + e","Check the power.","检查电源。"]
];
for (const [word,meaning,ipa,chunks,example,translation] of nextVocabulary) {
  dailyWords.set(word,{word,meaning,ipa,chunks,example,translation});
}
for (const [word,meaning] of [["power","电源"],["door","门"],["on","开着、有电"],["close","关上"]]) {
  dailyFallback.set(word,{word,meaning,ipa:"",chunks:"",example:"",translation:""});
}
const nextQuestions = [
  ...["connect","the","then"].map(word => ["spell",word]),
  ["recognition","remove"],["recognition","right"],
  ...["wait","change","start","replace","install"].map(word => ["spell",word]),
  ...["not","in","it","now","and","or"].map(word => ["recognition",word]),
  ["contrast","the"],["contrast","then"],
  ["pair","this","that"],["pair","here","there"],
  ...["what","where","who","how"].map(word => ["intro",word]),
  ...sentencePractice.map((_,index) => ["sentence",index]),
  ["reading",0],["reading",1]
];
Object.assign(dailyTips,{
  the:"the = 这个；then = 然后。",
  then:"then = 然后；the = 这个。",
  start:"open 用来打开门盖，start 用来启动机器。The machine starts. 注意结尾的 s。"
});
for (const [name,item] of dayFive.vocab) {
  if (name==="minute" || name==="minutes") dailyFallback.set(name,item);
  else dailyWords.set(name,item);
}
Object.assign(dailyTips,dayFive.tips);
const taskDays = {
  [dayFive.date]:dayFive.lesson,
  [dailyDate]:{questions:dailyQuestions,passage:dailyPassage,reading:dailyReading},
  [nextTaskDate]:{questions:nextQuestions,passage:nextPassage,reading:nextReading,hint:"this = 这个"}
};
const taskDates = Object.keys(taskDays).sort().reverse();
let taskDate;
function taskLabel(date) {
  const [year,month,dayOfMonth] = date.split("-");
  const yearLabel = Number(year) === new Date().getFullYear() ? "" : year+" 年 ";
  return yearLabel+Number(month)+" 月 "+Number(dayOfMonth)+" 日";
}
function latestTask() {
  const today = dateLabel(day());
  return taskDates.find(date => date <= today) || taskDates.at(-1);
}
function openTask(date) {
  if (!own(taskDays,date)) return;
  taskDate = date;
  course.pick(true);
  show("task");
}
function sentenceResult(answer,index,sentences=sentencePractice) {
  const words = text => normalize(text).replace(/[.!?,。！？，]/g," ").trim().split(/\s+/);
  const actual = words(answer);
  const expected = words(sentences[index][1]);
  if (expected.join(" ")==="they wait ten minutes") {
    if (actual[2]==="for") actual.splice(2,1);
    if (actual[2]==="10") actual[2]="ten";
  }
  let near = false;
  if (actual.length===expected.length-1 && expected.includes("the")) {
    actual.splice(expected.indexOf("the"),0,"the");
    near=true;
  }
  if (actual.length !== expected.length) return "wrong";
  for (const [i,word] of expected.entries()) {
    if (actual[i] === word) continue;
    if (["the","then","ten"].includes(word) && ["the","then","ten"].includes(actual[i])) {
      near = true;
      continue;
    }
    if (actual.includes(word) && expected.includes(actual[i])) return "wrong";
    if (!oneSpellingEdit(actual[i],word)) return "wrong";
    near = true;
  }
  return near ? "near" : "correct";
}
function dailyStorageKey() {
  return "word-studio-task-"+taskDate;
}
function loadDailyTask() {
  try {return JSON.parse(localStorage.getItem(dailyStorageKey())) || {results:{},standard:false};}
  catch {return {results:{},standard:false};}
}
function saveDailyTask(task) {
  try {localStorage.setItem(dailyStorageKey(),JSON.stringify(task));}
  catch {message("storage","本地存储不可用，请保留当前网页。");}
}
function ensureDailyWords(includeReview = false) {
  const words = [...dailyWords.values()];
  if (includeReview) {
    for (const [,word] of taskDays[taskDate].questions) if (dailyFallback.has(word)) words.push(dailyFallback.get(word));
  }
  const missing = words.filter(item => !state.words.some(row => row.word === item.word));
  if (missing.length) {
    state.words.push(...missing);
    persist();
  }
}
function renderDailyTask() {
  if (course.active) return course.render();
  const root = $("dailyCard");
  const task = loadDailyTask();
  const {questions,passage,reading,hint,sentences=sentencePractice,contrasts,meaningOptions} = taskDays[taskDate];
  const fifth=taskDate===dayFive.date;
  const extraCount = questions.length-5;
  const today = dateLabel(day());
  $("dailyTitle").textContent = today === taskDate ? "今日任务" : today<taskDate ? "明日任务" : "学习任务";
  course.pick(true);
  root.replaceChildren();
  const progress = $("dailyProgress");
  progress.hidden = today < taskDate;
  if (today < taskDate) {
    $("dailyCount").textContent = "保底 5 题 · 选做 "+extraCount+" 题";
    root.append(node("h3",taskLabel(taskDate)+"开始"),node("p","完成保底 5 题后，可以自行决定是否继续。"));
    if (fifth) {
      root.append(node("p","第 5 天 · 先默写 3 词，再认读 2 词。选做部分包含拼写、认读、辨析、8 个动作词、写句子和阅读。","hint"),
        button("返回今天的练习",()=>course.open(),"primary"));
      return;
    }
    const available = latestTask();
    if (available <= today) root.append(button("查看 "+taskLabel(available)+"任务",() => openTask(available),"soft"));
    return;
  }
  ensureDailyWords(true);
  const index = questions.findIndex((_,i) => !own(task.results,i));
  progress.max = task.standard ? extraCount : 5;
  progress.value = index < 0 ? progress.max : task.standard ? index-5 : index;
  if (index < 0 || (index === 5 && !task.standard)) {
    $("dailyCount").textContent = index < 0 ? questions.length+" / "+questions.length : "保底 5 / 5";
    root.append(node("h3",index < 0 ? "全部任务已完成" :
      today === taskDate ? "今天已完成 · 保底 5 题" : "保底 5 题已完成"));
    if (index === 5) root.append(button("继续标准任务 · "+extraCount+" 题",() => {
      task.standard = true;
      saveDailyTask(task);
      renderDailyTask();
    },"primary"));
    return;
  }
  const [mode,word,partner] = questions[index];
  if (fifth) message("dayFiveStage",dayFive.advice(index));
  const introduction = mode === "pair" || mode === "intro";
  $("dailyCount").textContent = index < 5 ? "保底 "+(index+1)+" / 5" : "标准 "+(index-4)+" / "+extraCount;
  const lookup = name => displayWord(state.words.find(row => row.word === name));
  const item = typeof word === "string" ? lookup(word) : null;
  const targets = partner ? [item,lookup(partner)] : item ? [item] : [];
  if (item && dailyFallback.has(word)) item.chunks = dailyFallback.get(word).chunks || item.chunks;
  if (task.pending?.index === index) {
    feedback(task.pending.result,task.pending.correct);
    return;
  }
  const existing = mode === "spell" && spellingHistories().get(word)?.get(day());
  if (existing && !existing.reported) {
    const note = node("p","今天已默写过 "+word+"，已计入任务。","feedback");
    root.append(note,button("下一题",() => finish(existing.result),"primary"));
    return;
  }
  if (mode === "reading") {
    root.append(readingWithGlosses(passage));
    if (fifth) {
      const row=node("div","","actions lesson-audio");
      row.append(button("听短文",()=>speak(passage),"soft"),button("慢速",()=>speak(passage,true)));
      root.append(row);
    }
    root.append(node("h3",reading[word][0]));
    if (hint) root.append(node("p",hint,"hint"));
    if (!word && taskDate === dailyDate) root.append(node("p","这题上次已答对，今天再复习一次。","hint"));
    options(reading[word].slice(1),reading[word][1]);
  } else if (mode === "spell" || mode === "sentence") {
    const sentence = mode === "sentence";
    root.append(node("h3",sentence ? sentences[word][0] : item.meaning),
      node("p",sentence ? "根据中文写英文句子。" : "看中文，独立写出英文。","hint"));
    const form = node("form","");
    const input = spellingInput("dailyAnswer",sentence ? "输入英文句子" : "输入英文");
    const submit = node("button","检查答案","primary");
    submit.type = "submit";
    const controls = node("div","","spell-actions");
    controls.append(button("不会",() => grade(null)),submit);
    form.append(input,controls);
    form.addEventListener("submit",event => {
      event.preventDefault();
      const answer = normalize(input.value);
      if (answer) grade(answer);
    });
    root.append(form);
  } else if (partner) {
    root.append(node("h3",word+" / "+partner,"word"),node("p","按英文的顺序选出两组意思。","hint"));
    const [a,b] = targets.map(target => target.meaning);
    options([a+" / "+b,b+" / "+a],a+" / "+b);
  } else if (mode === "contrast") {
    root.append(node("h3",word,"word"),node("p","这个词是什么意思？"));
    const choices=contrasts?.[word];
    if (choices) options(choices,choices[0]);
    else options(["这个","然后"],word === "the" ? "这个" : "然后");
  } else {
    root.append(node("h3",word,"word"));
    const specific = meaningOptions?.[word] || (word === "remove" ? [item.meaning,"更换","调整","安装"] : choicesFor(item));
    options(specific,meaningOptions?.[word]?.[0] || item.meaning);
  }

  function options(values,correct) {
    const controls = node("div","","recognition-options");
    for (const value of shuffle([...values])) controls.append(button(value,() => grade(value,correct)));
    if (fifth && mode!=="reading") controls.append(button("不确定",()=>grade(null,correct),"soft"));
    root.append(controls);
  }
  function finish(result) {
    task.results[index] = result;
    delete task.pending;
    saveDailyTask(task);
    renderDailyTask();
  }
  function grade(answer,correct) {
    if (task.pending || own(task.results,index)) return;
    let result;
    if (mode === "spell") {
      const latest = spellingHistories().get(word)?.get(day());
      if (latest && !latest.reported) {finish(latest.result);return;}
      result = saveSpelling(item,answer,{last:spellingStatus(spellingHistories().get(word)).last}).result;
    } else if (mode === "sentence") {
      correct = sentences[word][1];
      result = sentenceResult(answer || "",word,sentences);
    } else {
      result = answer===null ? "unsure" : answer === correct ? "correct" : "wrong";
      for (const target of targets) {
        const sameDay=dailyRows("recognition").some(row=>row.word===target.word);
        if (fifth && (result==="wrong" || !sameDay)) {
          const level=previousLevel(state.cards[target.word]);
          if (result==="wrong") markStudied(target.word,true);
          schedule(target.word,nextLevel(level,result));
        } else if (!own(state.cards,target.word)) schedule(target.word,1);
        state.attempts.push({word:target.word,entered:answer??"不确定",at:new Date().toISOString(),mode:"recognition",
          error:result === "wrong" ? "认读错误" : null,studyDay:day(),result});
        if (fifth && introduction && !state.listPractice.some(row=>row.date===taskDate && row.word===target.word && !row.regular)) {
          state.listPractice.push({date:taskDate,word:target.word,round:1,at:new Date().toISOString(),result:result==="correct"?"known":"unsure"});
        }
      }
      if (targets.length) persist();
    }
    task.pending = {index,result,correct,answer,practiced:0};
    saveDailyTask(task);
    feedback(result,correct);
  }
  function feedback(result,correct) {
    const panel = node("div","","feedback "+(result === "wrong" ? "wrong" : ""));
    panel.setAttribute("role","status");
    const label = result === "correct" ? "答对了" : result === "near" ? "意思对、拼写待改进" : result==="unsure" ? "再看一遍" : "正确答案";
    panel.append(node("strong",label));
    if (!item) panel.append(node("span",correct));
    if (mode === "sentence" && result !== "correct") {
      if (task.pending.answer) panel.append(node("span","你写的是 "+task.pending.answer));
      if (fifth || word === 2 || /then/i.test(task.pending.answer || "")) panel.append(node("span",dailyTips.the));
    }
    for (const target of targets) {
      panel.append(node("span",wordLabel(target.word)+" · "+target.meaning+(isDifficult(target.word)?" · 易错":""),introduction?"example-pair":""));
      if (dailyTips[target.word]) panel.append(node("span",dailyTips[target.word]));
      if (introduction || mode === "learn") {
        if (target.chunks) panel.append(node("span",spellingBreakdown(target)));
        panel.append(node("span",target.example),node("span",target.translation));
      }
    }
    if (mode === "intro" && !fifth) panel.append(node("span","疑问词放在句首。"));
    if (fifth && mode==="spell" && task.pending.answer && result!=="correct") panel.append(node("span","你写的是 "+task.pending.answer));
    root.replaceChildren(panel);
    if (fifth && (introduction || mode==="sentence")) {
      const audio=node("div","","actions lesson-audio");
      if (introduction) for (const target of targets) {
        audio.append(button("听 "+target.word,()=>speak(target.word),"soft"),button("听例句",()=>speak(target.example)));
      }
      else audio.append(button("听句子",()=>speak(correct),"soft"),button("慢速",()=>speak(correct,true)));
      root.append(audio);
    }
    const next = button(index === 4 ? "完成保底" : "下一题",() => finish(result),"primary");
    if (fifth && mode==="sentence" && result!=="correct" && !task.pending.practiced) {
      const form=node("form","","spell-correction");
      const copy=spellingInput("dailyCopy","照着写一遍完整句子");
      const expected=normalize(correct).replace(/[.!?。！？，,]/g,"").split(/\s+/);
      const submit=node("button","确认","primary");
      submit.type="submit";
      form.append(node("p",expected.map(dayFive.cue).join("　"),"hint"),copy,submit);
      form.addEventListener("submit",e=>{
        e.preventDefault();
        if (normalize(copy.value).replace(/[.!?。！？，,]/g,"").split(/\s+/).join(" ")!==expected.join(" ")) {
          copy.setCustomValidity("请按示例的词序和拼写再写一次。");
          copy.reportValidity();
          return;
        }
        task.pending.practiced=1;
        saveDailyTask(task);
        feedback(result,correct);
      });
      root.append(form);
      return;
    }
    const practice = introduction || result !== "correct" ? targets : [];
    const position = task.pending.practiced || 0;
    if (practice[position]) {
      const target = practice[position];
      const copy = spellingInput("dailyCopy","照着拼写一遍");
      const form = node("form","","spell-correction");
      const submit = node("button","确认","primary");
      submit.type = "submit";
      if (introduction) form.append(node("p","照着练写一次 · "+(position+1)+" / "+practice.length,"hint"));
      form.append(node("p",spellingBreakdown(target) || wordLabel(target.word),"meaning"),copy,submit);
      form.addEventListener("submit",event => {
        event.preventDefault();
        if (normalize(copy.value) !== target.word) {
          copy.setCustomValidity("请照上面的单词拼写。");
          copy.reportValidity();
          return;
        }
        task.pending.practiced = position+1;
        saveDailyTask(task);
        feedback(result,correct);
      });
      root.append(form);
      if (!introduction || !matchMedia("(pointer: coarse)").matches) copy.focus();
    } else {
      root.append(next);
      next.focus();
    }
  }
}
