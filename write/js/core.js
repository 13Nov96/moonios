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
  return (r.u || 0) > (l.u || 0) ? { ...l, title: r.title, volId: r.volId, cat: r.cat, order: r.order, kind: r.kind, del: r.del, u: r.u } : { ...l };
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
async function snap(it, why) {
  if (!it || !it.text) return;
  const hs = (await dbIdx('hist', 'itemId', it.id)).sort((a, b) => b.t - a.t);
  if (hs[0] && hs[0].h === hash(it.text)) return;
  await dbPut('hist', { id: uid(), itemId: it.id, t: now(), text: it.text, words: countWords(it.text), h: hash(it.text), why: why || '' });
  for (const h of hs.slice(149)) await dbDel('hist', h.id);
}

if (typeof module !== 'undefined') module.exports = { countWords, countChars, hash, splitChapters, cjkSpace, tidy, decideText, mergeMeta, today };
