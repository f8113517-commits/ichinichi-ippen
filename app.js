const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const main = $("#main"), detail = $("#detail");

/* ---------- 儲存 ---------- */
const KEY = "ichinichi-ippen";
const state = Object.assign({ start: null, furigana: true, read: {}, words: {} }, load());
function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* 無法儲存時仍可閱讀 */ } }

/* ---------- 每天一篇：從第一次使用那天開始，依序出現 ---------- */
const dayNumber = () => { const d = new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); };
if (state.start === null) { state.start = dayNumber(); save(); }
const elapsed = () => Math.max(0, dayNumber() - state.start);
const todayArticle = () => ARTICLES[elapsed() % ARTICLES.length];
const pastArticles = () => ARTICLES.slice(0, elapsed() + 1).filter(a => a !== todayArticle()).reverse();
const unlocked = a => a === todayArticle() || pastArticles().includes(a);

/* ---------- 標記 → HTML ---------- */
// [漢字|かな] 標音　{單字:內文} 字彙　«文法:內文» 文法
const ruby = s => s.replace(/\[([^|\]]+)\|([^\]]+)\]/g, "<ruby>$1<rt>$2</rt></ruby>");
const render = s => ruby(s
  .replace(/\{([^:}]+):([^{}]*)\}/g, '<span class="v" data-v="$1" role="button" tabindex="0">$2</span>')
  .replace(/«([^:»]+):([^«»]*)»/g, '<span class="g" data-g="$1" role="button" tabindex="0">$2</span>'));
const plain = s => s.replace(/\[([^|\]]+)\|[^\]]+\]/g, "$1").replace(/\{[^:}]+:|«[^:»]+:|[}»]/g, "");
const ja = s => `<span lang="ja">${render(s)}</span>`;
const parseVocab = a => a.vocab.trim().split("\n").map(l => {
  const [w, yomi, pos, level, zh] = l.split("|"); return { w, yomi, pos, level, zh };
});
// 各篇的字彙合成一本字典；同一個字以該篇自己的解釋優先
const DICT = new Map(ARTICLES.flatMap(parseVocab).reverse().map(v => [v.w, v]));
const vocabOf = a => {
  const own = new Map(parseVocab(a).map(v => [v.w, v]));
  const used = new Set([...a.body.map(p => p[0]).join("").matchAll(/\{([^:}]+):/g)].map(m => m[1]));
  return [...used].map(w => own.get(w) || DICT.get(w));
};
const grammarOf = a => [...new Set([...a.body.map(p => p[0]).join("").matchAll(/«([^:»]+):/g)].map(m => m[1]))];
const G = id => { const [level, title, join, zh, note, ex, exZh] = GRAMMAR[id]; return { id, level, title, join, zh, note, ex, exZh }; };
const chip = l => `<span class="lv ${l}">${l}</span>`;
const minutes = a => Math.max(2, Math.round(plain(a.body.map(p => p[0]).join("")).length / 150));

/* ---------- 朗讀 ---------- */
const synth = window.speechSynthesis;
let playing = 0;
function stopSpeech() { playing++; synth?.cancel(); $$(".speaking").forEach(e => e.classList.remove("speaking")); setPlayLabel(false); }
function setPlayLabel(on) { const b = $("#play"); if (b) b.textContent = on ? "停止朗讀" : "朗讀全文"; }
function speak(texts, onStep, onEnd) {
  stopSpeech();
  if (!synth) return toast("這個瀏覽器不支援朗讀");
  const voice = synth.getVoices().find(v => v.lang.replace("_", "-").startsWith("ja"));
  if (synth.getVoices().length && !voice) return toast("找不到日文語音，請先在系統設定安裝日文語音");
  const run = playing;
  const next = i => {
    if (run !== playing) return;
    if (i >= texts.length) return onEnd?.();
    onStep?.(i);
    const u = new SpeechSynthesisUtterance(texts[i]);
    u.lang = "ja-JP"; u.rate = 0.85; if (voice) u.voice = voice;
    u.onend = () => next(i + 1);
    u.onerror = () => { if (run === playing) { stopSpeech(); toast("朗讀沒有成功，請再試一次"); } };
    synth.speak(u);
  };
  next(0);
  return true;
}
synth?.getVoices();

let toastTimer;
function toast(msg) {
  let t = $("#toast");
  if (!t) { t = document.createElement("div"); t.id = "toast"; t.setAttribute("role", "status"); document.body.append(t); }
  t.textContent = msg; t.classList.add("on");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("on"), 2600);
}

