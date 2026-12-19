"use strict";

const homeOriginKey = "word-studio-home-origin";
const homeButton = $("homeConnect");
const homeLinkField = $("homePairing");
let homeWindow = null;
let homeOrigin = "";
let homeNonce = "";
let homeReady = false;
let homeSent = null;
let lastHomeData = "";
let homeRequestedAt = 0;
let homeSequence = 0;

function reportStatus() {
  const today=day();
  const hasWork=[state.attempts,state.listPractice,state.spellPractice].some(rows=>rows.some(r=>attemptDay(r)===today));
  const active=homeReady && homeWindow && !homeWindow.closed;
  $("dailySync").hidden=!hasWork;
  $("dailySend").hidden=Boolean(active);
  $("dailySyncNote").textContent=active ? (homeSent || lastHomeData!==JSON.stringify(state) ?
    "正在同步到电脑…" : "今日学习记录已同步到电脑") : "同一 Wi-Fi 下，保留同步页即可自动更新";
}
$("dailySend").addEventListener("click",()=>{
  show("library");
  homeButton.scrollIntoView({block:"center"});
  if(homeLinkField.value.trim()) homeButton.click();
  else homeLinkField.focus();
});
reportStatus();
setInterval(reportStatus,3000);

try {
  homeLinkField.value = localStorage.getItem(homeOriginKey) || "";
} catch {}

function homeAddress(input) {
  const target = new URL(input);
  const octets = target.hostname.split(".").map(Number);
  if (target.protocol !== "http:" || target.port !== "8788" || target.username || target.password ||
      octets.length !== 4 || octets.some(value => !Number.isInteger(value) || value < 0 || value > 255) ||
      octets[0] !== 192 || octets[1] !== 168) throw Error("请输入家里 Wi-Fi 版的完整配对链接。");
  const token = new URLSearchParams(target.hash.slice(1)).get("sync");
  if (token && !/^[A-Za-z0-9_-]{32}$/.test(token)) throw Error("链接里的配对码格式不正确。");
  return {origin:target.origin,token};
}

homeButton.addEventListener("click",() => {
  try {
    const {origin,token} = homeAddress(homeLinkField.value.trim());
    homeOrigin = origin;
    homeNonce = [...crypto.getRandomValues(new Uint8Array(16))].map(value => value.toString(16).padStart(2,"0")).join("");
    const fragment = new URLSearchParams({bridge:homeNonce});
    if (token) fragment.set("sync",token);
    homeWindow = window.open(origin + "/#" + fragment,"word-studio-home-" + homeNonce);
    if (!homeWindow) {
      message("homeSyncStatus","浏览器拦住了新标签页。请允许这次打开，再点一次。");
      return;
    }
    homeReady = false;
    homeSent = null;
    lastHomeData = "";
    homeRequestedAt = Date.now();
    homeLinkField.value = origin + "/";
    localStorage.setItem(homeOriginKey,homeLinkField.value);
    message("homeSyncStatus","正在连接家里的电脑…");
  } catch (error) {
    message("homeSyncStatus",error.message || "请检查家里的 Wi-Fi 配对链接。");
  }
});

function sendHomeProgress() {
  if (!homeReady || !homeWindow || homeWindow.closed || homeSent) return;
  const data = JSON.stringify(state);
  if (data === lastHomeData) return;
  homeSent = {data,at:Date.now(),id:++homeSequence};
  homeWindow.postMessage({kind:"word-studio-progress",nonce:homeNonce,id:homeSent.id,data:JSON.parse(data)},homeOrigin);
}
function receiveHomeProgress(incoming, accepted) {
  const home = validate({format:storageKey,data:incoming});
  const current = JSON.stringify(state);
  const baseline = homeSent ? JSON.parse(homeSent.data) : state;
  if (accepted && homeSent && current !== homeSent.data) {
    const localCards = state.cards;
    mergeImport({format:storageKey,data:home});
    for (const [word,card] of Object.entries(home.cards)) {
      if (JSON.stringify(localCards[word]) === JSON.stringify(baseline.cards[word])) state.cards[word] = card;
    }
  } else {
    state = home;
  }
  lastHomeData = JSON.stringify(home);
  if (accepted) homeSent = null;
  if (!persist()) {
    message("homeSyncStatus","电脑已收到进度，手机本地写入失败。");
    return;
  }
  if (page === "library") renderLibrary();
  if (page === "learn") renderLearn();
  if (page === "spell") refreshSpelling();
  if (page === "reading") renderReading();
  if (page === "review" && !activeDue && queue().length) renderRecognition();
  message("homeSyncStatus","已与家里的电脑同步 · " + state.words.length + " 词");
}
window.addEventListener("message",event => {
  if (event.source !== homeWindow || event.origin !== homeOrigin || event.data?.nonce !== homeNonce) return;
  if (event.data.kind === "word-studio-pairing-required") {
    message("homeSyncStatus","请在上方粘贴带配对码的完整 Wi-Fi 链接，再点「回家同步」。");
    return;
  }
  if (event.data.kind === "word-studio-ready") {
    homeReady = true;
    sendHomeProgress();
    return;
  }
  if (event.data.kind !== "word-studio-merged") return;
  try {
    if (event.data.accepted && event.data.id !== homeSent?.id) return;
    if (!event.data.accepted && (homeSent || JSON.stringify(state) !== lastHomeData)) return;
    receiveHomeProgress(event.data.data,event.data.accepted);
    sendHomeProgress();
  } catch {
    homeSent = null;
    message("homeSyncStatus","电脑返回的进度格式无效，手机记录已保留。");
  }
});
setInterval(() => {
  if (!homeWindow) return;
  if (homeWindow.closed) {
    homeWindow = null;
    homeReady = false;
    homeSent = null;
    message("homeSyncStatus","同步标签页已关闭。回家后可再次连接。");
    return;
  }
  if (!homeReady && Date.now()-homeRequestedAt > 10000) {
    message("homeSyncStatus","还没连到电脑。确认连在同一 Wi-Fi，并保留打开的同步标签页。");
  }
  if (homeSent && Date.now()-homeSent.at > 8000) homeSent = null;
  sendHomeProgress();
},2000);
