'use strict';
/* 純寫 core: storage, utils, counting, merge (pure parts testable in node) */
const G = typeof window !== 'undefined' ? window : globalThis;
const $ = s => document.querySelector(s);
const $$ = s => Array.from(document.querySelectorAll(s));
const sleep = ms => new Promise(r => setTimeout(r, ms));
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const now = () => Date.now();
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const today = (t = now()) => { const d = new Date(t); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); };
const fmtTime = t => { const d = new Date(t); return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };

/* ---------- counting ---------- */
const CJK = /[㐀-䶿一-鿿豈-﫿぀-ヿ가-힯]|[\ud840-\ud87f][\udc00-\udfff]/g;
function countWords(s) {
  if (!s) return 0;
  const cjk = (s.match(CJK) || []).length;
  const latin = (s.replace(CJK, ' ').match(/[A-Za-z0-9À-ɏ]+(?:['’.-][A-Za-z0-9À-ɏ]+)*/g) || []).length;
  return cjk + latin;
}
const countChars = s => (s || '').replace(/\s/g, '').length;
// 純純寫作的三種字數算法：p 不計空格換行（預設）、a 計所有符號、n 不計標點空格換行
const LATIN = /[A-Za-z0-9À-ɏ]+(?:['’.-][A-Za-z0-9À-ɏ]+)*/g;
function countBy(s, mode) {
  if (!s) return 0;
  if (mode === 'n') return countWords(s);
  const rest = s.replace(CJK, ' ').replace(LATIN, w => ' \u0001 ');
  const cjk = (s.match(CJK) || []).length, words = (rest.match(/\u0001/g) || []).length;
  const sym = rest.replace(/[\u0001]/g, '').replace(/\s/g, '').length;
  return cjk + words + sym + (mode === 'a' ? (s.match(/[ \t　]/g) || []).length : 0);
}

/* ---------- hash (FNV-1a 53-bit-ish, stable) ---------- */
function hash(s) {
  s = s || '';
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 16777619); h2 = Math.imul(h2 ^ c, 2246822507); }
  return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36);
}

/* ---------- text tools ---------- */
const CH_RE = /^[ \t　]*((?:第[0-9０-９零〇一二三四五六七八九十百千萬万两兩]+[章回節节卷部集篇幕]|序章|楔子|尾聲|尾声|番外|後記|后记|Chapter\s+\d+|CHAPTER\s+\d+)[^\n]{0,40})$/gm;
function splitChapters(text) {
  text = (text || '').replace(/\r\n?/g, '\n');
  const marks = []; let m; CH_RE.lastIndex = 0;
  while ((m = CH_RE.exec(text))) marks.push({ i: m.index, end: m.index + m[0].length, title: m[1].trim() });
  if (!marks.length) return [{ title: '第一章', text: text.trim() }];
  const out = [];
  const pre = text.slice(0, marks[0].i).trim();
  if (pre) out.push({ title: '前言', text: pre });
  marks.forEach((k, j) => out.push({ title: k.title, text: text.slice(k.end, j + 1 < marks.length ? marks[j + 1].i : text.length).replace(/^\n+|\s+$/g, '') }));
  return out;
}
function cjkSpace(s) {
  return s.replace(/([一-鿿㐀-䶿])([A-Za-z0-9@#$%^&*+=_~`])/g, '$1 $2').replace(/([A-Za-z0-9%!?.,;:'"\])])([一-鿿㐀-䶿])/g, '$1 $2');
}
function tidy(s, indent, space) {
  let t = (s || '').replace(/\r\n?/g, '\n').split('\n').map(l => l.replace(/[ \t　]+$/g, ''));
  t = t.map(l => { const b = l.replace(/^[ \t　]+/, ''); if (!b) return ''; return (indent ? '　　' : '') + (space ? cjkSpace(b) : b); });
  return t.join('\n').replace(/\n{3,}/g, '\n\n');
}


/* ---------- one-tap format (一鍵排版) ---------- */
const CJKC = '[一-鿿㐀-䶿぀-ヿ]';
function fullPunct(s) {
  const map = { ',': '，', '?': '？', '!': '！', ':': '：', ';': '；', '(': '（', ')': '）' };
  return s.replace(new RegExp('(' + CJKC + '|[，。？！」』）])([,?!:;])', 'g'), (m, a, p) => a + map[p])
    .replace(new RegExp('(' + CJKC + ')\\.(?=\\s|$|' + CJKC + ')', 'gm'), '$1。')
    .replace(new RegExp('\\((?=' + CJKC + ')', 'g'), '（').replace(new RegExp('(' + CJKC + ')\\)', 'g'), '$1）')
    .replace(/\.{3,}|。{3,}|…(?!…)/g, '……').replace(/……+/g, '……').replace(/-{2,}|—(?!—)/g, '——').replace(/——+/g, '——');
}
// o: {indent:'add'|'none'|'keep', blank:0|1, trim:bool, space:bool, punct:bool}
function formatText(s, o) {
  let ls = (s || '').replace(/\r\n?/g, '\n').split('\n');
  if (o.trim !== false) ls = ls.map(l => l.replace(/[ \t　]+$/g, ''));
  ls = ls.filter(l => l.replace(/[ \t　]/g, '') !== '');
  ls = ls.map(l => {
    let b = o.indent === 'keep' ? l : l.replace(/^[ \t　]+/, '');
    if (o.punct) b = fullPunct(b);
    if (o.space) b = cjkSpace(b);
    return (o.indent === 'add' ? '　　' : '') + b;
  });
  return ls.join(o.blank ? '\n\n' : '\n');
}

/* ---------- ordering helpers ---------- */
const CNUM = { 零: 0, 〇: 0, 一: 1, 二: 2, 两: 2, 兩: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
function cnNum(t) { // 一百二十三 → 123
  if (/^[0-9０-９]+$/.test(t)) return +t.replace(/[０-９]/g, c => String.fromCharCode(c.charCodeAt(0) - 0xFEE0));
  let n = 0, sec = 0, cur = 0;
  for (const c of t) {
    if (c in CNUM) cur = CNUM[c];
    else if (c === '十') { sec += (cur || 1) * 10; cur = 0; }
    else if (c === '百') { sec += (cur || 1) * 100; cur = 0; }
    else if (c === '千') { sec += (cur || 1) * 1000; cur = 0; }
    else if (c === '萬' || c === '万') { n += (sec + cur) * 1e4; sec = 0; cur = 0; }
    else return NaN;
  }
  return n + sec + cur;
}
function orderKey(name) { // leading number or 第X章 → number, else null
  const s = String(name || '').trim();
  let m = s.match(/^([0-9０-９]+)/); if (m) return cnNum(m[1]);
  m = s.match(/^第\s*([0-9０-９零〇一二两兩三四五六七八九十百千萬万]+)\s*[章回節节卷部集篇幕]/); if (m) return cnNum(m[1]);
  return null;
}
function smartSort(arr, nameOf) { // keep original order unless most names carry a number
  const keys = arr.map(x => orderKey(nameOf(x)));
  if (arr.length < 2 || keys.filter(k => k != null && !isNaN(k)).length < arr.length * 0.8) return arr.slice();
  return arr.map((x, i) => ({ x, i, k: keys[i] })).sort((a, b) => ((a.k ?? 1e15) - (b.k ?? 1e15)) || a.i - b.i).map(o => o.x);
}

/* ---------- paragraph diff (LCS) ---------- */
function diffLines(a, b) {
  const A = (a || '').split('\n'), B = (b || '').split('\n');
  let s = 0; while (s < A.length && s < B.length && A[s] === B[s]) s++;
  let e = 0; while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const a2 = A.slice(s, A.length - e), b2 = B.slice(s, B.length - e), out = A.slice(0, s).map(t => [0, t]);
  if (a2.length * b2.length > 4e6) { a2.forEach(t => out.push([-1, t])); b2.forEach(t => out.push([1, t])); }
  else {
    const n = a2.length, m = b2.length, L = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
    for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a2[i] === b2[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
    let i = 0, j = 0;
    while (i < n && j < m) { if (a2[i] === b2[j]) { out.push([0, a2[i]]); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) out.push([-1, a2[i++]]); else out.push([1, b2[j++]]); }
    while (i < n) out.push([-1, a2[i++]]); while (j < m) out.push([1, b2[j++]]);
  }
  return out.concat(A.slice(A.length - e).map(t => [0, t]));
}

/* ---------- 3-way merge decision (pure) ---------- */
// l: local item or null, r: remote meta or null, base: last synced hash
// returns 'keep' | 'pull' | 'push' | 'conflict' | 'none'
function decideText(lh, rh, base, hasL, hasR) {
  if (!hasL && hasR) return 'pull';
  if (hasL && !hasR) return 'push';
  if (!hasL && !hasR) return 'none';
  if (lh === rh) return 'keep';
  if (lh === base) return 'pull';
  if (rh === base) return 'push';
  return 'conflict';
}
function mergeMeta(l, r) { // last-writer-wins on structural fields by u
  if (!l) return { ...r }; if (!r) return { ...l };
  return (r.u || 0) > (l.u || 0) ? { ...l, title: r.title, volId: r.volId, cat: r.cat, order: r.order, kind: r.kind, ext: r.ext || l.ext, ct: r.ct || l.ct, del: r.del, u: r.u } : { ...l };
}

/* ---------- IndexedDB ---------- */
let _db;
function openDB() {
  if (_db) return Promise.resolve(_db);
  return new Promise((res, rej) => {
    const q = indexedDB.open('purewrite', 1);
    q.onupgradeneeded = () => {
      const d = q.result;
      d.createObjectStore('books', { keyPath: 'id' });
      d.createObjectStore('items', { keyPath: 'id' }).createIndex('bookId', 'bookId');
      d.createObjectStore('hist', { keyPath: 'id' }).createIndex('itemId', 'itemId');
      d.createObjectStore('meta', { keyPath: 'k' });
    };
    q.onsuccess = () => res(_db = q.result);
    q.onerror = () => rej(q.error);
  });
}
async function tx(store, mode, fn) {
  const d = await openDB();
  return new Promise((res, rej) => {
    const t = d.transaction(store, mode), s = t.objectStore(store);
    let out; const r = fn(s);
    if (r && 'onsuccess' in r) r.onsuccess = () => { out = r.result; };
    t.oncomplete = () => res(out); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  });
}
const dbAll = s => tx(s, 'readonly', st => st.getAll());
const dbGet = (s, k) => tx(s, 'readonly', st => st.get(k));
const dbPut = (s, v) => tx(s, 'readwrite', st => st.put(v));
const dbDel = (s, k) => tx(s, 'readwrite', st => st.delete(k));
const dbIdx = (s, i, k) => tx(s, 'readonly', st => st.index(i).getAll(k));
async function dbPutMany(s, arr) { const d = await openDB(); return new Promise((res, rej) => { const t = d.transaction(s, 'readwrite'), st = t.objectStore(s); arr.forEach(v => st.put(v)); t.oncomplete = res; t.onerror = () => rej(t.error); }); }
const metaGet = async (k, def) => { const r = await dbGet('meta', k); return r ? r.v : def; };
const metaSet = (k, v) => dbPut('meta', { k, v });

/* items: {id, bookId, kind:'ch'|'note', title, text, volId, order, u, tu, del, base, words} */
const itemsOf = async bookId => (await dbIdx('items', 'bookId', bookId));
const live = arr => arr.filter(x => !x.del).sort((a, b) => a.order - b.order);

/* history */
const _snapH = {};
async function snap(it, why) { // reads only history keys, not every saved version's full text
  if (!it || !it.text) return;
  const h = hash(it.text); if (_snapH[it.id] === h) return;
  const keys = (await tx('hist', 'readonly', st => st.index('itemId').getAllKeys(it.id))).sort().reverse();
  const last = _snapH[it.id] === undefined && keys[0] ? await dbGet('hist', keys[0]) : null;
  if (last && last.h === h) { _snapH[it.id] = h; return; }
  await dbPut('hist', { id: uid(), itemId: it.id, t: now(), text: it.text, words: countWords(it.text), h, why: why || '' });
  _snapH[it.id] = h;
  for (const k of keys.slice(149)) await dbDel('hist', k);
}

if (typeof module !== 'undefined') module.exports = { formatText, fullPunct, countBy, cnNum, orderKey, smartSort, diffLines, countWords, countChars, hash, splitChapters, cjkSpace, tidy, decideText, mergeMeta, today };