/* ---------- 畫面 ---------- */
let current = null;

function viewArticle(a) {
  current = a;
  const isToday = a === todayArticle();
  const date = new Date().toLocaleDateString("zh-TW", { month: "long", day: "numeric", weekday: "long" });
  const vocab = vocabOf(a), grams = grammarOf(a).map(G);
  main.innerHTML = `
  <article class="reader">
    <p class="meta">${isToday ? `<span>${date}</span>` : "<span>過往文章</span>"}${chip(a.level)}<span>${a.topic}</span><span>約 ${minutes(a)} 分鐘</span></p>
    <h1 lang="ja">${render(a.title)}</h1>
    <p class="sub">${a.titleZh}</p>
    <div class="tools">
      <button id="play">朗讀全文</button>
      <button id="furi" aria-pressed="${state.furigana}">假名標音</button>
      <button id="allzh" aria-pressed="false">中文翻譯</button>
    </div>
    <p class="hint"><span class="v">藍色字</span>是字彙，<span class="g">紅色底線</span>是文法，點一下看解說。</p>
    <div class="text">${a.body.map(([j, zh], i) => `
      <section class="para" data-p="${i}">
        <p class="ja" lang="ja">${render(j)}</p>
        <div class="ptools"><button data-say="${i}">聽這段</button><button data-zh="${i}" aria-expanded="false">看中文</button></div>
        <p class="zh" hidden>${zh}</p>
      </section>`).join("")}
    </div>
  </article>
  <section class="block"><h2>文法 <small>${grams.length}</small></h2>
    <ul class="list">${grams.map(g => `<li><button class="row" data-g="${g.id}"><b lang="ja">${g.title}</b><span>${g.zh}</span>${chip(g.level)}</button></li>`).join("")}</ul>
  </section>
  <section class="block"><h2>字彙 <small>${vocab.length}</small></h2>
    <ul class="list two">${vocab.map(v => `<li><button class="row" data-v="${v.w}"><b lang="ja">${v.w}${v.w !== v.yomi ? `<i>${v.yomi}</i>` : ""}</b><span>${v.zh}</span>${chip(v.level)}</button></li>`).join("")}</ul>
  </section>
  <section class="block quiz"><h2>讀懂了嗎</h2>
    ${a.quiz.map((q, i) => `<fieldset data-q="${i}"><legend>${i + 1}. ${ja(q.q)}</legend>
      ${q.options.map((o, k) => `<button data-o="${k}">${ja(o)}</button>`).join("")}<p class="why" hidden></p></fieldset>`).join("")}
  </section>
  <p class="finish"><button id="done" class="primary"></button></p>`;
  paintDone();
}
function paintDone() {
  const b = $("#done"); if (!b) return;
  const on = !!state.read[current.id];
  b.textContent = on ? "已讀完（點一下取消）" : "標記為讀完";
  b.setAttribute("aria-pressed", on);
}

function viewPast() {
  const list = pastArticles();
  main.innerHTML = `<h1>過往文章</h1>${list.length ? `<ul class="list">${list.map(a => `
    <li><a class="row" href="#/a/${a.id}"><b lang="ja">${render(a.title)}</b><span>${a.titleZh}${state.read[a.id] ? "・已讀完" : ""}</span>${chip(a.level)}</a></li>`).join("")}</ul>`
    : `<p class="empty">今天是第一天，明天起就能在這裡重讀前面的文章。</p><p><a class="primary" href="#/">讀今天的文章</a></p>`}
    <p class="foot"><a href="#/move">把進度搬到另一台裝置</a></p>`;
}

function viewWords() {
  const list = Object.values(state.words).sort((a, b) => b.at - a.at);
  main.innerHTML = `<h1>單字本</h1>${list.length ? `
    <div class="tools"><button id="cover" aria-pressed="false">遮住中文</button></div>
    <ul class="list words">${list.map(v => `<li class="row"><b lang="ja">${v.w}${v.w !== v.yomi ? `<i>${v.yomi}</i>` : ""}</b>
      <span class="mean" tabindex="0">${v.zh}</span>${chip(v.level)}
      <button data-sayword="${v.yomi}" aria-label="聽 ${v.w} 的發音">發音</button><button data-del="${v.w}" aria-label="移除 ${v.w}">移除</button></li>`).join("")}</ul>`
    : `<p class="empty">還沒有收藏單字。讀文章時點藍色的字，再按「加入單字本」。</p><p><a class="primary" href="#/">讀今天的文章</a></p>`}`;
}

