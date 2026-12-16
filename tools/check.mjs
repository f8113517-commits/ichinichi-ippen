// 檢查所有文章的標記、字彙、文法與字數。用法：node tools/check.mjs
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = p => fs.readFileSync(path.join(root, p), "utf8");
const articles = [];
const ctx = vm.createContext({ addArticle: a => articles.push(a) });
const grammar = vm.runInContext(read("data/grammar.js") + "\nGRAMMAR", ctx);
const files = fs.readdirSync(path.join(root, "data/articles")).filter(f => f.endsWith(".js")).sort();
const html = read("index.html");
const errors = [];
for (const f of files) {
  vm.runInContext(read("data/articles/" + f), ctx);
  if (!html.includes(`data/articles/${f}`)) errors.push(`${f}：index.html 尚未載入這個檔案`);
}

const stripRuby = s => s.replace(/\[([^|\]]+)\|([^\]]+)\]/g, "$1");
const plain = s => stripRuby(s).replace(/\{[^:}]+:|«[^:»]+:|[}»]/g, "");
function checkText(where, s) {
  const noRuby = s.replace(/\[[^|\]]+\|[ぁ-んァ-ヶー]+\]/g, "").replace(/\{[^:}]+:/g, "{");
  const left = noRuby.match(/[一-龯々]+/g);
  if (left) errors.push(`${where}：漢字缺少標音 ${left.join("、")}`);
  const leftover = s.replace(/\[[^|\]]+\|[^\]]+\]/g, "")
    .replace(/\{[^:}]+:([^{}]*)\}/g, "$1").replace(/«[^:»]+:([^«»]*)»/g, "$1");
  if (/[{}«»\[\]|]/.test(leftover)) errors.push(`${where}：標記沒有正確成對`);
}

for (const [id, g] of Object.entries(grammar)) {
  if (g.length !== 7) errors.push(`文法 ${id}：欄位數應為 7`);
  checkText(`文法 ${id}`, g[5]);
}
const ids = new Set();
const dict = new Set(articles.flatMap(a => a.vocab.trim().split("\n").map(l => l.split("|")[0])));
for (const a of articles) {
  const tag = `文章 ${a.id}`;
  if (ids.has(a.id)) errors.push(`${tag}：編號重複`);
  ids.add(a.id);
  const rows = a.vocab.trim().split("\n").map(l => l.split("|"));
  const words = new Set(rows.map(r => r[0]));
  rows.forEach(r => r.length !== 5 && errors.push(`${tag}：字彙格式錯誤 ${r.join("|")}`));
  const ja = a.body.map(p => p[0]).join("");
  a.body.forEach((p, i) => checkText(`${tag} 第 ${i + 1} 段`, p[0]));
  const used = new Set([...ja.matchAll(/\{([^:}]+):/g)].map(m => m[1]));
  for (const w of used) if (!dict.has(w)) errors.push(`${tag}：內文單字「${w}」沒有解釋`);
  for (const w of words) if (!used.has(w)) errors.push(`${tag}：字彙表「${w}」沒有出現在內文`);
  const gs = new Set([...ja.matchAll(/«([^:»]+):/g)].map(m => m[1]));
  for (const g of gs) if (!grammar[g]) errors.push(`${tag}：文法「${g}」沒有解說`);
  a.quiz.forEach((q, i) => {
    [q.q, ...q.options].forEach(s => checkText(`${tag} 測驗 ${i + 1}`, s));
    // 解說引用的日文必須真的在文章裡；寫了「第幾段」就要在那一段
    const paras = a.body.map(p => plain(p[0]));
    const m = q.why.match(/第([一二三四五六七八九])段/);
    const scope = m ? paras["一二三四五六七八九".indexOf(m[1])] || "" : q.why.includes("最後一段") ? paras.at(-1) : paras.join("");
    for (const [, s] of q.why.matchAll(/「([^」]*[ぁ-ん][^」]*)」/g))
      if (!(m && q.why.includes("、" ) && /第.、/.test(q.why)) && !scope.includes(s.replace(/『/g, "「").replace(/』/g, "」")))
        errors.push(`${tag} 測驗 ${i + 1}：解說引用「${s}」不在指定段落`);
    if (!q.options[q.answer]) errors.push(`${tag} 測驗 ${i + 1}：答案編號錯誤`);
  });
  const n = plain(ja).length;
  if (n < 450 || n > 650) errors.push(`${tag}：字數 ${n}，應在 450〜650 之間`);
  console.log(`${a.id} ${a.level} ${plain(a.title)}：${n} 字、字彙 ${used.size}、文法 ${gs.size}`);
}
if (errors.length) { console.error("\n" + errors.join("\n")); process.exit(1); }
console.log("\n全部通過");