/* ---------- 搬移進度：進度只存在各自的裝置上，用一段文字帶過去 ---------- */
const exportCode = () => JSON.stringify({ start: state.start, read: state.read,
  words: Object.fromEntries(Object.entries(state.words).map(([w, v]) => [w, v.at])) });
function importCode(text) {
  let d; try { d = JSON.parse(text); } catch { return false; }
  if (!d || !Number.isInteger(d.start) || d.start < 0) return false;
  state.start = Math.min(state.start, d.start);
  for (const a of ARTICLES) if (Number.isFinite(d.read?.[a.id])) state.read[a.id] ??= d.read[a.id];
  for (const [w, at] of Object.entries(d.words || {}))
    if (DICT.has(w) && Number.isFinite(at)) state.words[w] ??= { ...DICT.get(w), at };
  save(); return true;
}
function viewMove() {
  main.innerHTML = `<h1>搬移進度</h1>
  <p>進度和單字本只存在這台裝置。要帶到另一台，先在舊的裝置複製，再到新的裝置貼上。</p>
  <section class="block"><h2>從這台帶走</h2>
    <p class="sub">第 ${elapsed() + 1} 天、讀完 ${Object.keys(state.read).length} 篇、收藏 ${Object.keys(state.words).length} 個單字</p>
    <textarea id="code" readonly rows="3" aria-label="這台的進度"></textarea>
    <div class="tools"><button id="copy" class="primary">複製進度</button></div></section>
  <section class="block"><h2>帶進這台</h2>
    <p class="sub">會和這台現有的進度合併，不會刪掉任何東西。</p>
    <textarea id="paste" rows="3" aria-label="貼上另一台的進度" placeholder="把複製的內容貼在這裡"></textarea>
    <div class="tools"><button id="import">加入進度</button></div></section>`;
  $("#code").value = exportCode();
}

/* ---------- 解說面板 ---------- */
let opener = null, watcher = null;
function openDetail(v, g) {
  const parts = [];
  const word = v && vocabOf(current).find(x => x.w === v);
  if (word) parts.push(`<section><p class="k">字彙 ${chip(word.level)}</p>
    <h3 lang="ja">${word.w}</h3><p class="yomi" lang="ja">${word.yomi}</p>
    <p class="mean-lg">${word.zh}</p><p class="pos">${word.pos}</p>
    <p class="acts"><button data-sayword="${word.yomi}">聽發音</button><button data-keep="${word.w}" class="primary">${state.words[word.w] ? "從單字本移除" : "加入單字本"}</button></p></section>`);
  if (g) { const x = G(g); parts.push(`<section><p class="k">文法 ${chip(x.level)}</p>
    <h3 lang="ja">${x.title}</h3><p class="mean-lg">${x.zh}</p>
    <p class="join"><span>接續</span>${x.join}</p><p>${x.note}</p>
    <div class="ex"><p>${ja(x.ex)}</p><p>${x.exZh}</p><button data-sayword="${plain(x.ex)}">聽例句</button></div></section>`); }
  detail.innerHTML = `<button class="close" aria-label="關閉解說">關閉</button>${parts.join("")}`;
  detail.hidden = false; detail.scrollTop = 0;
  document.body.classList.add("has-detail");
  // Android 的返回鍵先關面板，不要直接離開
  if (window.CloseWatcher && !watcher) { watcher = new CloseWatcher(); watcher.onclose = () => { watcher = null; closeDetail(true); }; }
  // 手機上面板在下方，別讓它蓋住剛點的字
  const d = detail.getBoundingClientRect(), o = opener.getBoundingClientRect();
  if (d.left < o.right && o.bottom > d.top - 12) scrollBy(0, o.bottom - d.top + 48);
}
function closeDetail(refocus) {
  const w = watcher; watcher = null; w?.destroy();
  detail.hidden = true; document.body.classList.remove("has-detail");
  $$(".active").forEach(e => e.classList.remove("active"));
  if (refocus && opener?.isConnected) opener.focus();
}

/* ---------- 事件 ---------- */
function showZh(i, on) {
  const p = $(`[data-p="${i}"]`), b = $("[data-zh]", p);
  $(".zh", p).hidden = !on; b.textContent = on ? "收起中文" : "看中文"; b.setAttribute("aria-expanded", on);
}
function syncAllZh() { $("#allzh").setAttribute("aria-pressed", $$(".zh").every(e => !e.hidden)); }

document.addEventListener("click", e => {
  const t = e.target;
  const hit = t.closest("#main [data-v], #main [data-g]");
  if (hit) {
    $$(".active").forEach(x => x.classList.remove("active"));
    hit.classList.add("active"); opener = hit;
    return openDetail(hit.dataset.v, hit.closest("[data-g]")?.dataset.g);
  }
  if (t.closest(".close")) return closeDetail(true);
  const mean = t.closest(".covered .mean"); if (mean) return mean.classList.toggle("shown");
  const b = t.closest("button"); if (!b) return;
  const d = b.dataset;
  if (b.id === "play") {
    if (b.textContent === "停止朗讀") return stopSpeech();
    const paras = $$(".para");
    if (speak(current.body.map(p => plain(p[0])), i => {
      paras.forEach((p, k) => p.classList.toggle("speaking", k === i));
    }, stopSpeech)) setPlayLabel(true);
  } else if (b.id === "furi") {
    state.furigana = !state.furigana; save(); applyFuri(); b.setAttribute("aria-pressed", state.furigana);
  } else if (b.id === "allzh") {
    const on = b.getAttribute("aria-pressed") !== "true";
    current.body.forEach((_, i) => showZh(i, on)); syncAllZh();
  } else if (b.id === "done") {
    if (state.read[current.id]) delete state.read[current.id]; else state.read[current.id] = Date.now();
    save(); paintDone();
  } else if (b.id === "copy") {
    const c = $("#code"); c.select();
    (navigator.clipboard?.writeText(c.value) ?? Promise.reject()).then(() => toast("已複製進度"), () => toast("無法自動複製，請手動複製框裡的文字"));
  } else if (b.id === "import") {
    if (importCode($("#paste").value.trim())) { viewMove(); toast("進度已加入"); } else toast("內容不完整，請重新複製一次");
  } else if (b.id === "cover") {
    const on = $(".words").classList.toggle("covered");
    $$(".shown").forEach(x => x.classList.remove("shown")); b.setAttribute("aria-pressed", on);
  } else if (d.say) {
    const p = b.closest(".para");
    if (speak([plain(current.body[d.say][0])], () => p.classList.add("speaking"), stopSpeech)) setPlayLabel(true);
  } else if (d.zh) { showZh(d.zh, b.getAttribute("aria-expanded") !== "true"); syncAllZh();
  } else if (d.sayword) { speak([d.sayword]);
  } else if (d.keep) {
    if (state.words[d.keep]) delete state.words[d.keep];
    else state.words[d.keep] = { ...vocabOf(current).find(x => x.w === d.keep), at: Date.now() };
    save(); b.textContent = state.words[d.keep] ? "從單字本移除" : "加入單字本";
  } else if (d.del) { delete state.words[d.del]; save(); viewWords();
  } else if (d.o) {
    const f = b.closest("fieldset"), q = current.quiz[f.dataset.q], ok = +d.o === q.answer;
    $$("[data-o]", f).forEach((x, k) => { x.disabled = true; if (k === q.answer) x.classList.add("right"); });
    if (!ok) b.classList.add("wrong");
    const w = $(".why", f); w.hidden = false; w.textContent = (ok ? "答對了。" : "答錯了。") + q.why;
  }
});
document.addEventListener("keydown", e => {
  if (e.key === "Escape" && !detail.hidden) return closeDetail(true);
  if ((e.key === "Enter" || e.key === " ") && e.target.matches("span[tabindex]")) { e.preventDefault(); e.target.click(); }
});
const applyFuri = () => document.body.classList.toggle("no-furi", !state.furigana);

function route() {
  stopSpeech(); closeDetail(); scrollTo(0, 0);
  const [, page = "", id] = location.hash.split("/");
  const a = page === "a" && ARTICLES.find(x => x.id === id && unlocked(x));
  if (page === "past") viewPast(); else if (page === "words") viewWords(); else if (page === "move") viewMove(); else viewArticle(a || todayArticle());
  const nav = page === "words" ? "words" : page === "past" || page === "move" || (a && a !== todayArticle()) ? "past" : "today";
  $$("[data-nav]").forEach(x => x.dataset.nav === nav ? x.setAttribute("aria-current", "page") : x.removeAttribute("aria-current"));
}
// 開著過夜時，隔天回來換成新的一篇
let shownDay = dayNumber();
document.addEventListener("visibilitychange", () => {
  if (!document.hidden && shownDay !== dayNumber()) { shownDay = dayNumber(); route(); }
});
addEventListener("hashchange", route);
applyFuri(); route();

// 離線使用；直接點開檔案（file://）時沒有這個功能
if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
  navigator.serviceWorker.register("sw.js").catch(() => {});
  navigator.storage?.persist?.();
}
