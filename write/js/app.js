'use strict';
/* 純寫 v2 — 仿純純寫作的單頁編輯器 */
const DEF = {
  theme: 'auto', pl: 'white', pd: 'night', cl: { bg: '#ffffff', fg: '#222222' }, cd: { bg: '#1e1f22', fg: '#c8c8c8' },
  font: 'sys', fontName: '', fs: 18, tfs: 22, lh: 1.85, ls: 0, mx: 22, tcenter: false,
  indent: true, pair: true, skip: true, comma: false, breathe: true, tw: false, autoHide: false, qbar: true,
  quick: '@undo @redo @left @right 「|」 『|』 “|” （|） …… —— ， 。 ？ ！ ： 、 ； @find @fmt',
  newPos: 'end', autoName: false, wc: 'p', goal: 0, dayStart: 0, timeShow: 'u', compact: false
};
const PAPERS = {
  white: ['純白', '#ffffff', '#222222'], ivory: ['米白', '#f7f3ea', '#2c2823'], parch: ['羊皮紙', '#eee2c6', '#3b3024'],
  green: ['護眼綠', '#e2ecda', '#24301f'], mist: ['霧藍', '#e7edf2', '#1f2a33'], cl: ['自訂', '', ''],
  night: ['默認夜覽', '#1e1f22', '#c8c8c8'], black: ['純黑', '#000000', '#b8b8b8'], navy: ['深藍', '#16202a', '#c3ccd5'],
  forest: ['墨綠', '#17201b', '#c3cec5'], cd: ['自訂', '', '']
};
const LIGHT_P = ['white', 'ivory', 'parch', 'green', 'mist', 'cl'], DARK_P = ['night', 'black', 'navy', 'forest', 'cd'];
const FONTS = {
  sys: ['系統黑體', 'var(--ui)'], serif: ['明體', '"Noto Serif TC","Songti TC","Source Han Serif TC","PMingLiU",serif'],
  kai: ['霞鶩文楷', '"LXGW WenKai TC","Kaiti TC","BiauKai",serif'], custom: ['自訂', '']
};
const COLORS = ['#b8562f', '#6b7a8f', '#3f6e5a', '#8a5a9c', '#c08a2b', '#2f5f8a', '#9c3d4f', '#4d4d4d'];
const NOTE_CATS = ['大綱', '人物', '設定', '素材', '其他'];
const PAIRS = { '「': '」', '『': '』', '“': '”', '‘': '’', '（': '）', '(': ')', '【': '】', '《': '》', '〈': '〉', '[': ']', '{': '}', '"': '"' };
const CLOSERS = new Set(Object.values(PAIRS).concat(['」', '』', '”', '’', '）', '】', '》', '〉']));
let SET = { ...DEF };
const C = { book: null, item: null, dirty: false, typedAt: 0, ro: false, fold: new Set(), drawer: false };
const txt = $('#txt'), edTitle = $('#edTitle'), scroller = $('#scroll'), measure = $('#measure');
const preTx = $('#preTx'), postTx = $('#postTx');

/* ================= UI kit ================= */
let toastT;
function toast(m, ms = 2200) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }
const SH = { stack: [] };
function renderTop() {
  const top = SH.stack[SH.stack.length - 1]; if (!top) return;
  $('#shT').textContent = top.title; $('#shBack').classList.toggle('hidden', SH.stack.length < 2);
  const b = $('#shB'); b.onclick = null; b.oninput = null; b.onchange = null; b.innerHTML = ''; top.build(b); b.scrollTop = top.st || 0;
}
function sheetOpen(title, build, cancel) {
  for (const e of SH.stack.splice(0)) e.cancel && e.cancel();
  SH.stack.push({ title, build, cancel }); $('#mask').classList.remove('hidden'); $('#sheet').classList.remove('hidden'); renderTop();
  return $('#shB');
}
function sheetPush(title, build, cancel) {
  const cur = SH.stack[SH.stack.length - 1]; if (cur) cur.st = $('#shB').scrollTop;
  SH.stack.push({ title, build, cancel }); renderTop(); return $('#shB');
}
function sheetBack() { const e = SH.stack.pop(); e && e.cancel && e.cancel(); if (SH.stack.length) renderTop(); else hideSheet(); }
function closeSheet() { while (SH.stack.length) { const e = SH.stack.pop(); e.cancel && e.cancel(); } hideSheet(); }
function hideSheet() { $('#mask').classList.add('hidden'); $('#sheet').classList.add('hidden'); $('#shB').innerHTML = ''; }
function settle() { const e = SH.stack[SH.stack.length - 1]; if (e) e.cancel = null; }
const sheetUp = () => SH.stack.length > 0;
$('#shX').onclick = closeSheet; $('#shBack').onclick = sheetBack; $('#mask').onclick = closeSheet;
// sheet-aware dialogs: push when a sheet is open (back returns), else open fresh
function dlg(title, build, cancel) { return (sheetUp() ? sheetPush : sheetOpen)(title, build, cancel); }
function done() { settle(); if (SH.stack.length > 1) sheetBack(); else closeSheet(); }
function pick(title, opts, note) { // opts: [[label, value, cls, sub]]
  return new Promise(res => dlg(title, b => {
    b.innerHTML = (note ? `<p class="note">${esc(note)}</p>` : '') + '<div class="grp">' + opts.map((o, i) => `<button class="r ${o[2] || ''}" data-i="${i}"><span class="l">${esc(o[0])}${o[3] ? `<small>${esc(o[3])}</small>` : ''}</span></button>`).join('') + '</div>';
    b.onclick = e => { const x = e.target.closest('[data-i]'); if (!x) return; done(); res(opts[+x.dataset.i][1]); };
  }, () => res(null)));
}
function ask(title, label, val = '', o = {}) {
  return new Promise(res => dlg(title, b => {
    b.innerHTML = `<div class="fld"><label>${esc(label)}</label>${o.multi ? `<textarea id="askV" class="${o.cls || ''}">${esc(val)}</textarea>` : `<input id="askV" value="${esc(val)}" ${o.num ? 'inputmode="numeric"' : ''} placeholder="${esc(o.ph || '')}">`}</div>${o.note ? `<p class="note">${o.note}</p>` : ''}<button class="btn pri" id="askOk" style="width:100%">確定</button>`;
    const v = b.querySelector('#askV'); setTimeout(() => { v.focus(); v.select && !o.multi && v.select(); }, 280);
    const ok = () => { done(); res(v.value.trim()); };
    b.querySelector('#askOk').onclick = ok; if (!o.multi) v.onkeydown = e => { if (e.key === 'Enter' && !e.isComposing) ok(); };
  }, () => res(null)));
}
function confirmBox(title, msg, okLabel = '確定', cls = 'pri') {
  return new Promise(res => dlg(title, b => {
    b.innerHTML = `<p class="note" style="font-size:15px">${esc(msg)}</p><div class="btns"><button class="btn" id="cfN">取消</button><button class="btn ${cls}" id="cfY">${esc(okLabel)}</button></div>`;
    b.querySelector('#cfN').onclick = () => { done(); res(false); };
    b.querySelector('#cfY').onclick = () => { done(); res(true); };
  }, () => res(false)));
}
/* popover menu */
let menuRes = null;
const menuCover = document.createElement('div'); menuCover.style.cssText = 'position:fixed;inset:0;z-index:44;display:none'; document.body.appendChild(menuCover);
function closeMenu(v) { $('#menu').classList.add('hidden'); menuCover.style.display = 'none'; const r = menuRes; menuRes = null; r && r(v ?? null); }
menuCover.onpointerdown = e => { e.preventDefault(); closeMenu(null); };
function menu(items, at) { // items: [{t, v, warn, ck}] | '-' | {h}
  closeMenu(null);
  return new Promise(res => {
    menuRes = res; const m = $('#menu');
    m.innerHTML = items.map((x, i) => x === '-' ? '<hr>' : x.h ? `<div class="mh">${esc(x.h)}</div>` : `<button data-i="${i}" class="${x.warn ? 'warn' : ''}">${esc(x.t)}${x.ck ? '<span class="ck">✓</span>' : ''}</button>`).join('');
    m.classList.remove('hidden'); menuCover.style.display = 'block';
    const W = innerWidth, H = innerHeight, r = m.getBoundingClientRect();
    let x, y;
    if (at && at.getBoundingClientRect) { const a = at.getBoundingClientRect(); x = a.right - r.width; y = a.bottom + 4; if (x < 8) x = a.left; }
    else { x = (at && at.x) || W / 2 - r.width / 2; y = (at && at.y) || H / 3; }
    x = Math.max(8, Math.min(x, W - r.width - 8)); if (y + r.height > H - 8) y = Math.max(8, H - r.height - 8);
    m.style.left = x + 'px'; m.style.top = y + 'px';
    m.onclick = e => { const b = e.target.closest('[data-i]'); if (b) closeMenu(items[+b.dataset.i].v); };
  });
}
function onHold(el, fn) {
  let t, sx, sy;
  el.addEventListener('pointerdown', e => { sx = e.clientX; sy = e.clientY; t = setTimeout(() => { t = null; fn(e); }, 480); });
  el.addEventListener('pointermove', e => { if (t && (Math.abs(e.clientX - sx) > 8 || Math.abs(e.clientY - sy) > 8)) { clearTimeout(t); t = undefined; } });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => el.addEventListener(k, () => { if (t) clearTimeout(t); }));
  el.addEventListener('contextmenu', e => { e.preventDefault(); if (t) clearTimeout(t); t = null; fn(e); });
  el.addEventListener('click', e => { if (t === null) { e.stopImmediatePropagation(); e.preventDefault(); t = undefined; } }, true);
}
function loadScript(src) { return new Promise((res, rej) => { const s = document.createElement('script'); s.src = src; s.onload = res; s.onerror = () => rej(new Error('載入失敗，請連網後再試')); document.head.appendChild(s); }); }
const pad2 = n => String(n).padStart(2, '0');
function fmtMD(t) { if (!t) return ''; const d = new Date(t), y = new Date().getFullYear(); return (d.getFullYear() !== y ? d.getFullYear() + '-' : '') + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()) + ' ' + pad2(d.getHours()) + ':' + pad2(d.getMinutes()); }
const fmtN = n => (n || 0).toLocaleString();
const escRe = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const safeName = s => (s || '未命名').replace(/[\\/:*?"<>|\n\r\t]/g, '_').trim().slice(0, 60) || '未命名';

/* ================= settings / look ================= */
async function loadSet() { const s = await metaGet('set', {}); SET = { ...DEF, ...s }; if (s.pt && !s.pl) migrateV1(s); applySet(); }
function migrateV1(s) { // v1 had pt/dark/ff
  SET.theme = s.dark || 'auto'; SET.pl = { white: 'white', paper: 'ivory', sepia: 'parch', green: 'green', blue: 'mist' }[s.pt] || 'white';
  SET.pd = s.pt === 'black' ? 'black' : 'night'; SET.font = s.ff === 'serif' ? 'serif' : 'sys'; SET.quick = DEF.quick;
}
async function saveSet() { await metaSet('set', SET); applySet(); }
function isDark() { return SET.theme === 'dark' || (SET.theme === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches); }
function applySet() {
  const h = document.documentElement, dark = isDark();
  h.dataset.theme = dark ? 'dark' : 'light';
  const key = dark ? SET.pd : SET.pl, p = PAPERS[key] || PAPERS.white;
  const bg = key === 'cl' ? SET.cl.bg : key === 'cd' ? SET.cd.bg : p[1], fg = key === 'cl' ? SET.cl.fg : key === 'cd' ? SET.cd.fg : p[2];
  const st = h.style;
  st.setProperty('--pbg', bg); st.setProperty('--pfg', fg);
  st.setProperty('--fs', SET.fs + 'px'); st.setProperty('--tfs', SET.tfs + 'px'); st.setProperty('--lh', SET.lh);
  st.setProperty('--ls', SET.ls + 'em'); st.setProperty('--mx', SET.mx + 'px'); st.setProperty('--ta', SET.tcenter ? 'center' : 'left');
  let ff = SET.font === 'custom' ? (SET.fontName ? `"${SET.fontName.replace(/"/g, '')}",var(--ui)` : 'var(--ui)') : FONTS[SET.font][1];
  if (SET.font === 'kai' && !$('#fontKai')) { const l = document.createElement('link'); l.id = 'fontKai'; l.rel = 'stylesheet'; l.href = 'https://fonts.googleapis.com/css2?family=LXGW+WenKai+TC:wght@400;700&display=swap'; document.head.appendChild(l); }
  st.setProperty('--ff', ff);
  document.querySelector('meta[name=theme-color]').content = bg;
  txt.classList.toggle('breathe', !!SET.breathe);
  $('#app').classList.toggle('noq', !SET.qbar);
  $('#dList').classList.toggle('compact', !!SET.compact);
  buildQbar(); fitMeasure(); requestAnimationFrame(autosize);
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applySet);

/* ================= daily count ================= */
let dailyCache = null;
const dayKey = (t = now()) => today(t - (SET.dayStart || 0) * 3600e3);
async function daily() { if (!dailyCache) dailyCache = await metaGet('daily', {}); return dailyCache; }
async function addDaily(n) { if (!n) return; const d = await daily(), k = dayKey(); d[k] = Math.max(0, (d[k] || 0) + n); await metaSet('daily', d); }
const wcOf = s => countBy(s || '', SET.wc);
function itemWords(it) { if (it.wm !== SET.wc || it.words == null) { it.words = wcOf(it.text); it.wm = SET.wc; } return it.words; }

/* ================= data ops ================= */
function markDirty() { C.dirty = true; metaSet('dirty', true); syncUI(); }
async function newBook(title, extra = {}) {
  const b = { id: uid(), title, color: COLORS[Math.floor(Math.random() * COLORS.length)], created: now(), u: now(), vu: now(), vols: [], goal: 0, del: 0, ...extra };
  await dbPut('books', b); markDirty(); return b;
}
async function saveBook(b, struct) { b.u = now(); if (struct) b.vu = now(); await dbPut('books', b); markDirty(); }
async function saveItemMeta(it) { it.u = now(); await dbPut('items', it); markDirty(); }
const sortedVols = b => (b.vols || []).slice().sort((a, c) => a.order - c.order);
const volOf = (b, it) => (it.volId && (b.vols || []).some(v => v.id === it.volId)) ? it.volId : null;
async function bookItems(b) { return live(await itemsOf(b.id)); }
// chapters in reading order: loose first, then each volume
async function readingOrder(b, all) {
  all = all || await bookItems(b); const chs = all.filter(x => x.kind === 'ch');
  const out = chs.filter(x => !volOf(b, x));
  for (const v of sortedVols(b)) out.push(...chs.filter(x => x.volId === v.id));
  return out;
}
async function addItem(opt = {}) { // {kind, vol, after, before, title, text, cat, open}
  const b = C.book; if (!b) return;
  const kind = opt.kind || 'ch', all = await bookItems(b);
  const ref = opt.after || opt.before || null;
  let volId = opt.vol !== undefined ? opt.vol : ref ? volOf(b, ref) : (SET.newPos === 'after' && C.item && C.item.kind === 'ch') ? volOf(b, C.item) : null;
  if (kind === 'ch' && opt.vol === undefined && !ref && SET.newPos === 'end') { const ro = await readingOrder(b, all); const last = ro[ro.length - 1]; volId = last ? volOf(b, last) : null; }
  const sib = kind === 'ch' ? all.filter(x => x.kind === 'ch' && volOf(b, x) === volId) : all.filter(x => x.kind === 'note' && (x.cat || '其他') === (opt.cat || '其他'));
  let at = sib.length;
  const anchor = ref || (kind === 'ch' && SET.newPos === 'after' && opt.vol === undefined ? C.item : null);
  if (anchor) { const i = sib.findIndex(x => x.id === anchor.id); if (i >= 0) at = opt.before ? i : i + 1; }
  const chCount = all.filter(x => x.kind === 'ch').length;
  const title = opt.title != null ? opt.title : (kind === 'ch' && SET.autoName ? `第${chCount + 1}章` : '');
  const text = opt.text || '';
  const it = { id: uid(), bookId: b.id, kind, title, volId: kind === 'ch' ? volId : null, cat: kind === 'note' ? (opt.cat || '其他') : undefined, ext: 'txt', ct: now(), order: 0, u: now(), tu: now(), del: 0, base: null, text, words: wcOf(text), wm: SET.wc };
  sib.splice(at, 0, it);
  for (let i = 0; i < sib.length; i++) if (sib[i].order !== i + 1 || sib[i] === it) { sib[i].order = i + 1; if (sib[i] !== it) await saveItemMeta(sib[i]); }
  await dbPut('items', it); markDirty();
  if (opt.open !== false) { await openItem(it.id); if (!it.title) setTimeout(() => edTitle.focus(), 60); else setTimeout(() => focusBody(true), 60); }
  renderDrawer();
  return it;
}
async function moveItem(it, dir) {
  const b = C.book, all = await bookItems(b);
  const sib = it.kind === 'ch' ? all.filter(x => x.kind === 'ch' && volOf(b, x) === volOf(b, it)) : all.filter(x => x.kind === 'note' && (x.cat || '其他') === (it.cat || '其他'));
  const i = sib.findIndex(x => x.id === it.id), j = i + dir; if (j < 0 || j >= sib.length) return toast(dir < 0 ? '已在最前' : '已在最後');
  [sib[i], sib[j]] = [sib[j], sib[i]];
  for (let k = 0; k < sib.length; k++) if (sib[k].order !== k + 1) { sib[k].order = k + 1; await saveItemMeta(sib[k]); }
  renderDrawer();
}

/* ================= editor ================= */
let saveT, titleT, snapAt = 0, lastWords = 0;
const isIndentDoc = () => SET.indent && C.item && C.item.kind === 'ch' && C.item.ext !== 'md';
function fitMeasure() {
  const cs = getComputedStyle(txt);
  for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'paddingTop', 'paddingLeft', 'paddingRight', 'wordBreak', 'overflowWrap', 'whiteSpace', 'tabSize']) measure.style[p] = cs[p];
  measure.style.paddingBottom = '0px'; measure.style.width = txt.clientWidth + 'px';
  fitGen++; padB = parseFloat(cs.paddingBottom) || 0;
  for (const el of [preTx, postTx]) for (const p of ['fontFamily', 'fontSize', 'fontWeight', 'lineHeight', 'letterSpacing', 'wordBreak', 'overflowWrap', 'tabSize', 'textAlign']) el.style[p] = cs[p];
}
/* ---------- windowed editing: long chapters keep only ~10k chars around the caret in the textarea;
   the rest is plain text above/below, so typing never re-lays out the whole chapter ---------- */
const WIN_ON = 16000, WIN_H = 5000, WIN_M = 900;
const W = { hasPre: false, hasPost: false, pre: '', post: '', wcPre: 0, wcPost: 0 };
const winOff = () => W.hasPre ? W.pre.length + 1 : 0;
const docText = () => (W.hasPre ? W.pre + '\n' : '') + txt.value + (W.hasPost ? '\n' + W.post : '');
const docEmpty = () => !txt.value && !W.hasPre && !W.hasPost;
const absSel = () => { const o = winOff(); return [o + txt.selectionStart, o + txt.selectionEnd]; };
let composing = false;
txt.addEventListener('compositionstart', () => { composing = true; });
txt.addEventListener('compositionend', () => { composing = false; setTimeout(winCheck, 0); });
function setDoc(text, caret = 0) {
  text = text || ''; caret = Math.max(0, Math.min(caret, text.length));
  let a = 0, z = text.length;
  if (text.length > WIN_ON) {
    a = caret - WIN_H <= 0 ? 0 : text.lastIndexOf('\n', caret - WIN_H) + 1;
    z = caret + WIN_H >= text.length ? text.length : text.indexOf('\n', caret + WIN_H); if (z < 0) z = text.length;
  }
  const hp = a > 0, ho = z < text.length, pre = hp ? text.slice(0, a - 1) : '', post = ho ? text.slice(z + 1) : '';
  if (pre !== W.pre || hp !== W.hasPre) { W.pre = pre; W.wcPre = hp ? wcOf(pre) : 0; preTx.textContent = pre; }
  if (post !== W.post || ho !== W.hasPost) { W.post = post; W.wcPost = ho ? wcOf(post) : 0; postTx.textContent = post; }
  W.hasPre = hp; W.hasPost = ho;
  preTx.classList.toggle('hidden', !hp); postTx.classList.toggle('hidden', !ho);
  txt.classList.toggle('win', ho); txt.classList.toggle('winpre', hp);
  txt.value = text.slice(a, z);
  return caret - a;
}
function setAbsSel(a, b = a) {
  const o = winOff();
  if (a < o || b > o + txt.value.length || (W.hasPre && a - o < WIN_M) || (W.hasPost && o + txt.value.length - b < WIN_M)) { const st = scroller.scrollTop; setDoc(docText(), a); scroller.scrollTop = st; }
  const o2 = winOff(); try { txt.setSelectionRange(a - o2, b - o2); } catch (e) {}
}
function winCheck() { // move the window when the caret gets near its edge
  if (composing || (!W.hasPre && !W.hasPost) || document.activeElement !== txt) return;
  const n = txt.value.length, a = txt.selectionStart, b = txt.selectionEnd;
  if ((W.hasPre && a < WIN_M) || (W.hasPost && n - b < WIN_M) || n > WIN_H * 5) {
    const [x, y] = absSel(), st = scroller.scrollTop; setDoc(docText(), x); scroller.scrollTop = st;
    const o = winOff(); txt.setSelectionRange(x - o, y - o); autosize();
  }
}
function tapStatic(e, post) {
  const el = post ? postTx : preTx;
  let off = post ? 0 : W.pre.length;
  const r = document.caretRangeFromPoint ? document.caretRangeFromPoint(e.clientX, e.clientY) : null;
  if (r && el.contains(r.startContainer) && r.startContainer.nodeType === 3) off = r.startOffset;
  else if (!r && document.caretPositionFromPoint) { const q = document.caretPositionFromPoint(e.clientX, e.clientY); if (q && el.contains(q.offsetNode)) off = q.offset; }
  const abs = post ? winOff() + txt.value.length + 1 + off : off;
  const st = scroller.scrollTop; setDoc(docText(), abs); scroller.scrollTop = st; autosize(); scroller.scrollTop = st;
  txt.focus({ preventScroll: true }); const o = winOff(); try { txt.setSelectionRange(abs - o, abs - o); } catch (x) {}
}
preTx.addEventListener('click', e => { if (!getSelection().toString()) tapStatic(e, false); });
postTx.addEventListener('click', e => { if (!getSelection().toString()) tapStatic(e, true); });
let fitGen = 0, padB = 0, cy = { g: -1, pre: '', h: 0, h0: 0 };
function measureH(v) { measure.value = v; measure.style.height = '0px'; return measure.scrollHeight; }
function autosize() {
  if (!txt.clientWidth) return;
  if (measure.style.width !== txt.clientWidth + 'px') fitMeasure();
  txt.style.height = Math.ceil(measureH(txt.value + '\n') + padB) + 'px';
  edTitle.style.height = 'auto'; edTitle.style.height = edTitle.scrollHeight + 'px';
}
// while typing: only grow, using the textarea's own height (no full re-measure of the whole chapter)
function growFast() {
  if (!txt.clientWidth) return;
  const sh = txt.scrollHeight;
  if (sh > txt.clientHeight + 1) txt.style.height = sh + 'px';
}
function caretY() { // y of caret line bottom inside scroller content
  const top = txt.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop;
  if (measure.style.width !== txt.clientWidth + 'px') fitMeasure();
  const v = txt.value, e = txt.selectionEnd, ps = v.lastIndexOf('\n', e - 1) + 1;
  if (!ps) return top + measureH(v.slice(0, e) || ' ');
  // height of everything before the caret's paragraph is cached; only the current paragraph is measured
  const pre = v.slice(0, ps);
  if (cy.g !== fitGen || cy.pre !== pre) {
    if (cy.g === fitGen && cy.pre && pre.length > cy.pre.length && pre.startsWith(cy.pre)) cy = { g: fitGen, pre, h: cy.h - cy.h0 + measureH(pre.slice(cy.pre.length)), h0: cy.h0 };
    else { const h0 = measureH(''); cy = { g: fitGen, pre, h: measureH(pre), h0 }; }
  }
  return top + cy.h - cy.h0 + measureH(v.slice(ps, e) || ' ');
}
function ensureCaret(center) {
  if (document.activeElement !== txt && !center) return;
  const y = caretY(), view = scroller.clientHeight, lh = SET.fs * SET.lh;
  if (SET.tw || center) scroller.scrollTop = Math.max(0, y - view * (center ? 0.4 : 0.42));
  else if (y > scroller.scrollTop + view - lh * 1.2) scroller.scrollTop = y - view + lh * 2.2;
  else if (y - lh < scroller.scrollTop) scroller.scrollTop = Math.max(0, y - lh * 2);
}
function focusBody(end) {
  txt.focus({ preventScroll: true });
  if (end) { if (W.hasPost) setAbsSel(docText().length); else { const n = txt.value.length; txt.setSelectionRange(n, n); } }
  if (isIndentDoc() && docEmpty()) insertText('　　');
  requestAnimationFrame(() => ensureCaret());
}
async function openItem(id, opt = {}) {
  await flush();
  const it = await dbGet('items', id); if (!it || it.del) return;
  if (!C.book || C.book.id !== it.bookId) { C.book = await dbGet('books', it.bookId); C.fold = new Set(await metaGet('fold:' + it.bookId, [])); }
  C.item = it; lastWords = wcOf(it.text); snapAt = now();
  const pos = opt.keepPos ? null : await metaGet('pos:' + id, null);
  setDoc(it.text || '', pos && pos.c != null ? pos.c : 0); edTitle.value = it.title || '';
  edTitle.placeholder = it.kind === 'note' ? '資料標題' : '標題';
  txt.readOnly = edTitle.readOnly = C.ro; $('#app').classList.toggle('ro', C.ro);
  $('#bkName').textContent = C.book.title || '未命名作品';
  showEmpty(false); updWC(); autosize();
  metaSet('last:' + it.bookId, id);
  scroller.scrollTop = pos ? pos.s || 0 : 0;
  if (pos && pos.c != null) try { const c = pos.c - winOff(); txt.setSelectionRange(c, c); } catch (e) {}
  if (C.drawer) markCur();
}
async function updWC() {
  const it = C.item; if (!it) { $('#wc').classList.add('hidden'); return; }
  const a = txt.selectionStart, b = txt.selectionEnd;
  const n = W.wcPre + wcOf(txt.value) + W.wcPost;
  $('#wc').textContent = a !== b && document.activeElement === txt ? `選取 ${fmtN(wcOf(txt.value.slice(a, b)))} / ${fmtN(n)}` : `字數：${fmtN(n)}`;
  $('#wc').classList.remove('hidden');
}
async function flush(why) {
  clearTimeout(saveT); const it = C.item; if (!it) return;
  const v = docText();
  if (v !== it.text) {
    const w = W.wcPre + wcOf(txt.value) + W.wcPost;
    if (it.kind === 'ch') await addDaily(w - lastWords);
    lastWords = w;
    const cur = await dbGet('items', it.id) || it;
    Object.assign(cur, { text: v, words: w, wm: SET.wc, tu: now() });
    C.item = cur; await dbPut('items', cur); markDirty();
    if (now() - snapAt > 5 * 60e3 || why) { snapAt = now(); await snap(cur, why || '自動'); }
    drawerSoon();
  }
  await metaSet('pos:' + it.id, { s: scroller.scrollTop, c: absSel()[0] });
}
async function saveTitle() {
  clearTimeout(titleT); const it = C.item; if (!it) return;
  const t = edTitle.value.replace(/\n/g, ' ').trim(); if (t === (it.title || '')) return;
  const cur = await dbGet('items', it.id) || it; cur.title = t; C.item = cur; await saveItemMeta(cur); drawerSoon();
}
let drawerT; function drawerSoon() { clearTimeout(drawerT); drawerT = setTimeout(() => { if (C.drawer) renderDrawer(); }, 600); }
function exec(c, a) { try { return document.execCommand ? document.execCommand(c, false, a) : false; } catch (e) { return false; } }
function insertText(s, back = 0) {
  if (txt.readOnly) return;
  if (document.activeElement !== txt) txt.focus({ preventScroll: true });
  if (!exec('insertText', s)) { const a = txt.selectionStart, b = txt.selectionEnd; txt.setRangeText(s, a, b, 'end'); txt.dispatchEvent(new Event('input')); }
  if (back) { const p = txt.selectionStart - back; txt.setSelectionRange(p, p); }
}
let typeRAF = 0, shrinkT, wcT, winT;
function wcSoon() { clearTimeout(wcT); wcT = setTimeout(updWC, 400); }
txt.addEventListener('input', e => {
  C.typedAt = now(); clearTimeout(saveT); saveT = setTimeout(() => flush(), 800);
  if (!typeRAF) typeRAF = requestAnimationFrame(() => { typeRAF = 0; growFast(); ensureCaret(); });
  if (!e.inputType || e.inputType.startsWith('delete') || e.inputType.startsWith('history')) { clearTimeout(shrinkT); shrinkT = setTimeout(autosize, 1500); }
  wcSoon();
  if (SET.autoHide && !$('#app').classList.contains('focus')) $('#app').classList.add('focus');
});
txt.addEventListener('beforeinput', e => {
  if (e.isComposing || txt.readOnly) return;
  const v = txt.value, a = txt.selectionStart, b = txt.selectionEnd;
  if (e.inputType === 'insertText' && e.data) {
    const d = e.data;
    if (SET.skip && a === b && CLOSERS.has(d) && v[a] === d && !(d === '"' && PAIRS[d] && v[a - 1] !== d && false)) { e.preventDefault(); txt.setSelectionRange(a + 1, a + 1); return; }
    if (SET.pair && d.length === 1 && PAIRS[d] && d !== '"') {
      e.preventDefault();
      if (a !== b) { const sel = v.slice(a, b); insertText(d + sel + PAIRS[d]); txt.setSelectionRange(a + 1, a + 1 + sel.length); }
      else insertText(d + PAIRS[d], 1);
      return;
    }
  }
  if (e.inputType === 'deleteContentBackward' && SET.pair && a === b && a > 0 && PAIRS[v[a - 1]] && v[a] === PAIRS[v[a - 1]]) {
    e.preventDefault(); txt.setSelectionRange(a - 1, a + 1); insertText(''); return;
  }
  if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') {
    e.preventDefault();
    let p = a;
    if (SET.skip && a === b) while (CLOSERS.has(v[p])) p++;
    if (p !== a) txt.setSelectionRange(p, p);
    if (SET.comma && a === b && v[p - 1] === '，') { txt.setSelectionRange(p - 1, p); insertText('。'); }
    insertText('\n' + (isIndentDoc() ? '　　' : ''));
  }
});
txt.addEventListener('focus', () => { if (isIndentDoc() && docEmpty() && !txt.readOnly) insertText('　　'); setTimeout(() => ensureCaret(), 350); });
txt.addEventListener('blur', () => { flush(); $('#app').classList.remove('focus'); updWC(); });
document.addEventListener('selectionchange', () => {
  if (document.activeElement !== txt) return;
  if (txt.selectionStart !== txt.selectionEnd) updWC(); else { wcSoon(); clearTimeout(winT); winT = setTimeout(winCheck, 120); }
  if (SET.tw && !typeRAF) typeRAF = requestAnimationFrame(() => { typeRAF = 0; ensureCaret(); });
});
edTitle.addEventListener('input', () => { autosize(); clearTimeout(titleT); titleT = setTimeout(saveTitle, 500); });
edTitle.addEventListener('blur', saveTitle);
edTitle.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); saveTitle(); txt.focus({ preventScroll: true }); setAbsSel(0); if (isIndentDoc() && docEmpty()) insertText('　　'); } });
let lastST = 0;
scroller.addEventListener('scroll', () => { const s = scroller.scrollTop; if (s < lastST - 24 || s < 10) $('#app').classList.remove('focus'); lastST = s; }, { passive: true });
window.addEventListener('resize', () => { fitMeasure(); autosize(); });
$('#btnUndo').onclick = () => { txt.focus({ preventScroll: true }); exec('undo'); };
onHold($('#btnUndo'), () => { txt.focus({ preventScroll: true }); exec('redo'); toast('重做'); });
$('#wc').onclick = () => statsSheet();
// keep layout above iOS keyboard
if (window.visualViewport) {
  const vv = visualViewport, app = $('#app');
  const fit = () => { const t = vv.offsetTop + 'px', h = vv.height + 'px'; if (app.style.top !== t) app.style.top = t; if (app.style.height !== h) app.style.height = h; if (document.activeElement === txt) requestAnimationFrame(() => ensureCaret()); };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
}
document.addEventListener('keydown', e => {
  const mod = e.metaKey || e.ctrlKey;
  if (mod && e.key === 'f') { e.preventDefault(); findSheet(); }
  else if (mod && e.key === 's') { e.preventDefault(); flush('手動').then(() => runSync(true)); }
  else if (mod && e.key === 'n' && e.shiftKey) { e.preventDefault(); addItem(); }
  else if (e.key === 'Escape') { if (!$('#menu').classList.contains('hidden')) closeMenu(null); else if (sheetUp()) sheetBack(); else if (C.drawer) drawer(false); }
});

/* ---------- quick bar ---------- */
const QI = {
  '@undo': ['復原', '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>'],
  '@redo': ['重做', '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>'],
  '@left': ['游標左移', '<path d="m15 6-6 6 6 6"/>'], '@right': ['游標右移', '<path d="m9 6 6 6-6 6"/>'],
  '@top': ['到開頭', '<path d="M6 5h12M12 19V9m-5 5 5-5 5 5"/>'], '@end': ['到結尾', '<path d="M6 19h12M12 5v10m-5-5 5 5 5-5"/>'],
  '@up': ['段落上移', '<path d="M12 19V5m-6 6 6-6 6 6"/>'], '@down': ['段落下移', '<path d="M12 5v14m-6-6 6 6 6-6"/>'],
  '@delp': ['刪除段落', '<path d="M4 7h16M10 11v6m4-6v6M6 7l1 13h10l1-13M9 7V4h6v3"/>'],
  '@find': ['查找', '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>'],
  '@fmt': ['一鍵排版', '<path d="M4 6h16M8 12h12M4 18h16"/>'], '@indent': ['段首縮排', '<path d="M3 8l4 4-4 4M11 6h10M11 12h10M11 18h10"/>'],
  '@date': ['插入日期', '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4m6-4v4"/>'],
  '@focus': ['專注', '<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/>'], '@kb': ['收起鍵盤', '<rect x="3" y="5" width="18" height="11" rx="2"/><path d="M7 9h1m3 0h2m3 0h1M8 12h8M10 20l2 2 2-2"/>']
};
function buildQbar() {
  const q = $('#qbar'); if (!q) return;
  const keys = (SET.quick || DEF.quick).split(/\s+/).filter(Boolean);
  q.innerHTML = keys.map((k, i) => k === '|' ? '<span class="sep"></span>' : QI[k] ? `<button data-i="${i}" aria-label="${QI[k][0]}"><svg viewBox="0 0 24 24">${QI[k][1]}</svg></button>` : `<button data-i="${i}" class="qke">${esc(k.replace('|', '').replace(/\$\{([^}]*)\}/g, (m, f) => fmtDate(new Date(), f)))}</button>`).join('');
  q._keys = keys;
}
function fmtDate(d, f) { return (f || 'yyyy-MM-dd').replace(/yyyy/g, d.getFullYear()).replace(/MM/g, pad2(d.getMonth() + 1)).replace(/dd/g, pad2(d.getDate())).replace(/HH/g, pad2(d.getHours())).replace(/mm/g, pad2(d.getMinutes())).replace(/ss/g, pad2(d.getSeconds())); }
$('#qbar').addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
$('#qbar').addEventListener('click', e => {
  const b = e.target.closest('[data-i]'); if (!b || !C.item) return;
  const k = $('#qbar')._keys[+b.dataset.i];
  if (QI[k]) return qAction(k);
  const s = k.replace(/\$\{([^}]*)\}/g, (m, f) => fmtDate(new Date(), f));
  const ci = s.indexOf('|');
  if (ci < 0) return insertText(s);
  const a = txt.selectionStart, z = txt.selectionEnd, L = s.slice(0, ci), R = s.slice(ci + 1);
  if (a !== z) { const sel = txt.value.slice(a, z); insertText(L + sel + R); txt.setSelectionRange(a + L.length, a + L.length + sel.length); }
  else insertText(L + R, R.length);
});
function paraRange(v, p) { const s = v.lastIndexOf('\n', p - 1) + 1; let e = v.indexOf('\n', p); if (e < 0) e = v.length; return [s, e]; }
function qAction(k) {
  const v = txt.value, a = txt.selectionStart;
  const keep = () => txt.focus({ preventScroll: true });
  if (k === '@undo') { keep(); exec('undo'); }
  else if (k === '@redo') { keep(); exec('redo'); }
  else if (k === '@left') { keep(); const p = Math.max(0, a - 1); txt.setSelectionRange(p, p); }
  else if (k === '@right') { keep(); const p = Math.min(v.length, txt.selectionEnd + 1); txt.setSelectionRange(p, p); }
  else if (k === '@top') { keep(); setAbsSel(0); scroller.scrollTop = 0; }
  else if (k === '@end') { keep(); setAbsSel(docText().length); ensureCaret(); }
  else if (k === '@find') findSheet();
  else if (k === '@fmt') fmtSheet();
  else if (k === '@date') insertText(fmtDate(new Date(), 'yyyy-MM-dd'));
  else if (k === '@focus') $('#app').classList.toggle('focus');
  else if (k === '@kb') txt.blur();
  else if (k === '@indent') { const [s] = paraRange(v, a); if (!/^[　 ]/.test(v.slice(s))) { keep(); txt.setSelectionRange(s, s); insertText('　　'); } }
  else if (k === '@delp') { const [s, e] = paraRange(v, a); keep(); if (e >= v.length && s > 0) txt.setSelectionRange(s - 1, e); else txt.setSelectionRange(s, Math.min(v.length, e + 1)); insertText(''); }
  else if (k === '@up' || k === '@down') {
    const [s, e] = paraRange(v, a), off = a - s, para = v.slice(s, e);
    if (k === '@up') { if (s === 0) return; const [ps] = paraRange(v, s - 1); keep(); txt.setSelectionRange(ps, e); insertText(para + '\n' + v.slice(ps, s - 1)); txt.setSelectionRange(ps + off, ps + off); }
    else { if (e >= v.length) return; const [, ne] = paraRange(v, e + 1); keep(); txt.setSelectionRange(s, ne); const nxt = v.slice(e + 1, ne); insertText(nxt + '\n' + para); const p = s + nxt.length + 1 + off; txt.setSelectionRange(p, p); }
    ensureCaret();
  }
}

/* ---------- empty states ---------- */
function showEmpty(on, kind) {
  const el = $('#empty'); el.classList.toggle('hidden', !on);
  $('#scroll').classList.toggle('hidden', on); $('#qbar').classList.toggle('hidden', on);
  if (on) { $('#wc').classList.add('hidden'); C.item = null; }
  if (!on) return;
  if (kind === 'nobook') {
    el.innerHTML = `<h2>歡迎使用純寫</h2><p style="margin:0 0 10px;line-height:1.7">一個安靜、專心寫作的地方。<br>資料存在這台裝置，可加密同步到你的 GitHub。</p>
      <button class="big pri" data-a="new">新建作品</button><button class="big" data-a="imp">匯入純純寫作備份</button><button class="big" data-a="sync">已在其他裝置寫過？設定同步</button>`;
  } else {
    el.innerHTML = `<h2>${esc(C.book ? C.book.title : '')}</h2><p style="margin:0 0 10px">這本作品還沒有篇章</p><button class="big pri" data-a="add">＋ 新篇章</button><button class="big" data-a="drawer">打開目錄</button>`;
  }
  el.onclick = async e => {
    const a = e.target.closest('[data-a]')?.dataset.a;
    if (a === 'new') newBookFlow(); else if (a === 'imp') importFlow(); else if (a === 'sync') syncSheet();
    else if (a === 'add') addItem({ kind: 'ch' }); else if (a === 'drawer') drawer(true);
  };
}

/* ================= drawer (篇章) ================= */
function drawer(on) {
  if (innerWidth >= 1100) { C.drawer = on; document.body.classList.toggle('dock', on); $('#drawer').classList.toggle('on', on); metaSet('dock', on); if (on) renderDrawer(true); setTimeout(() => { fitMeasure(); autosize(); }, 300); return; }
  document.body.classList.remove('dock');
  C.drawer = on;
  $('#drawer').classList.toggle('on', on); $('#drawer').setAttribute('aria-hidden', !on);
  const sc = $('#scrim');
  if (on) { flush(); txt.blur(); sc.classList.remove('hidden'); requestAnimationFrame(() => sc.classList.add('on')); renderDrawer(true); }
  else { sc.classList.remove('on'); setTimeout(() => { if (!C.drawer) sc.classList.add('hidden'); }, 260); }
}
$('#btnDrawer').onclick = () => drawer(!C.drawer);
$('#scrim').onclick = () => drawer(false);
function excerpt(s) { return (s || '').replace(/^[\s　]+/gm, '').replace(/\s*\n+\s*/g, ' ').slice(0, 90); }
function timeLine(it) {
  const u = '更新於 ' + fmtMD(it.tu || it.u), c = '創建於 ' + fmtMD(it.ct || it.u);
  return SET.timeShow === 'c' ? c : SET.timeShow === 'b' ? c + ' · ' + u : u;
}
function rowHTML(it) {
  const t = it.title || excerpt(it.text).slice(0, 18) || '未命名';
  return `<button class="di ${C.item && C.item.id === it.id ? 'cur' : ''}" data-id="${it.id}"><b class="${it.title ? '' : 'ph'}">${esc(t)}</b>${it.text ? `<p>${esc(excerpt(it.text))}</p>` : ''}<small>${timeLine(it)} · ${fmtN(itemWords(it))} 字${it.kind === 'note' ? ' · ' + esc(it.cat || '其他') : ''}</small></button>`;
}
async function renderDrawer(scrollCur) {
  const b = C.book, L = $('#dList');
  if (!b) { L.innerHTML = '<div class="note" style="padding:20px">還沒有作品</div>'; $('#dSub').textContent = ''; return; }
  const all = await bookItems(b), chs = all.filter(x => x.kind === 'ch'), notes = all.filter(x => x.kind === 'note');
  const vols = sortedVols(b), loose = chs.filter(x => !volOf(b, x));
  const total = chs.reduce((s, x) => s + itemWords(x), 0);
  $('#dSub').textContent = `${b.title || '未命名作品'} · ${chs.length} 篇 · ${fmtN(total)} 字`;
  let h = loose.map(rowHTML).join('');
  for (const v of vols) {
    const g = chs.filter(x => x.volId === v.id), f = C.fold.has(v.id);
    h += `<div class="dv ${f ? 'fold' : ''}" data-vol="${v.id}"><i class="arr">▾</i><span>${esc(v.title)}</span><em class="n">${g.length} 篇 · ${fmtN(g.reduce((s, x) => s + itemWords(x), 0))} 字</em><button class="m" data-vm="${v.id}">⋯</button></div>` + (f ? '' : g.map(rowHTML).join(''));
  }
  if (notes.length) {
    const f = C.fold.has('__notes');
    h += `<div class="dv ${f ? 'fold' : ''}" data-vol="__notes"><i class="arr">▾</i><span>資料</span><em class="n">${notes.length}</em><button class="m" data-vm="__notes">⋯</button></div>` + (f ? '' : notes.sort((a, c) => (NOTE_CATS.indexOf(a.cat) - NOTE_CATS.indexOf(c.cat)) || a.order - c.order).map(rowHTML).join(''));
  }
  L.innerHTML = h || '<div class="note" style="padding:24px 18px">還沒有篇章。按下方「＋ 新篇章」開始寫。</div>';
  L.querySelectorAll('.di').forEach(el => onHold(el, e => rowMenu(el.dataset.id, e)));
  if (scrollCur) markCur(true);
}
function markCur(scroll) {
  const L = $('#dList'); L.querySelectorAll('.di.cur').forEach(x => x.classList.remove('cur'));
  const el = C.item && L.querySelector(`[data-id="${C.item.id}"]`);
  if (el) { el.classList.add('cur'); if (scroll) el.scrollIntoView({ block: 'center' }); }
}
$('#dList').addEventListener('click', async e => {
  const vm = e.target.closest('[data-vm]'); if (vm) { e.stopPropagation(); return volMenu(vm.dataset.vm, vm); }
  const v = e.target.closest('[data-vol]');
  if (v) { const id = v.dataset.vol; C.fold.has(id) ? C.fold.delete(id) : C.fold.add(id); metaSet('fold:' + C.book.id, [...C.fold]); return renderDrawer(); }
  const r = e.target.closest('.di'); if (!r) return;
  await openItem(r.dataset.id); if (innerWidth < 1100) drawer(false);
});
$('#dAdd').onclick = async () => { await addItem({ kind: 'ch' }); if (innerWidth < 1100) drawer(false); };
$('#dSearch').onclick = () => findSheet({ scope: 'book' });
$('#dMore').onclick = async () => {
  const b = C.book; if (!b) return booksSheet();
  const r = await menu([
    { t: SET.compact ? '展開摘要' : '縮小', v: 'compact' }, { t: '收起所有卷', v: 'foldAll' }, { t: '展開所有卷', v: 'openAll' }, '-',
    { t: '書籍', v: 'books' }, { t: '在底部插入卷', v: 'vol' }, { t: '新增資料（大綱、人物…）', v: 'note' }, { t: '刪除所有空文章', v: 'empty' }, '-',
    { t: '合併成書導出', v: 'export' }, { t: '作品設定', v: 'book' }
  ], $('#dMore'));
  if (r === 'compact') { SET.compact = !SET.compact; await saveSet(); }
  if (r === 'foldAll') { C.fold = new Set([...sortedVols(b).map(v => v.id), '__notes']); metaSet('fold:' + b.id, [...C.fold]); }
  if (r === 'openAll') { C.fold = new Set(); metaSet('fold:' + b.id, []); }
  if (r === 'books') booksSheet();
  if (r === 'vol') { const t = await ask('新卷', '卷名', `第${(b.vols || []).length + 1}卷`); if (t) { b.vols = b.vols || []; b.vols.push({ id: uid(), title: t, order: Math.max(0, ...b.vols.map(x => x.order)) + 1 }); await saveBook(b, true); } }
  if (r === 'note') { const c = await pick('新增資料', NOTE_CATS.map(x => [x, x])); if (c) { await addItem({ kind: 'note', cat: c }); if (innerWidth < 1100) drawer(false); } }
  if (r === 'empty') {
    const em = (await bookItems(b)).filter(x => !(x.text || '').replace(/[\s　]/g, '') && !(x.title || '').trim());
    if (!em.length) toast('沒有空文章');
    else if (await confirmBox('刪除所有空文章', `共 ${em.length} 篇沒有標題也沒有內容，會移到回收站。`, '刪除', 'warn')) { for (const x of em) { x.del = now(); await saveItemMeta(x); } toast('已刪除 ' + em.length + ' 篇'); if (C.item && em.some(x => x.id === C.item.id)) await openFallback(); }
  }
  if (r === 'export') exportBookMenu(b);
  if (r === 'book') bookMenu(b.id);
  renderDrawer();
};
async function volMenu(vid, at) {
  const b = C.book;
  if (vid === '__notes') { const c = await pick('新增資料', NOTE_CATS.map(x => [x, x])); if (c) await addItem({ kind: 'note', cat: c }); return; }
  const vs = sortedVols(b), v = vs.find(x => x.id === vid); if (!v) return;
  const r = await menu([{ h: v.title }, { t: '在此卷新增篇章', v: 'add' }, { t: '重新命名', v: 'ren' }, { t: '上移', v: 'up' }, { t: '下移', v: 'down' }, { t: '匯出此卷 TXT', v: 'txt' }, '-', { t: '刪除卷（篇章保留）', v: 'del', warn: 1 }], at);
  if (!r) return;
  const i = vs.indexOf(v);
  if (r === 'add') { await addItem({ kind: 'ch', vol: vid }); if (innerWidth < 1100) drawer(false); return; }
  if (r === 'ren') { const t = await ask('重新命名', '卷名', v.title); if (!t) return; v.title = t; }
  if (r === 'up' || r === 'down') { const j = r === 'up' ? i - 1 : i + 1; if (j < 0 || j >= vs.length) return; [vs[i], vs[j]] = [vs[j], vs[i]]; vs.forEach((x, k) => { x.order = k + 1; }); }
  if (r === 'txt') { const chs = (await bookItems(b)).filter(x => x.kind === 'ch' && x.volId === vid); return share(new Blob([v.title + '\n\n' + chs.map(c => (c.title ? c.title + '\n\n' : '') + (c.text || '')).join('\n\n\n')], { type: 'text/plain;charset=utf-8' }), safeName(v.title) + '.txt'); }
  if (r === 'del') { if (!(await confirmBox('刪除「' + v.title + '」', '卷內篇章會移到最上方（不屬於任何卷）。', '刪除', 'warn'))) return; for (const x of await itemsOf(b.id)) if (x.volId === vid) { x.volId = null; await saveItemMeta(x); } b.vols = vs.filter(x => x !== v); }
  b.vols = vs.length && r !== 'del' ? vs : b.vols;
  await saveBook(b, true); renderDrawer();
}
async function rowMenu(id, ev) {
  const it = await dbGet('items', id); if (!it) return;
  const isCh = it.kind === 'ch', b = C.book;
  const items = [{ h: it.title || '未命名' }, { t: '重新命名', v: 'ren' }, { t: '上移', v: 'up' }, { t: '下移', v: 'down' }];
  if (isCh && (b.vols || []).length) items.push({ t: '移到卷…', v: 'mv' });
  if (!isCh) items.push({ t: '改分類', v: 'cat' });
  if (isCh) items.push({ t: '在上方插入篇章', v: 'ins0' }, { t: '在下方插入篇章', v: 'ins1' });
  items.push('-', { t: '歷史版本', v: 'hist' }, { t: '複製全文', v: 'copy' }, { t: '匯出…', v: 'exp' }, '-', { t: '刪除', v: 'del', warn: 1 });
  const r = await menu(items, { x: ev.clientX - 40, y: ev.clientY });
  if (!r) return;
  if (r === 'ren') { const t = await ask('重新命名', '標題', it.title || ''); if (t === null) return; it.title = t; await saveItemMeta(it); if (C.item && C.item.id === id) { C.item.title = t; edTitle.value = t; autosize(); } }
  if (r === 'up' || r === 'down') return moveItem(it, r === 'up' ? -1 : 1);
  if (r === 'mv') { const v = await pick('移到', [['不屬於任何卷', '__none'], ...sortedVols(b).map(v => [v.title, v.id])]); if (!v) return; it.volId = v === '__none' ? null : v; const sib = (await bookItems(b)).filter(x => x.kind === 'ch' && volOf(b, x) === it.volId && x.id !== it.id); it.order = (sib.length ? Math.max(...sib.map(x => x.order)) : 0) + 1; await saveItemMeta(it); }
  if (r === 'cat') { const c = await pick('改分類', NOTE_CATS.map(x => [x, x])); if (!c) return; it.cat = c; await saveItemMeta(it); }
  if (r === 'ins0' || r === 'ins1') { await addItem(r === 'ins0' ? { kind: 'ch', before: it } : { kind: 'ch', after: it }); if (innerWidth < 1100) drawer(false); return; }
  if (r === 'hist') return histSheet(it);
  if (r === 'copy') { await copyText((it.title ? it.title + '\n\n' : '') + (it.text || '')); }
  if (r === 'exp') return exportItemMenu(it);
  if (r === 'del') {
    if (!(await confirmBox('刪除「' + (it.title || '未命名') + '」', '會移到回收站（設定 → 資料 → 回收站），可以復原。', '刪除', 'warn'))) return;
    await snap(it, '刪除前'); it.del = now(); await saveItemMeta(it); toast('已移到回收站');
    if (C.item && C.item.id === id) await openFallback(id);
  }
  renderDrawer();
}
async function openFallback(goneId) {
  const b = C.book; if (!b) return showEmpty(true, 'nobook');
  const ro = await readingOrder(b); const all = await bookItems(b);
  const next = ro[0] || all[0];
  if (next) { C.item = null; await openItem(next.id); } else { C.item = null; showEmpty(true, 'nochap'); }
}
// edge swipe to open, swipe left to close
(() => {
  let sx = null, sy = 0, from = '';
  addEventListener('touchstart', e => { const t = e.touches[0]; sx = null; if (!C.drawer && t.clientX < 22 && !sheetUp()) { sx = t.clientX; sy = t.clientY; from = 'edge'; } else if (C.drawer && e.target.closest('#drawer,#scrim')) { sx = t.clientX; sy = t.clientY; from = 'drawer'; } }, { passive: true });
  addEventListener('touchmove', e => { if (sx == null) return; const t = e.touches[0], dx = t.clientX - sx, dy = Math.abs(t.clientY - sy); if (dy > 40) { sx = null; return; } if (from === 'edge' && dx > 50) { sx = null; drawer(true); } if (from === 'drawer' && dx < -70) { sx = null; drawer(false); } }, { passive: true });
})();

/* ================= books ================= */
async function liveBooks() { return (await dbAll('books')).filter(b => !b.del).sort((a, c) => (c.lastOpen || c.u || 0) - (a.lastOpen || a.u || 0)); }
async function openBook(id, itemId) {
  await flush();
  const b = await dbGet('books', id); if (!b) return;
  b.lastOpen = now(); await dbPut('books', b); await metaSet('lastBook', id);
  C.book = b; C.item = null; C.fold = new Set(await metaGet('fold:' + id, []));
  $('#bkName').textContent = b.title || '未命名作品';
  const all = await bookItems(b), last = itemId || await metaGet('last:' + id, null);
  const target = all.find(x => x.id === last) || (await readingOrder(b, all))[0] || all[0];
  if (target) await openItem(target.id); else showEmpty(true, 'nochap');
  renderDrawer(C.drawer);
}
$('#bkName').onclick = () => booksSheet();
async function booksSheet() {
  await flush();
  const books = await liveBooks();
  const counts = {}; for (const b of books) { const its = (await bookItems(b)).filter(x => x.kind === 'ch'); counts[b.id] = [its.length, its.reduce((s, x) => s + itemWords(x), 0)]; }
  sheetOpen('書籍', body => {
    body.innerHTML = (books.length ? books.map(b => `<div class="bkr" data-id="${b.id}"><span class="cv" style="background:${esc(b.color || '#6b7a8f')}">${esc((b.title || '書').trim().slice(0, 1))}</span><span class="l"><b>${esc(b.title || '未命名作品')}</b><small>${counts[b.id][0]} 篇 · ${fmtN(counts[b.id][1])} 字 · ${fmtMD(b.u)}${b.syncedAt ? ' · 已同步' : ''}</small></span>${C.book && C.book.id === b.id ? '<span class="ck">✓</span>' : ''}<button class="m" data-m="${b.id}">⋯</button></div>`).join('') : '<p class="note">還沒有作品。</p>') +
      `<div class="btns"><button class="btn pri" id="bkNew">＋ 新作品</button><button class="btn" id="bkImp">匯入</button></div><p class="gn">匯入支援：純純寫作的 .pwb 完整備份、「匯出全部內容」的 ZIP、資料夾 ZIP、TXT / MD。</p>`;
    body.onclick = async e => {
      const m = e.target.closest('[data-m]'); if (m) { e.stopPropagation(); return bookMenu(m.dataset.m, m); }
      if (e.target.closest('#bkNew')) return newBookFlow();
      if (e.target.closest('#bkImp')) return importFlow();
      const r = e.target.closest('.bkr'); if (r) { closeSheet(); openBook(r.dataset.id); }
    };
  });
}
async function newBookFlow() {
  const t = await ask('新作品', '作品名稱', '', { ph: '例如：長夜' }); if (!t) return;
  const b = await newBook(t); closeSheet(); await openBook(b.id); await addItem({ kind: 'ch' });
}
async function bookMenu(id, at) {
  const b = await dbGet('books', id); if (!b) return;
  const opts = [{ h: b.title }, { t: '重新命名', v: 'ren' }, { t: '封面顏色', v: 'color' }, { t: '作品簡介', v: 'desc' }, { t: '目標字數', v: 'goal' }, { t: '合併導出…', v: 'exp' }, { t: '明文副本給 Claude' + (b.plain ? '（已開）' : ''), v: 'plain', ck: !!b.plain }, { t: '此書回收站', v: 'bin' }, '-', { t: '刪除作品', v: 'del', warn: 1 }];
  const r = at ? await menu(opts, at) : await pick(b.title, opts.filter(x => x.v).map(x => [x.t, x.v, x.warn ? 'warn' : '']));
  if (!r) return;
  if (r === 'ren') { const t = await ask('重新命名', '作品名稱', b.title); if (t) { b.title = t; await saveBook(b); } }
  if (r === 'color') return dlg('封面顏色', body => {
    body.innerHTML = '<div class="seg" style="gap:12px;padding:6px 2px">' + COLORS.map(c => `<button data-c="${c}" style="background:${c};width:48px;height:48px;border-radius:12px;border:3px solid ${b.color === c ? 'var(--acc)' : 'transparent'}"></button>`).join('') + '</div>';
    body.onclick = async e => { const x = e.target.closest('[data-c]'); if (!x) return; b.color = x.dataset.c; await saveBook(b); done(); afterBook(b); };
  });
  if (r === 'desc') { const t = await ask('作品簡介', '簡介', b.desc || '', { multi: true }); if (t !== null) { b.desc = t; await saveBook(b); } }
  if (r === 'goal') { const t = await ask('目標字數', '這本作品預計寫多少字（0 = 不設定）', b.goal || '', { num: true }); if (t !== null) { b.goal = parseInt(t.replace(/\D/g, '')) || 0; await saveBook(b); } }
  if (r === 'exp') return exportBookMenu(b);
  if (r === 'plain') {
    if (!b.plain) {
      if (S.kind !== 'dbx') return toast('要先在 設定 → 雲端同步 連上 Dropbox');
      if (!(await confirmBox('明文副本給 Claude', '每次同步時，這本書的全文會另存一份「沒有加密」的 Markdown 到 Dropbox：純寫/_Claude/' + plainName(b.title) + '.md，讓 Claude 讀得到。加密的同步資料不變。關掉時會刪掉這份副本。', '開啟'))) return;
    }
    b.plain = !b.plain; await saveBook(b); toast(b.plain ? '已開啟，同步後會出現在 Dropbox 純寫/_Claude' : '已關閉，下次同步會刪掉明文副本'); autoSync();
  }
  if (r === 'bin') return openBin(b);
  if (r === 'del') {
    if (!(await confirmBox('刪除「' + b.title + '」', '整本作品會移到回收站，可以復原。', '刪除', 'warn'))) return;
    b.del = now(); await saveBook(b); toast('已移到回收站');
    if (C.book && C.book.id === b.id) { const nb = (await liveBooks())[0]; if (nb) await openBook(nb.id); else { C.book = null; $('#bkName').textContent = '純寫'; showEmpty(true, 'nobook'); } }
  }
  afterBook(b);
}
async function afterBook(b) { if (C.book && C.book.id === b.id) { C.book = await dbGet('books', b.id) || C.book; $('#bkName').textContent = C.book.title; } if (sheetUp() && SH.stack[0].title === '書籍') { closeSheet(); booksSheet(); } renderDrawer(); }

/* ================= top more menu ================= */
$('#btnMore').onclick = async () => {
  if (!C.book) return settingsSheet();
  const has = !!C.item;
  const r = await menu([
    ...(has ? [{ t: '查找與替換', v: 'find' }, { t: '歷史版本', v: 'hist' }, { t: '一鍵排版', v: 'fmt' }, '-'] : []),
    { t: '打字機模式', v: 'tw', ck: SET.tw }, { t: '打字時隱藏頂欄', v: 'ah', ck: SET.autoHide }, { t: '唯讀模式', v: 'ro', ck: C.ro }, '-',
    ...(has ? [{ t: '匯出本篇…', v: 'exp' }] : []), { t: '合併成書導出…', v: 'bexp' }, { t: '寫作統計', v: 'stats' }, { t: '設定', v: 'set' }
  ], $('#btnMore'));
  if (r === 'find') findSheet();
  if (r === 'hist') histSheet(C.item);
  if (r === 'fmt') fmtSheet();
  if (r === 'tw') { SET.tw = !SET.tw; await saveSet(); toast(SET.tw ? '打字機模式：游標保持在畫面中段' : '已關閉打字機模式'); }
  if (r === 'ah') { SET.autoHide = !SET.autoHide; await saveSet(); }
  if (r === 'ro') { C.ro = !C.ro; txt.readOnly = edTitle.readOnly = C.ro; $('#app').classList.toggle('ro', C.ro); if (C.ro) txt.blur(); toast(C.ro ? '唯讀模式：不會誤觸改到內容' : '已關閉唯讀'); }
  if (r === 'exp') exportItemMenu(C.item);
  if (r === 'bexp') exportBookMenu(C.book);
  if (r === 'stats') statsSheet();
  if (r === 'set') settingsSheet();
};

/* ================= find & replace ================= */
const F = { q: '', r: '', scope: 'ch', ic: true, re: false };
async function findSheet(init = {}) {
  await flush(); Object.assign(F, init);
  const selTxt = document.activeElement === txt && txt.selectionStart !== txt.selectionEnd ? txt.value.slice(txt.selectionStart, txt.selectionEnd) : '';
  if (selTxt && selTxt.length < 60 && !selTxt.includes('\n')) F.q = selTxt;
  if (!C.item && F.scope === 'ch') F.scope = 'book';
  let hits = [], sel = new Set(), runT;
  sheetOpen('查找與替換', body => {
    body.innerHTML = `<div class="fld" style="margin-top:2px"><input id="fq" placeholder="查找" value="${esc(F.q)}" enterkeyhint="search" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="fld"><input id="fr" placeholder="替換為（可留空）" value="${esc(F.r)}" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
      <div class="chips">${[['ch', '當前篇章'], ['book', '當前書'], ['all', '全部書']].map(([k, n]) => `<button class="chip ${F.scope === k ? 'on' : ''}" data-sc="${k}">${n}</button>`).join('')}<button class="chip ${F.ic ? 'on' : ''}" data-op="ic">忽略大小寫</button><button class="chip ${F.re ? 'on' : ''}" data-op="re">正規表示式</button></div>
      <div class="note" id="fn"></div><div id="fl"></div>
      <div class="btns" id="fb" style="position:sticky;bottom:0;background:var(--sbg);padding:10px 0 2px;margin-top:6px"><button class="btn" id="fAll">全選</button><button class="btn" id="fInv">反選</button><button class="btn pri" id="fDo">替換</button></div>`;
    const q = body.querySelector('#fq'); setTimeout(() => { q.focus(); q.select(); }, 280);
    body.oninput = e => { if (e.target.id === 'fq') { F.q = e.target.value; clearTimeout(runT); runT = setTimeout(run, 220); } if (e.target.id === 'fr') F.r = e.target.value; };
    body.onclick = async e => {
      const sc = e.target.closest('[data-sc]'), op = e.target.closest('[data-op]');
      if (sc) { F.scope = sc.dataset.sc; body.querySelectorAll('[data-sc]').forEach(x => x.classList.toggle('on', x === sc)); return run(); }
      if (op) { F[op.dataset.op] = !F[op.dataset.op]; op.classList.toggle('on'); return run(); }
      if (e.target.closest('#fAll')) { hits.forEach((_, i) => sel.add(i)); return draw(); }
      if (e.target.closest('#fInv')) { hits.forEach((_, i) => sel.has(i) ? sel.delete(i) : sel.add(i)); return draw(); }
      if (e.target.closest('#fDo')) return doReplace();
      const ck = e.target.closest('input[type=checkbox]'); if (ck) { const i = +ck.dataset.i; ck.checked ? sel.add(i) : sel.delete(i); return count(); }
      const h = e.target.closest('.hit'); if (h) { const x = hits[+h.dataset.i]; closeSheet(); await jumpTo(x.it.id, x.i, x.len); }
    };
    run();
  });
  function regex() {
    if (!F.q) return null;
    try { return new RegExp(F.re ? F.q : escRe(F.q), 'g' + (F.ic ? 'i' : '') + 'u'); } catch (e) { return 'bad'; }
  }
  async function run() {
    const fn = $('#fn'); if (!fn) return; hits = []; sel = new Set();
    const re = regex();
    if (!re) { fn.textContent = ''; $('#fl').innerHTML = ''; return count(); }
    if (re === 'bad') { fn.textContent = '正規表示式寫法有誤'; $('#fl').innerHTML = ''; return count(); }
    let items;
    if (F.scope === 'ch') items = [{ ...C.item, text: docText() }];
    else if (F.scope === 'book') items = await bookItems(C.book);
    else { items = []; for (const b of await liveBooks()) items.push(...(await bookItems(b)).map(x => ({ ...x, _bt: b.title }))); }
    if (F.scope !== 'ch' && C.book) { const ro = await readingOrder(C.book); const ord = new Map(ro.map((x, i) => [x.id, i])); items.sort((a, c) => (a.bookId === c.bookId ? (ord.get(a.id) ?? 1e9) - (ord.get(c.id) ?? 1e9) : 0)); }
    for (const it of items) {
      const s = it.text || ''; re.lastIndex = 0; let m;
      while ((m = re.exec(s))) { if (!m[0].length) { re.lastIndex++; continue; } hits.push({ it, i: m.index, len: m[0].length, m: m[0] }); if (hits.length >= 3000) break; }
      if (hits.length >= 3000) break;
    }
    hits.forEach((_, i) => sel.add(i)); draw();
  }
  function draw() {
    const fl = $('#fl'); if (!fl) return;
    const show = hits.slice(0, 400);
    fl.innerHTML = show.map((h, i) => { const s = h.it.text || '', a = Math.max(0, h.i - 22), z = h.i + h.len; return `<label class="hit" data-i="${i}"><input type="checkbox" data-i="${i}" ${sel.has(i) ? 'checked' : ''}><span class="tx"><small>${esc(h.it._bt ? h.it._bt + ' · ' : '')}${esc(h.it.title || '未命名')}</small><p>${a > 0 ? '…' : ''}${esc(s.slice(a, h.i).replace(/\n/g, ' '))}<mark>${esc(h.m)}</mark>${esc(s.slice(z, z + 36).replace(/\n/g, ' '))}</p></span></label>`; }).join('') + (hits.length > 400 ? `<p class="note">只列出前 400 筆，替換時仍包含全部已勾選的 ${hits.length} 筆。</p>` : '');
    count();
  }
  function count() { const fn = $('#fn'); if (!fn) return; fn.textContent = F.q ? (hits.length ? `找到 ${hits.length}${hits.length >= 3000 ? '+' : ''} 處，已選 ${sel.size} 處。點一筆可跳過去。` : '找不到') : '輸入要查找的文字'; const d = $('#fDo'); if (d) { d.textContent = sel.size ? `替換 ${sel.size} 處` : '替換'; d.disabled = !sel.size; } }
  async function doReplace() {
    if (!sel.size) return;
    if (C.ro) return toast('唯讀模式中，先關閉唯讀');
    const re = regex(); if (!re || re === 'bad') return;
    const one = new RegExp(re.source, re.flags.replace('g', ''));
    const by = new Map(); [...sel].sort((a, b) => a - b).forEach(i => { const h = hits[i]; if (!by.has(h.it.id)) by.set(h.it.id, []); by.get(h.it.id).push(h); });
    if (sel.size > 20 && !(await confirmBox('確認替換', `將在 ${by.size} 篇中替換 ${sel.size} 處。替換前會自動存一個歷史版本。`, '替換'))) return;
    let n = 0;
    for (const [id, hs] of by) {
      const cur = await dbGet('items', id); let s = C.item && C.item.id === id ? docText() : cur.text || '';
      await snap({ ...cur, text: s }, '替換前');
      for (const h of hs.sort((a, b) => b.i - a.i)) { if (s.substr(h.i, h.len) !== h.m) continue; const rep = F.re ? h.m.replace(one, F.r) : F.r; s = s.slice(0, h.i) + rep + s.slice(h.i + h.len); n++; }
      if (C.item && C.item.id === id) { setDoc(s, absSel()[0]); lastWords = wcOf(s); autosize(); updWC(); }
      Object.assign(cur, { text: s, words: wcOf(s), wm: SET.wc, tu: now() }); await dbPut('items', cur);
      if (C.item && C.item.id === id) C.item = cur;
    }
    markDirty(); toast(`已替換 ${n} 處，可從歷史版本還原`); drawerSoon(); run();
  }
}
async function jumpTo(id, i, len) {
  if (!C.item || C.item.id !== id) await openItem(id, { keepPos: true });
  txt.focus({ preventScroll: true }); setAbsSel(i, i + len); autosize();
  requestAnimationFrame(() => ensureCaret(true));
}

/* ================= history ================= */
async function histSheet(it) {
  if (!it) return; await flush();
  const isCur = () => C.item && C.item.id === it.id;
  const curText = async () => isCur() ? docText() : ((await dbGet('items', it.id)) || it).text || '';
  delete _snapH[it.id]; let hs = (await dbIdx('hist', 'itemId', it.id)).sort((a, b) => b.t - a.t);
  const ct = await curText(), cw = wcOf(ct);
  sheetOpen('歷史版本', body => {
    body.innerHTML = `<p class="note">${esc(it.title || '未命名')} · 目前 ${fmtN(cw)} 字。寫作時每 5 分鐘、切換篇章、排版、替換與同步前都會自動存一份，最多保留 150 份。</p>
      <button class="btn" id="hSave" style="width:100%;margin:6px 0 4px">＋ 存目前版本</button>` +
      (hs.length ? hs.map((h, i) => { const d = wcOf(h.text) - cw; return `<button class="hrow" data-i="${i}"><small>${fmtMD(h.t)} · ${fmtN(wcOf(h.text))} 字（${d > 0 ? '比目前多 ' + fmtN(d) : d < 0 ? '比目前少 ' + fmtN(-d) : '字數相同'}）${h.why ? ' · ' + esc(h.why) : ''}</small><p>${esc(excerpt(h.text))}</p></button>`; }).join('') : '<p class="note" style="text-align:center;padding:30px 0">還沒有歷史版本</p>');
    body.onclick = async e => {
      if (e.target.closest('#hSave')) { await snap({ ...((await dbGet('items', it.id)) || it), text: await curText() }, '手動'); toast('已存一個版本'); hs = (await dbIdx('hist', 'itemId', it.id)).sort((a, b) => b.t - a.t); return renderTop(); }
      const x = e.target.closest('[data-i]'); if (x) histView(it, hs[+x.dataset.i], await curText());
    };
  });
}
function diffHTML(oldT, newT) {
  const ops = diffLines(oldT, newT), out = [];
  for (let i = 0; i < ops.length; i++) {
    const [op, l] = ops[i];
    if (op === 0) {
      let j = i; while (j < ops.length && ops[j][0] === 0) j++;
      const run = ops.slice(i, j).map(x => x[1]);
      if (run.length > 5) { out.push(...run.slice(0, i === 0 ? 0 : 2).map(t => `<span class="same">${esc(t) || '&nbsp;'}</span>`)); out.push(`<span class="gap">⋯ ${run.length - (i === 0 ? 0 : 2) - (j === ops.length ? 0 : 2)} 段相同 ⋯</span>`); if (j < ops.length) out.push(...run.slice(-2).map(t => `<span class="same">${esc(t) || '&nbsp;'}</span>`)); }
      else out.push(...run.map(t => `<span class="same">${esc(t) || '&nbsp;'}</span>`));
      i = j - 1;
    } else out.push(op < 0 ? `<del>${esc(l) || '&nbsp;'}</del>` : `<ins>${esc(l) || '&nbsp;'}</ins>`);
  }
  return out.join('');
}
function histView(it, h, cur) {
  let mode = 'diff';
  sheetPush(fmtMD(h.t), body => {
    body.innerHTML = `<div class="seg" style="margin-bottom:10px"><button data-m="diff" class="${mode === 'diff' ? 'on' : ''}">與目前對照</button><button data-m="full" class="${mode === 'full' ? 'on' : ''}">此版本全文</button></div>
      ${mode === 'diff' ? `<p class="gn" style="margin:0 2px 8px">紅色刪除線＝這個版本有、目前沒有；綠色＝目前新增的段落。</p><div class="diff">${h.text === cur ? '<span class="gap">與目前內容相同</span>' : diffHTML(h.text, cur)}</div>` : `<div class="prev">${esc(h.text)}</div>`}
      <div class="btns"><button class="btn" id="hvCopy">另存為新篇章</button><button class="btn pri" id="hvRes">還原成此版本</button></div>`;
    body.onclick = async e => {
      const m = e.target.closest('[data-m]'); if (m) { mode = m.dataset.m; return renderTop(); }
      if (e.target.closest('#hvRes')) {
        if (C.ro) return toast('唯讀模式中，先關閉唯讀');
        const c = await dbGet('items', it.id); await snap({ ...c, text: C.item && C.item.id === it.id ? docText() : c.text }, '還原前');
        if (C.item && C.item.id === it.id) { txt.focus({ preventScroll: true }); txt.select(); insertText(h.text); txt.blur(); await flush(); }
        else { Object.assign(c, { text: h.text, words: wcOf(h.text), wm: SET.wc, tu: now() }); await dbPut('items', c); markDirty(); }
        closeSheet(); toast('已還原，按復原鍵可撤回'); drawerSoon();
      }
      if (e.target.closest('#hvCopy')) { closeSheet(); await addItem({ kind: it.kind, cat: it.cat, after: it.kind === 'ch' ? it : null, title: (it.title || '未命名') + '（' + fmtMD(h.t) + '）', text: h.text }); toast('已另存'); }
    };
  });
}

/* ================= one-tap format ================= */
async function fmtSheet() {
  if (!C.item) return; await flush();
  const o = { ...(await metaGet('fmtOpt', { indent: 'add', blank: 0, space: false, punct: true, conv: '' })), scope: 'ch' };
  sheetOpen('一鍵排版', body => {
    const seg = (k, opts) => `<div class="seg" data-k="${k}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(o[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div>`;
    body.innerHTML = `<div class="gt">段首</div><div class="grp"><div class="r">${seg('indent', [['add', '空兩格'], ['none', '頂格'], ['keep', '不變']])}</div></div>
      <div class="gt">段落間距</div><div class="grp"><div class="r">${seg('blank', [[0, '不空行'], [1, '空一行']])}</div></div>
      <div class="gt">其他</div><div class="grp">
        <button class="r" data-t="punct"><span class="l">半形標點轉全形<small>中文旁的 , . ? ! : ; ( ) 轉成 ，。？！：；（），... 轉 ……</small></span><span class="tg ${o.punct ? 'on' : ''}"></span></button>
        <button class="r" data-t="space"><span class="l">中英文之間加空格<small>例如「用iPhone寫」→「用 iPhone 寫」</small></span><span class="tg ${o.space ? 'on' : ''}"></span></button>
        <div class="r"><span class="l">繁簡轉換</span>${seg('conv', [['', '不轉'], ['tw', '轉繁體'], ['cn', '轉簡體']])}</div></div>
      <div class="gt">範圍</div><div class="grp"><div class="r">${seg('scope', [['ch', '本篇'], ['book', '整本書']])}</div></div>
      <p class="gn">一律會刪除多餘空行與行尾空白。排版前自動存歷史版本，本篇也可以直接按復原鍵撤回。</p>
      <button class="btn pri" id="fmGo" style="width:100%;margin-top:14px">排版</button>`;
    body.onclick = async e => {
      const sb = e.target.closest('.seg [data-v]'); if (sb) { const k = sb.parentElement.dataset.k; o[k] = k === 'blank' ? +sb.dataset.v : sb.dataset.v; sb.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sb)); return; }
      const t = e.target.closest('[data-t]'); if (t) { o[t.dataset.t] = !o[t.dataset.t]; t.querySelector('.tg').classList.toggle('on'); return; }
      if (e.target.closest('#fmGo')) { const { scope, ...save } = o; await metaSet('fmtOpt', save); closeSheet(); applyFormat(o); }
    };
  });
}
let _occ = {};
async function convText(s, to) {
  if (!to) return s;
  if (!G.OpenCC) { toast('載入繁簡字典…'); await loadScript('../vendor/opencc-full.js'); }
  _occ[to] = _occ[to] || (to === 'tw' ? OpenCC.Converter({ from: 'cn', to: 'tw' }) : OpenCC.Converter({ from: 'tw', to: 'cn' }));
  return _occ[to](s);
}
async function applyFormat(o) {
  if (C.ro) return toast('唯讀模式中，先關閉唯讀');
  try {
    const one = async s => convText(formatText(s, o), o.conv);
    if (o.scope === 'book') {
      const its = await bookItems(C.book); let n = 0;
      for (const it of its) {
        const src = C.item && C.item.id === it.id ? docText() : it.text || ''; const out = await one(src);
        const t2 = o.conv ? await convText(it.title || '', o.conv) : it.title;
        if (out === src && t2 === it.title) continue;
        await snap({ ...it, text: src }, '排版前'); n++;
        if (C.item && C.item.id === it.id) { setDoc(out, 0); edTitle.value = t2 || ''; lastWords = wcOf(out); autosize(); }
        Object.assign(it, { text: out, title: t2, words: wcOf(out), wm: SET.wc, tu: now(), u: now() }); await dbPut('items', it);
        if (C.item && C.item.id === it.id) C.item = it;
      }
      markDirty(); toast(n ? `已排版 ${n} 篇，可從各篇歷史版本還原` : '已經是整齊的了');
    } else {
      const cur0 = docText(), out = await one(cur0);
      if (out === cur0) return toast('已經是整齊的了');
      await snap({ ...C.item, text: cur0 }, '排版前');
      txt.focus({ preventScroll: true }); txt.select(); insertText(out); txt.blur(); await flush();
      if (o.conv && edTitle.value) { edTitle.value = await convText(edTitle.value, o.conv); await saveTitle(); }
      toast('已排版，按復原鍵可撤回');
    }
    updWC(); drawerSoon();
  } catch (e) { toast(e.message || String(e), 3500); }
}

/* ================= stats ================= */
async function statsSheet() {
  await flush();
  const d = await daily(), td = d[dayKey()] || 0, goal = SET.goal || 0;
  const b = C.book, chs = b ? (await bookItems(b)).filter(x => x.kind === 'ch') : [];
  const bw = chs.reduce((s, x) => s + itemWords(x), 0), cw = C.item ? wcOf(docText()) : 0;
  let all = 0; for (const x of await liveBooks()) all += (await bookItems(x)).filter(y => y.kind === 'ch').reduce((s, y) => s + itemWords(y), 0);
  const days = [...Array(14)].map((_, i) => dayKey(now() - (13 - i) * 864e5)), mx = Math.max(1, ...days.map(k => d[k] || 0));
  let streak = 0; for (let i = 0; ; i++) { const k = dayKey(now() - i * 864e5); if (d[k] > 0) streak++; else if (i > 0) break; if (i > 3650) break; }
  const sum7 = days.slice(7).reduce((s, k) => s + (d[k] || 0), 0);
  const modeName = { p: '不計空格與換行', a: '計所有字元', n: '只計文字（不含標點）' }[SET.wc];
  sheetOpen('寫作統計', body => {
    body.innerHTML = `<div class="kpi"><div><b>${fmtN(td)}</b>今日</div><div><b>${fmtN(sum7)}</b>近 7 天</div><div><b>${streak}</b>連續天數</div></div>
      ${goal ? `<div class="gn" style="margin:10px 4px 0">今日目標 ${fmtN(goal)} 字 · ${Math.min(100, Math.round(td / goal * 100))}%</div><div class="prog"><i style="width:${Math.min(100, td / goal * 100)}%"></i></div>` : ''}
      <div class="gt">近 14 天</div><div class="bars">${days.map(k => `<div><i style="height:${(d[k] || 0) / mx * 96}px" title="${d[k] || 0}"></i><span>${+k.slice(8)}</span></div>`).join('')}</div>
      <div class="gt">字數</div><div class="grp">
        ${C.item ? `<div class="r"><span class="l">本篇</span><span class="v">${fmtN(cw)}</span></div>` : ''}
        ${b ? `<div class="r"><span class="l">本書（${chs.length} 篇）${b.goal ? `<small>目標 ${fmtN(b.goal)} 字 · ${Math.min(100, Math.round(bw / b.goal * 100))}%</small>` : ''}</span><span class="v">${fmtN(bw)}</span></div>` : ''}
        <div class="r"><span class="l">全部作品</span><span class="v">${fmtN(all)}</span></div></div>
      <p class="gn">字數算法：${modeName}（設定 → 字數與目標）。今日字數以每天 ${SET.dayStart || 0}:00 為分界。</p>
      <div class="btns"><button class="btn" id="stGoal">每日目標</button>${b ? '<button class="btn" id="stBGoal">本書目標</button>' : ''}</div>`;
    body.onclick = async e => {
      if (e.target.closest('#stGoal')) { const v = await ask('每日目標', '每天想寫多少字（0 = 不設定）', SET.goal || '', { num: true }); if (v !== null) { SET.goal = parseInt(v.replace(/\D/g, '')) || 0; await saveSet(); statsSheet(); } }
      if (e.target.closest('#stBGoal')) { const v = await ask('本書目標', '這本作品預計寫多少字（0 = 不設定）', b.goal || '', { num: true }); if (v !== null) { b.goal = parseInt(v.replace(/\D/g, '')) || 0; await saveBook(b); statsSheet(); } }
    };
  });
}

/* ================= settings ================= */
const STEPS = { fs: [12, 34, 1, v => v + ''], tfs: [14, 40, 1, v => v + ''], lh: [1.2, 3, 0.05, v => v.toFixed(2)], ls: [0, 0.3, 0.01, v => v.toFixed(2)], mx: [6, 120, 2, v => v + ''], dayStart: [0, 6, 1, v => v + ':00'] };
const UI = {
  tog: (k, l, s) => `<button class="r" data-tog="${k}"><span class="l">${l}${s ? `<small>${s}</small>` : ''}</span><span class="tg ${SET[k] ? 'on' : ''}"></span></button>`,
  step: (k, l, s) => `<div class="r"><span class="l">${l}${s ? `<small>${s}</small>` : ''}</span><span class="stp" data-step="${k}"><button data-d="-1">−</button><span>${STEPS[k][3](SET[k])}</span><button data-d="1">＋</button></span></div>`,
  go: (id, l, v, cls = '') => `<button class="r go ${cls}" data-go="${id}"><span class="l">${l}</span><span class="v">${v || ''}</span></button>`,
  seg: (k, l, opts) => `<div class="r" style="flex-wrap:wrap;gap:8px"><span class="l">${l}</span><div class="seg" data-seg="${k}">${opts.map(([v, n]) => `<button data-v="${v}" class="${String(SET[k]) === String(v) ? 'on' : ''}">${n}</button>`).join('')}</div></div>`
};
function bindSet(body, go) {
  body.onclick = async e => {
    const t = e.target.closest('[data-tog]'); if (t) { const k = t.dataset.tog; SET[k] = !SET[k]; t.querySelector('.tg').classList.toggle('on', SET[k]); await saveSet(); if (k === 'compact' || k === 'qbar') renderDrawer(); return; }
    const sb = e.target.closest('[data-step] button'); if (sb) { const box = sb.parentElement, k = box.dataset.step, [mn, mx, st, f] = STEPS[k]; SET[k] = Math.round(Math.min(mx, Math.max(mn, SET[k] + st * +sb.dataset.d)) * 100) / 100; box.querySelector('span').textContent = f(SET[k]); return saveSet(); }
    const sg = e.target.closest('[data-seg] [data-v]'); if (sg) { const k = sg.parentElement.dataset.seg, v = sg.dataset.v; SET[k] = typeof DEF[k] === 'number' ? +v : v; sg.parentElement.querySelectorAll('button').forEach(x => x.classList.toggle('on', x === sg)); await saveSet(); if (k === 'wc' || k === 'timeShow') { renderDrawer(); updWC(); } return; }
    const g = e.target.closest('[data-go]'); if (g && go) return go(g.dataset.go, g);
  };
}
async function settingsSheet() {
  const pin = !!(await metaGet('pin', null)), last = await metaGet('lastSync', 0);
  sheetOpen('設定', body => {
    const syncV = S.state === 'off' ? '未設定' : S.state === 'bad' ? '需重新設定' : S.state === 'err' ? '同步失敗' : last ? '已同步 ' + fmtMD(last) : '已連線';
    body.innerHTML = `<div class="grp">${UI.go('look', '外觀', PAPERS[isDark() ? SET.pd : SET.pl][0] + ' · ' + FONTS[SET.font][0])}${UI.go('edit', '編輯')}${UI.go('count', '字數與目標', SET.goal ? '每日 ' + fmtN(SET.goal) : '')}${UI.go('qbar', '快捷輸入列')}</div>
      <div class="grp">${UI.go('sync', '雲端同步', syncV)}${UI.go('data', '資料（匯入、匯出、備份、回收站）')}${UI.go('pin', '密碼鎖', pin ? '開' : '關')}</div>
      <p class="gn" style="text-align:center;margin-top:18px">純寫 v12 · 資料存在這台裝置，設定同步後加密存到雲端。</p>`;
    bindSet(body, id => ({ look: lookPage, edit: editPage, count: countPage, qbar: qbarPage, sync: syncSheet, data: dataPage, pin: () => { closeSheet(); pinMenu(pin); } })[id]());
  });
}
function lookPage() {
  sheetPush('外觀', body => {
    const pp = (list, cur, key) => `<div class="papers" data-pp="${key}">${list.map(k => { const p = PAPERS[k], c = k === 'cl' ? SET.cl : k === 'cd' ? SET.cd : { bg: p[1], fg: p[2] }; return `<button data-p="${k}" class="${cur === k ? 'on' : ''}" style="background:${c.bg};color:${c.fg}">${p[0]}</button>`; }).join('')}</div>`;
    body.innerHTML = `<div class="grp">${UI.seg('theme', '深淺色', [['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']])}</div>
      <div class="gt">淺色紙張</div><div class="grp">${pp(LIGHT_P, SET.pl, 'pl')}${SET.pl === 'cl' ? customColors('cl') : ''}</div>
      <div class="gt">深色紙張</div><div class="grp">${pp(DARK_P, SET.pd, 'pd')}${SET.pd === 'cd' ? customColors('cd') : ''}</div>
      <div class="gt">字型</div><div class="grp">${UI.seg('font', '正文字型', Object.entries(FONTS).map(([k, v]) => [k, v[0]]))}${SET.font === 'custom' ? `<div class="r"><span class="l">字型名稱<small>裝置上已安裝的字型，例如 jf open 粉圓、Iansui</small></span><input id="fontName" value="${esc(SET.fontName)}" style="width:46%;padding:8px;border-radius:9px;border:1px solid var(--sline);background:var(--sbg)"></div>` : ''}</div>
      <div class="gt">排版</div><div class="grp">${UI.step('fs', '正文字級')}${UI.step('tfs', '標題字級')}${UI.step('lh', '行距')}${UI.step('ls', '字距')}${UI.step('mx', '左右邊距')}${UI.tog('tcenter', '標題置中')}</div>
      <p class="gn">霞鶩文楷需要連網下載一次。</p>`;
    bindSet(body);
    const oc = body.onclick;
    body.onclick = async e => {
      const p = e.target.closest('[data-p]'); if (p) { SET[p.parentElement.dataset.pp] = p.dataset.p; await saveSet(); return renderTop(); }
      const sg = e.target.closest('[data-seg="font"] [data-v],[data-seg="theme"] [data-v]'); await oc(e); if (sg) renderTop();
    };
    body.onchange = async e => {
      if (e.target.id === 'fontName') { SET.fontName = e.target.value.trim(); await saveSet(); }
      if (e.target.dataset.cc) { const [k, f] = e.target.dataset.cc.split('.'); SET[k] = { ...SET[k], [f]: e.target.value }; await saveSet(); renderTop(); }
    };
  });
}
const customColors = k => `<div class="r"><span class="l">紙張顏色</span><input type="color" data-cc="${k}.bg" value="${SET[k].bg}"></div><div class="r"><span class="l">文字顏色</span><input type="color" data-cc="${k}.fg" value="${SET[k].fg}"></div>`;
function editPage() {
  sheetPush('編輯', body => {
    body.innerHTML = `<div class="grp">${UI.tog('indent', '段首自動縮排', '換行時自動空兩格（Markdown 篇章除外）')}${UI.tog('pair', '符號自動配對', '輸入「會自動補上」，游標放中間')}${UI.tog('skip', '換行跳出右符號', '游標在」前按換行，會先跳到」後面再換行')}${UI.tog('comma', '換行時逗號轉句號', '段尾是「，」按換行，自動改成「。」')}</div>
      <div class="grp">${UI.tog('breathe', '呼吸游標')}${UI.tog('tw', '打字機模式', '游標所在行保持在畫面中段')}${UI.tog('autoHide', '打字時隱藏頂欄', '往上捲動就會重新出現')}</div>
      <div class="grp">${UI.seg('newPos', '新篇章位置', [['end', '最後面'], ['after', '目前篇章之後']])}${UI.tog('autoName', '新篇章自動命名', '依序命名為「第N章」')}</div>`;
    bindSet(body);
  });
}
function countPage() {
  sheetPush('字數與目標', body => {
    body.innerHTML = `<div class="grp">${UI.seg('wc', '字數算法', [['p', '不計空格換行'], ['a', '計所有字元'], ['n', '只計文字']])}</div>
      <p class="gn">「不計空格換行」與純純寫作預設相同：中文每字算 1、英文每個單字算 1、標點也算。「只計文字」不算標點。</p>
      <div class="grp">${UI.go('goal', '每日目標', SET.goal ? fmtN(SET.goal) + ' 字' : '未設定')}${UI.step('dayStart', '每日起算時間', '熬夜寫作的話，可以把一天的分界往後移')}</div>
      <div class="gt">目錄</div><div class="grp">${UI.seg('timeShow', '篇章時間', [['u', '更新'], ['c', '創建'], ['b', '創建＋更新']])}${UI.tog('compact', '縮小目錄', '只顯示標題，不顯示摘要')}</div>`;
    bindSet(body, async id => { if (id === 'goal') { const v = await ask('每日目標', '每天想寫多少字（0 = 不設定）', SET.goal || '', { num: true }); if (v !== null) { SET.goal = parseInt(v.replace(/\D/g, '')) || 0; await saveSet(); } } });
  });
}
function qbarPage() {
  sheetPush('快捷輸入列', body => {
    body.innerHTML = `<div class="grp">${UI.tog('qbar', '顯示快捷輸入列')}</div>
      <div class="fld"><label>內容（用空白隔開）</label><textarea id="qk" class="qke" style="min-height:120px">${esc(SET.quick)}</textarea></div>
      <p class="gn">「|」代表游標位置：「|」 按下後游標會在兩個引號中間，選取文字時會把文字包起來。<br>日期：\${yyyy-MM-dd}、\${HH:mm}。<br>動作：${Object.entries(QI).map(([k, v]) => `${k} ${v[0]}`).join('、')}。<br>單獨一個 | 是分隔線。</p>
      <div class="btns"><button class="btn" id="qkReset">恢復預設</button><button class="btn pri" id="qkSave">儲存</button></div>`;
    bindSet(body);
    const oc = body.onclick;
    body.onclick = async e => {
      if (e.target.closest('#qkSave')) { SET.quick = body.querySelector('#qk').value.replace(/\s+/g, ' ').trim() || DEF.quick; await saveSet(); return toast('已儲存'); }
      if (e.target.closest('#qkReset')) { body.querySelector('#qk').value = DEF.quick; return; }
      oc(e);
    };
  });
}
function dataPage() {
  sheetPush('資料', body => {
    body.innerHTML = `<div class="gt">匯入</div><div class="grp">${UI.go('imp', '匯入檔案', '.pwb .zip .txt .md')}</div>
      <p class="gn">從純純寫作搬家：在純純寫作打開「設定 → 備份與恢復 → 備份」，把產生的 .pwb 檔存到「檔案」App，再回來這裡選它。書、卷、篇章與建立時間都會保留。也可以用純純寫作的「匯出全部內容」ZIP。</p>
      <div class="gt">匯出</div><div class="grp">${UI.go('zip', '匯出全部作品（ZIP）', '書／卷／篇章.txt')}${UI.go('bak', '完整備份（JSON）', '含設定與每日字數')}${UI.go('res', '從 JSON 備份還原')}</div>
      <div class="gt">其他</div><div class="grp">${UI.go('bin', '回收站')}</div>`;
    bindSet(body, id => ({ imp: importFlow, zip: exportAll, bak: backup, res: restore, bin: () => openBin() })[id]());
  });
}

/* ================= export ================= */
async function share(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 3000);
}
async function copyText(s) { try { await navigator.clipboard.writeText(s); toast('已複製'); } catch (e) { toast('無法複製'); } }
async function outline(b) {
  const all = await bookItems(b), chs = all.filter(x => x.kind === 'ch');
  const out = [], loose = chs.filter(x => !volOf(b, x)); if (loose.length) out.push({ vol: null, chs: loose });
  for (const v of sortedVols(b)) out.push({ vol: v.title, chs: chs.filter(x => x.volId === v.id) });
  return out;
}
const curText = it => (C.item && C.item.id === it.id ? docText() : it.text) || '';
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
const mdBody = s => (s || '').split('\n').map(l => l.replace(/^[　 ]+/, '')).filter(l => l.trim()).join('\n\n');
async function exportItemMenu(it) {
  await flush();
  const r = await pick('匯出「' + (it.title || '未命名') + '」', [['純文字 TXT', 'txt'], ['Markdown', 'md'], ['Word（.docx）', 'docx'], ['複製全文', 'copy'], ['分享文字', 'share']]);
  if (!r) return;
  const t = curText(it), name = safeName(it.title || '篇章');
  if (r === 'txt') share(new Blob([(it.title ? it.title + '\n\n' : '') + t], { type: 'text/plain;charset=utf-8' }), name + '.txt');
  if (r === 'md') share(new Blob([(it.title ? '# ' + it.title + '\n\n' : '') + (it.ext === 'md' ? t : mdBody(t))], { type: 'text/markdown;charset=utf-8' }), name + '.md');
  if (r === 'docx') share(await docxBlob([...(it.title ? [{ t: it.title, style: 'Title' }] : []), ...t.split('\n').map(l => ({ t: l }))]), name + '.docx');
  if (r === 'copy') copyText((it.title ? it.title + '\n\n' : '') + t);
  if (r === 'share') { if (navigator.share) navigator.share({ title: it.title, text: t }).catch(() => {}); else copyText(t); }
}
async function exportBookMenu(b) {
  await flush();
  const r = await pick('合併導出「' + b.title + '」', [['純文字 TXT', 'txt', '', '整本合成一個檔，適合投稿或備份'], ['Word（.docx）', 'docx', '', '每卷、每篇自動分頁，有標題樣式與目錄層級'], ['EPUB 電子書', 'epub', '', '可放進 Apple Books、Kindle 等閱讀器'], ['Markdown', 'md']]);
  if (!r) return;
  const o = await outline(b), name = safeName(b.title);
  if (r === 'txt') { let s = b.title + '\n\n'; for (const g of o) { if (g.vol) s += '\n' + g.vol + '\n\n'; for (const c of g.chs) s += (c.title ? c.title + '\n\n' : '') + curText(c) + '\n\n\n'; } return share(new Blob([s.replace(/\n{4,}/g, '\n\n\n')], { type: 'text/plain;charset=utf-8' }), name + '.txt'); }
  if (r === 'md') { let s = '# ' + b.title + '\n\n'; for (const g of o) { if (g.vol) s += '## ' + g.vol + '\n\n'; for (const c of g.chs) s += (g.vol ? '### ' : '## ') + (c.title || '未命名') + '\n\n' + (c.ext === 'md' ? curText(c) : mdBody(curText(c))) + '\n\n'; } return share(new Blob([s], { type: 'text/markdown;charset=utf-8' }), name + '.md'); }
  if (r === 'epub') return share(await epubBlob(b, o), name + '.epub');
  const ps = [{ t: b.title, style: 'Title' }];
  for (const g of o) { if (g.vol) ps.push({ t: g.vol, style: 'Heading1' }); g.chs.forEach(c => { ps.push({ t: c.title || '', style: 'Heading2' }); curText(c).split('\n').forEach(l => ps.push({ t: l })); }); }
  return share(await docxBlob(ps), name + '.docx');
}
function docxBlob(paras) {
  const z = new JSZip();
  z.file('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/></Types>');
  z.file('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  z.file('word/_rels/document.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>');
  const font = '<w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:eastAsia="PMingLiU"/>';
  const st = (id, name, sz, extra = '') => `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="240" w:after="240"/>${extra}</w:pPr><w:rPr><w:b/><w:sz w:val="${sz}"/></w:rPr></w:style>`;
  z.file('word/styles.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr>${font}<w:sz w:val="24"/><w:lang w:eastAsia="zh-TW"/></w:rPr></w:rPrDefault><w:pPrDefault><w:pPr><w:spacing w:after="0" w:line="400" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style>${st('Title', 'Title', 44, '<w:jc w:val="center"/>')}${st('Heading1', 'heading 1', 36, '<w:jc w:val="center"/><w:pageBreakBefore/><w:outlineLvl w:val="0"/>')}${st('Heading2', 'heading 2', 30, '<w:pageBreakBefore/><w:outlineLvl w:val="1"/>')}</w:styles>`);
  const body = paras.map(p => `<w:p>${p.style ? `<w:pPr><w:pStyle w:val="${p.style}"/></w:pPr>` : ''}${p.t ? `<w:r><w:t xml:space="preserve">${xmlEsc(p.t)}</w:t></w:r>` : ''}</w:p>`).join('');
  z.file('word/document.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return z.generateAsync({ type: 'blob', mimeType: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
}
async function epubBlob(b, o) {
  const z = new JSZip(), id = 'urn:uuid:' + b.id, mod = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  z.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  z.file('META-INF/container.xml', '<?xml version="1.0" encoding="UTF-8"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  z.file('OEBPS/style.css', 'body{font-family:serif;line-height:1.8;margin:0 5%}h1,h2{text-align:center;margin:2em 0 1.2em;font-weight:bold}h1{font-size:1.5em}h2{font-size:1.25em}p{text-indent:2em;margin:0 0 .3em}.vol{page-break-before:always;margin-top:30%}');
  const page = (t, inner) => `<?xml version="1.0" encoding="UTF-8"?><!DOCTYPE html><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops" xml:lang="zh-Hant"><head><title>${xmlEsc(t)}</title><link rel="stylesheet" href="style.css"/></head><body>${inner}</body></html>`;
  const files = [], nav = []; let n = 0;
  for (const g of o) {
    let volNav = null;
    if (g.vol) { const f = `v${++n}.xhtml`; z.file('OEBPS/' + f, page(g.vol, `<h1 class="vol">${xmlEsc(g.vol)}</h1>`)); files.push(f); volNav = { t: g.vol, f, kids: [] }; nav.push(volNav); }
    for (const c of g.chs) {
      const f = `c${++n}.xhtml`, ps = curText(c).split('\n').map(l => l.replace(/^[　 ]+/, '')).filter(l => l.trim()).map(l => `<p>${xmlEsc(l)}</p>`).join('');
      z.file('OEBPS/' + f, page(c.title || '未命名', `<h2>${xmlEsc(c.title || '')}</h2>${ps}`)); files.push(f);
      (volNav ? volNav.kids : nav).push({ t: c.title || '未命名', f });
    }
  }
  const li = x => `<li><a href="${x.f}">${xmlEsc(x.t)}</a>${x.kids && x.kids.length ? '<ol>' + x.kids.map(li).join('') + '</ol>' : ''}</li>`;
  z.file('OEBPS/nav.xhtml', page('目錄', `<nav epub:type="toc"><h1>目錄</h1><ol>${nav.map(li).join('')}</ol></nav>`));
  let po = 0; const np = x => `<navPoint id="n${++po}" playOrder="${po}"><navLabel><text>${xmlEsc(x.t)}</text></navLabel><content src="${x.f}"/>${(x.kids || []).map(np).join('')}</navPoint>`;
  z.file('OEBPS/toc.ncx', `<?xml version="1.0" encoding="UTF-8"?><ncx xmlns="http://www.daisy.org/z3986/2005/ncx/" version="2005-1"><head><meta name="dtb:uid" content="${id}"/></head><docTitle><text>${xmlEsc(b.title)}</text></docTitle><navMap>${nav.map(np).join('')}</navMap></ncx>`);
  z.file('OEBPS/content.opf', `<?xml version="1.0" encoding="UTF-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="bid" xml:lang="zh-Hant"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:identifier id="bid">${id}</dc:identifier><dc:title>${xmlEsc(b.title)}</dc:title><dc:language>zh-Hant</dc:language>${b.desc ? `<dc:description>${xmlEsc(b.desc)}</dc:description>` : ''}<meta property="dcterms:modified">${mod}</meta></metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/><item id="ncx" href="toc.ncx" media-type="application/x-dtbncx+xml"/><item id="css" href="style.css" media-type="text/css"/>${files.map((f, i) => `<item id="f${i}" href="${f}" media-type="application/xhtml+xml"/>`).join('')}</manifest><spine toc="ncx">${files.map((f, i) => `<itemref idref="f${i}"/>`).join('')}</spine></package>`);
  return z.generateAsync({ type: 'blob', mimeType: 'application/epub+zip' });
}
async function exportAll() {
  await flush(); const z = new JSZip(), root = '純寫作品-' + today();
  const pad = (i, n) => String(i).padStart(Math.max(3, String(n).length), '0');
  for (const b of await liveBooks()) {
    const bd = root + '/' + safeName(b.title) + '/', o = await outline(b), all = await bookItems(b);
    for (const g of o) { const d = bd + (g.vol ? safeName(g.vol) + '/' : ''); g.chs.forEach((c, i) => z.file(d + pad(i + 1, g.chs.length) + ' ' + safeName(c.title || '未命名') + '.' + (c.ext === 'md' ? 'md' : 'txt'), curText(c), { date: new Date(c.tu || c.u || now()) })); }
    const ns = all.filter(x => x.kind === 'note'); ns.forEach((c, i) => z.file(bd + '_資料/' + pad(i + 1, ns.length) + ' ' + safeName((c.cat || '') + '-' + (c.title || '未命名')) + '.txt', c.text || ''));
  }
  share(await z.generateAsync({ type: 'blob' }), root + '.zip');
}

/* ================= import ================= */
function pickFile(accept) { return new Promise(res => { const f = $('#fileIn'); f.value = ''; f.accept = accept || ''; f.onchange = () => res(f.files[0] || null); f.click(); }); }
async function importFlow(file, opt = {}) {
  file = file || await pickFile(''); if (!file) return;
  let res;
  try { toast('讀取中…', 20000); res = await parseImport(file, opt); $('#toast').classList.add('hidden'); }
  catch (e) { return toast((e.message || String(e)), 4500); }
  res = res.filter(b => b.chs.length || b.vols.length);
  if (!res.length) return toast('檔案裡沒有找到可以匯入的篇章', 3500);
  const pick = new Set(res.map((_, i) => i));
  const kind = /\.pwb$/i.test(file.name) || /\.db$/i.test(file.name) || res.src === 'db' ? '純純寫作備份' : /\.zip$/i.test(file.name) ? '壓縮檔' : '文字檔';
  const single = res.length === 1 && !res[0].vols.length && /\.(txt|md|markdown|text)$/i.test(file.name);
  let into = single && C.book ? 'cur' : 'new';
  sheetOpen('匯入', body => {
    body.innerHTML = `<p class="note">${esc(file.name)} · ${kind} · 找到 ${res.length} 本作品</p>` +
      res.map((b, i) => { const w = b.chs.reduce((s, c) => s + wcOf(c.text), 0); return `<label class="ib"><input type="checkbox" data-i="${i}" ${pick.has(i) ? 'checked' : ''}><span class="l"><b>${esc(b.title)}</b><small>${b.vols.length ? b.vols.length + ' 卷 · ' : ''}${b.chs.length} 篇 · ${fmtN(w)} 字</small><small>${esc(b.chs.slice(0, 3).map(c => c.title || excerpt(c.text).slice(0, 10) || '未命名').join('、'))}${b.chs.length > 3 ? '…' : ''}</small></span></label>`; }).join('') +
      (res.wrapper ? `<div class="grp" style="margin-top:12px"><button class="r" id="ibWrap"><span class="l">最外層資料夾「${esc(res.wrapper)}」${res.unwrapped ? '只是包裝，裡面每個資料夾是一本書' : '就是書名'}<small>分錯了？點這裡換另一種分法</small></span></button></div>` : '') +
      (single && C.book ? `<div class="gt">加到哪裡</div><div class="grp"><div class="r"><div class="seg" id="ibInto"><button data-v="cur" class="${into === 'cur' ? 'on' : ''}">加入「${esc(C.book.title)}」</button><button data-v="new" class="${into === 'new' ? 'on' : ''}">成為新作品</button></div></div></div>` : '') +
      `<p class="gn">匯入成新的作品，不會覆蓋現有內容。純純寫作回收站裡的篇章不會匯入。</p><button class="btn pri" id="ibGo" style="width:100%;margin-top:12px">匯入</button>`;
    const go = body.querySelector('#ibGo'); const upd = () => { go.textContent = into === 'cur' ? `匯入 ${res[0].chs.length} 篇` : `匯入 ${pick.size} 本`; go.disabled = !pick.size; }; upd();
    body.onclick = async e => {
      const ck = e.target.closest('input[type=checkbox]'); if (ck) { ck.checked ? pick.add(+ck.dataset.i) : pick.delete(+ck.dataset.i); return upd(); }
      const iv = e.target.closest('#ibInto [data-v]'); if (iv) { into = iv.dataset.v; body.querySelectorAll('#ibInto button').forEach(x => x.classList.toggle('on', x === iv)); return upd(); }
      if (e.target.closest('#ibWrap')) { closeSheet(); return importFlow(file, { unwrap: !res.unwrapped }); }
      if (e.target.closest('#ibGo')) { closeSheet(); await doImport(res.filter((_, i) => pick.has(i)), into); }
    };
  });
}
async function doImport(list, into) {
  toast('匯入中…', 30000);
  let firstBook = null, nCh = 0, most = -1;
  try {
    for (const src of list) {
      let b;
      if (into === 'cur' && C.book) b = C.book;
      else {
        b = await newBook(src.title || '未命名作品', { desc: src.desc || '' });
        b.vols = src.vols.map((t, i) => ({ id: uid(), title: t, order: i + 1 })); await saveBook(b, true);
      }
      const base = into === 'cur' ? (await bookItems(b)).filter(x => x.kind === 'ch' && !volOf(b, x)).length : 0;
      const recs = src.chs.map((c, i) => ({ id: uid(), bookId: b.id, kind: 'ch', title: c.title || '', text: c.text || '', ext: c.ext || 'txt', volId: c.vol >= 0 && into !== 'cur' ? b.vols[c.vol].id : null, order: base + i + 1, ct: c.ct || now(), u: now(), tu: c.tu || c.ct || now(), del: 0, base: null, words: wcOf(c.text), wm: SET.wc }));
      await dbPutMany('items', recs); nCh += recs.length; if (recs.length > most) { most = recs.length; firstBook = b; }
    }
    markDirty(); toast(`已匯入 ${list.length > 1 ? list.length + ' 本、' : ''}${nCh} 篇`, 3000);
    if (firstBook) await openBook(firstBook.id);
    autoSync();
  } catch (e) { toast('匯入失敗：' + (e.message || e), 4500); }
}
// drag & drop on desktop
addEventListener('dragover', e => { if (e.dataTransfer && [...e.dataTransfer.types].includes('Files')) e.preventDefault(); });
addEventListener('drop', e => { const f = e.dataTransfer && e.dataTransfer.files[0]; if (f) { e.preventDefault(); importFlow(f); } });

/* ================= recycle bin / backup ================= */
async function openBin(only) {
  const books = (await dbAll('books')).filter(b => b.del && (!only || b.id === only.id));
  const items = []; for (const bk of (only ? [only] : (await dbAll('books')).filter(b => !b.del))) items.push(...(await itemsOf(bk.id)).filter(x => x.del && (x.text || x.title)).map(x => ({ ...x, bookTitle: bk.title })));
  dlg('回收站', body => {
    body.innerHTML = (books.length || items.length ? '' : '<p class="note" style="text-align:center;padding:30px 0">回收站是空的</p>') +
      (books.length ? '<div class="gt">作品</div><div class="grp">' + books.map(x => `<div class="r"><span class="l">${esc(x.title)}<small>整本作品 · 刪除於 ${fmtMD(x.del)}</small></span><button class="btn" data-rb="${x.id}">復原</button><button class="btn warn" data-xb="${x.id}">永久刪除</button></div>`).join('') + '</div>' : '') +
      (items.length ? '<div class="gt">篇章</div><div class="grp">' + items.sort((a, c) => c.del - a.del).map(x => `<div class="r"><span class="l">${esc(x.title || excerpt(x.text).slice(0, 16) || '未命名')}<small>${esc(x.bookTitle)} · 刪除於 ${fmtMD(x.del)}</small></span><button class="btn" data-ri="${x.id}">復原</button></div>`).join('') + '</div>' : '');
    body.onclick = async e => {
      const t = e.target.closest('button'); if (!t) return;
      if (t.dataset.rb) { const x = await dbGet('books', t.dataset.rb); x.del = 0; await saveBook(x); toast('已復原'); if (!C.book) await openBook(x.id); }
      if (t.dataset.ri) { const x = await dbGet('items', t.dataset.ri); x.del = 0; await saveItemMeta(x); toast('已復原'); if (C.book && C.book.id === x.bookId && !C.item) await openItem(x.id); }
      if (t.dataset.xb) {
        const x = await dbGet('books', t.dataset.xb);
        if (!(await confirmBox('永久刪除「' + x.title + '」', '本機與雲端都會刪除，無法復原。', '永久刪除', 'warn'))) return;
        if (S.state !== 'off') { try { await syncRemoveBook(x); } catch (er) { return toast('雲端刪除失敗：' + er.message); } }
        for (const it of await itemsOf(x.id)) { for (const h of await dbIdx('hist', 'itemId', it.id)) await dbDel('hist', h.id); await dbDel('items', it.id); }
        await dbDel('books', x.id); toast('已永久刪除');
      }
      renderDrawer(); settle(); if (SH.stack.length > 1) sheetBack(); else closeSheet(); openBin(only);
    };
  });
}
async function backup() {
  await flush();
  const data = { app: 'purewrite', v: 2, at: now(), books: await dbAll('books'), items: await dbAll('items'), daily: await daily(), set: SET };
  share(new Blob([JSON.stringify(data)], { type: 'application/json' }), '純寫備份-' + today() + '.json');
}
async function restore() {
  const f = await pickFile('.json,application/json'); if (!f) return;
  let d; try { d = JSON.parse(await f.text()); if (d.app !== 'purewrite') throw 0; } catch (e) { return toast('不是純寫的備份檔'); }
  if (!(await confirmBox('從備份還原', `備份內有 ${d.books.length} 本作品、${d.items.length} 篇。會與目前資料合併，較新的版本優先。`, '還原'))) return;
  for (const b of d.books) { const c = await dbGet('books', b.id); if (!c || (b.u || 0) > (c.u || 0)) await dbPut('books', { ...b, gistId: c ? c.gistId : b.gistId }); }
  for (const it of d.items) { const c = await dbGet('items', it.id); if (!c) await dbPut('items', { ...it, base: null }); else if ((it.tu || 0) > (c.tu || 0)) { await snap(c, '還原備份前'); await dbPut('items', { ...c, text: it.text, words: wcOf(it.text), wm: SET.wc, tu: now() }); } }
  if (d.daily) { const dd = await daily(); for (const k in d.daily) dd[k] = Math.max(dd[k] || 0, d.daily[k]); await metaSet('daily', dd); }
  markDirty(); toast('已還原'); closeSheet();
  if (!C.book) { const b = (await liveBooks())[0]; if (b) openBook(b.id); } else renderDrawer();
}

/* ================= sync ================= */
async function syncSheet(opt = {}) {
  const link = 'https://github.com/settings/tokens/new?scopes=gist&description=' + encodeURIComponent('純寫同步');
  const pend = await metaGet('dbxPending', null), needKey = !(await dbxKey());
  const authUrl = needKey ? '' : await dbxAuthUrl().catch(() => '');
  const dbxBtn = (label, pri) => authUrl ? `<a class="btn${pri ? ' pri' : ''}" id="syDbx" href="${esc(authUrl)}" target="_blank" rel="noopener" style="display:block;width:100%;box-sizing:border-box;text-align:center;text-decoration:none;margin-top:10px">${label}</a>` : `<button class="btn${pri ? ' pri' : ''}" id="syDbx" style="width:100%;margin-top:10px">${label}</button>`;
  dlg('雲端同步', body => {
    const on = S.state !== 'off';
    const passF = id => `<div class="fld"><label>同步密語（每台裝置輸入一樣的）</label><input id="${id}" type="password" placeholder="至少 6 個字" autocomplete="new-password"><p class="gn">內容會先用密語加密再上傳。忘記密語就解不開雲端資料（本機資料不受影響），建議記在密碼管理器。</p></div>`;
    let h = '';
    if (on) h += `<div class="grp"><div class="r"><span class="l">${S.kind === 'dbx' ? 'Dropbox' : 'GitHub：' + esc(S.login)}<small>${S.last ? '上次同步 ' + fmtMD(S.last) : '尚未同步'}${S.err ? ' · ' + esc(S.err) : ''}</small></span><button class="btn pri" id="syNow">立即同步</button></div></div>`;
    if (opt.code) h += `<p class="note">這個視窗拿不到登入資料。請複製下面的代碼，回到主畫面的純寫：設定 → 雲端同步 → 貼上登入代碼。</p><div class="fld"><input id="syCodeShow" value="${esc(opt.code)}" readonly></div><button class="btn pri" id="syCopy" style="width:100%">複製代碼</button>`;
    else if (pend) h += `<div class="gt">Dropbox 已登入，最後一步</div>${passF('syDPass')}<button class="btn pri" id="syDGo" style="width:100%">完成並同步</button><p class="note" id="syMsg" style="text-align:center"></p>${dbxBtn('重新登入 Dropbox', false)}<details id="syPaste" style="margin-top:10px"><summary class="note">貼上登入代碼</summary><div class="fld"><input id="syCode" placeholder="代碼" autocomplete="off" autocapitalize="off" spellcheck="false"></div><button class="btn pri" id="syCodeGo" style="width:100%">送出代碼</button></details>`;
    else {
      h += `<div class="gt">${on ? '改用 Dropbox' : 'Dropbox'}</div><p class="note">每台裝置登入一次。資料存在你 Dropbox 的「應用程式／純寫」資料夾，先加密再上傳。</p>` +
        (needKey ? `<div class="fld"><label>Dropbox App key</label><input id="syKey" placeholder="App key" autocomplete="off" autocapitalize="off" spellcheck="false"></div>` : '') +
        dbxBtn('1. 用 Dropbox 登入', true) + `
        <details id="syPaste" style="margin-top:10px"${opt.paste ? ' open' : ''}><summary class="note">2. 在 Dropbox 頁面按「允許」，複製代碼回來貼上</summary><div class="fld"><label>貼上登入代碼</label><input id="syCode" placeholder="代碼" autocomplete="off" autocapitalize="off" spellcheck="false"></div><button class="btn pri" id="syCodeGo" style="width:100%">送出代碼</button></details>
        <p class="note" id="syMsg" style="text-align:center"></p>
        <details style="margin-top:14px"><summary class="note">用 GitHub 同步（舊方式）</summary>
        <div class="fld"><label>1. 建立 GitHub 金鑰</label><a class="btn" href="${link}" target="_blank" rel="noopener" style="display:block;text-decoration:none;color:var(--acc)">開啟 GitHub 建立金鑰 ↗</a><p class="gn">已預先勾好「gist」權限。Expiration 選 No expiration，按最下方 Generate token，複製 ghp_ 開頭那串。</p></div>
        <div class="fld"><label>2. 貼上金鑰</label><input id="syTok" placeholder="ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
        ${passF('syPass')}<button class="btn" id="syGo" style="width:100%">用 GitHub 連線</button></details>`;
    }
    if (on && !opt.code) h += '<button class="btn warn" id="syOff" style="width:100%;margin-top:14px">在這台裝置關閉同步</button>';
    body.innerHTML = h;
    const msg = t => { const m = $('#syMsg'); if (m) m.textContent = t; };
    const fin = async r => {
      closeSheet(); const n0 = (await liveBooks()).length;
      await runSync(); if (S.state !== 'idle') return toast(S.err || '同步失敗', 5000);
      const n = (await liveBooks()).length;
      if (!n0 && !r.books) return confirmBox('這裡沒有作品', '這個純寫和雲端都沒有作品。妳的作品可能在另一個地方打開的純寫（例如主畫面 App 或 Safari）。請到有作品的那個純寫登入，作品就會上傳。', '知道了');
      toast(`已同步 ${n} 本作品${n0 ? '，本機作品已上傳' : ''}`, 4000);
    };
    body.onclick = async e => {
      if (e.target.closest('#syNow')) { closeSheet(); return runSync(true); }
      if (e.target.closest('#syCopy')) return copyText(opt.code);
      if (e.target.closest('#syOff')) { if (await confirmBox('關閉同步', '這台裝置的資料保留，只是不再上傳下載。雲端資料不受影響。', '關閉')) { await syncOff(); syncUI(); toast('已關閉同步'); closeSheet(); } return; }
      if (e.target.closest('#syDbx')) {
        const pp = $('#syPaste'); if (pp) pp.open = true;
        flush(); saveTitle();
        if (e.target.closest('a')) return; // the link itself opens Dropbox
        const k = $('#syKey'); if (k) { if (!k.value.trim()) return msg('請先貼上 App key'); await metaSet('dbxKey', k.value.trim()); }
        closeSheet(); return syncSheet({ paste: true });
      }
      if (e.target.closest('#syCodeGo')) {
        msg('登入中…');
        try { const cfg = await dbxExchange($('#syCode').value); if (!cfg) return msg('請先在這裡按「用 Dropbox 登入」再貼代碼'); await metaSet('dbxPending', cfg); closeSheet(); syncSheet(); }
        catch (er) { msg(er.message || String(er)); } return;
      }
      if (e.target.closest('#syDGo')) {
        msg('連線中…');
        try { const r = await syncSetupDbx(pend, $('#syDPass').value); await metaSet('dbxPending', null); await fin(r); }
        catch (er) { msg(er.message || String(er)); if (er.code === 'scope' || er.code === 'auth') await metaSet('dbxPending', null); } return;
      }
      if (e.target.closest('#syGo')) {
        msg('連線中…');
        try { await fin(await syncSetup($('#syTok').value, $('#syPass').value)); }
        catch (er) { msg(er.message || String(er)); }
      }
    };
  });
}
async function dbxCallback() {
  const q = new URLSearchParams(location.search), code = q.get('code');
  if (!code && !q.get('error')) return;
  history.replaceState(null, '', location.pathname);
  if (!code) return toast('已取消 Dropbox 登入');
  try {
    const cfg = await dbxExchange(code);
    if (!cfg) return syncSheet({ code });
    await metaSet('dbxPending', cfg); syncSheet();
  } catch (e) { toast(e.message || String(e), 4000); }
}
function syncUI() {
  const b = $('#btnCloud'); if (!b) return;
  const st = S.state, cls = st === 'off' ? 's-off' : st === 'busy' ? 's-busy' : (st === 'err' || st === 'bad') ? 's-err' : C.dirty ? 's-dirty' : 's-idle';
  b.className = 'ico ' + cls;
  b.setAttribute('aria-label', { 's-off': '設定同步', 's-busy': '同步中', 's-err': '同步失敗', 's-dirty': '有變更待同步', 's-idle': '已同步' }[cls]);
}
$('#btnCloud').onclick = () => {
  if (S.state === 'off' || S.state === 'bad') return syncSheet();
  if (S.state === 'busy') return toast('同步中…');
  if (S.state === 'err') toast(S.err + '，重試中', 3500);
  runSync(true);
};
onHold($('#btnCloud'), () => syncSheet());
async function onPulled(bookId, ids, conflicts) {
  if (C.item && ids.includes(C.item.id) && now() - C.typedAt > 3000 && document.activeElement !== txt) {
    const it = await dbGet('items', C.item.id); C.item = it; const pos = absSel()[0], st = scroller.scrollTop;
    setDoc(it.text, pos); edTitle.value = it.title || ''; lastWords = wcOf(it.text); autosize(); scroller.scrollTop = st; try { const c = pos - winOff(); txt.setSelectionRange(c, c); } catch (e) {} updWC();
  }
  if (conflicts.length) toast(`兩台裝置同時改了 ${conflicts.length} 篇，雲端版另存為「…（雲端衝突版）」`, 5000);
}
async function runSync(manual) {
  if (S.state === 'off') return;
  await flush(); await saveTitle();
  const wasDirty = C.dirty; C.dirty = false; await metaSet('dirty', false);
  const r = await syncAll(onPulled);
  if (S.state !== 'idle') { if (wasDirty) { C.dirty = true; await metaSet('dirty', true); } if (manual && S.err) toast(S.err, 4000); }
  else if (manual) toast(r && r.conflicts && r.conflicts.length ? '已同步，有衝突版本' : '已同步');
  syncUI(); await refreshAfterSync();
  return r;
}
async function refreshAfterSync() {
  if (C.book) {
    const b = await dbGet('books', C.book.id);
    if (!b || b.del) { const nb = (await liveBooks())[0]; return nb ? openBook(nb.id) : (C.book = null, showEmpty(true, 'nobook')); }
    C.book = b; $('#bkName').textContent = b.title;
    if (C.item) { const it = await dbGet('items', C.item.id); if (!it || it.del) await openFallback(); else if (document.activeElement !== edTitle && it.title !== edTitle.value) { edTitle.value = it.title || ''; C.item.title = it.title; autosize(); } }
    else { const all = await bookItems(b); if (all.length) await openBook(b.id); }
    renderDrawer();
  } else { const nb = (await liveBooks())[0]; if (nb) await openBook(nb.id); }
}
let autoT;
function autoSync() { clearTimeout(autoT); autoT = setTimeout(() => { if (C.dirty && S.state !== 'off') runSync(); }, 1500); }
setInterval(() => { if (C.dirty && S.state !== 'off' && !S.busy && now() - C.typedAt > 8000) runSync(); }, 90e3);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { flush(); saveTitle(); if (C.dirty && S.state !== 'off') runSync(); if (hasPin) $('#lock').classList.remove('hidden'); }
  else { if (hasPin) lockIfNeeded(); if (S.state !== 'off' && now() - (S.last || 0) > 60e3) runSync(); }
});
addEventListener('online', () => { if (S.state !== 'off') runSync(); });
addEventListener('pagehide', () => { flush(); saveTitle(); });

/* ================= 4-digit lock ================= */
async function pinHash(pin, salt) { const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(salt + ':' + pin)); return Array.from(new Uint8Array(d), b => b.toString(16).padStart(2, '0')).join(''); }
async function pinSet(pin) { if (!pin) { await dbDel('meta', 'pin'); hasPin = false; return; } const salt = uid(); await metaSet('pin', { salt, hash: await pinHash(pin, salt) }); hasPin = true; }
async function pinCheck(pin) { const p = await metaGet('pin', null); return !p || (await pinHash(pin, p.salt)) === p.hash; }
let lockState = null, hasPin = false, locking = false;
function askPin(title, cancelable) {
  return new Promise(res => {
    lockState = { buf: '', res, cancelable }; $('#lkT').textContent = title; drawDots();
    $('#pad').querySelector('[data-k="forgot"]').textContent = cancelable ? '取消' : '忘記';
    $('#lock').classList.remove('hidden');
  });
}
function drawDots() { $('#lkDots').querySelectorAll('span').forEach((s, i) => s.classList.toggle('f', i < lockState.buf.length)); }
$('#pad').addEventListener('click', async e => {
  const b = e.target.closest('button'); if (!b || !lockState) return; const st = lockState;
  if (b.dataset.k === 'del') { st.buf = st.buf.slice(0, -1); drawDots(); return; }
  if (b.dataset.k === 'forgot') {
    if (st.cancelable) { $('#lock').classList.add('hidden'); lockState = null; st.res(null); return; }
    if (S.state !== 'off') { $('#lock').classList.add('hidden'); if (await confirmBox('忘記密碼', '會清除這台裝置的資料，之後從雲端同步回來（尚未同步的內容會遺失）。', '清除並重新同步', 'warn')) { if (_db) _db.close(); _db = null; const sc = await new Promise(r => { const q = indexedDB.open('purewrite', 1); q.onsuccess = () => r(q.result); }); const syncCfg = await new Promise(r => { const t = sc.transaction('meta').objectStore('meta').get('sync'); t.onsuccess = () => r(t.result); }); sc.close(); await new Promise(r => { const q = indexedDB.deleteDatabase('purewrite'); q.onsuccess = q.onerror = q.onblocked = r; }); if (syncCfg) await metaSet('sync', syncCfg.v); location.reload(); } else $('#lock').classList.remove('hidden'); }
    else toast('沒有設定同步，無法重設密碼', 3000);
    return;
  }
  if (st.buf.length >= 4) return;
  st.buf += b.textContent.trim(); drawDots();
  if (st.buf.length === 4) { const v = st.buf; setTimeout(() => { st.buf = ''; drawDots(); lockState = null; st.res(v); }, 120); }
});
function failShake() { const d = $('#lkDots'); d.classList.remove('shake'); void d.offsetWidth; d.classList.add('shake'); }
async function lockIfNeeded() {
  if (locking || !hasPin) return;
  locking = true; $('#lock').classList.remove('hidden');
  for (;;) { const v = await askPin('輸入密碼', false); if (await pinCheck(v)) break; failShake(); }
  $('#lock').classList.add('hidden'); locking = false;
}
async function pinMenu(has) {
  if (has) {
    const r = await pick('密碼鎖', [['關閉密碼', 'off'], ['變更密碼', 'chg']]); if (!r) return;
    const cur = await askPin('輸入目前密碼', true); if (cur === null) return;
    if (!(await pinCheck(cur))) { $('#lock').classList.add('hidden'); toast('密碼錯誤'); return; }
    if (r === 'off') { $('#lock').classList.add('hidden'); await pinSet(''); toast('已關閉密碼'); return; }
  }
  const a = await askPin('設定 4 位數密碼', true); if (a === null) return;
  const b = await askPin('再輸入一次', true); $('#lock').classList.add('hidden'); if (b === null) return;
  if (a !== b) { toast('兩次不一致，未設定'); return; }
  await pinSet(a); toast('已設定密碼');
}

/* ================= boot ================= */
(async function boot() {
  try { await navigator.storage?.persist?.(); } catch (e) {}
  await loadSet();
  hasPin = !!(await metaGet('pin', null));
  C.dirty = !!(await metaGet('dirty', false));
  S.last = await metaGet('lastSync', 0);
  await syncLoad(); syncUI();
  if (innerWidth >= 1100 && (await metaGet('dock', true))) { document.body.classList.add('dock'); C.drawer = true; $('#drawer').classList.add('on'); }
  const books = await liveBooks(), lb = await metaGet('lastBook', null);
  const b = books.find(x => x.id === lb) || books[0];
  if (b) await openBook(b.id); else { $('#bkName').textContent = '純寫'; showEmpty(true, 'nobook'); }
  if (hasPin) await lockIfNeeded();
  await dbxCallback();
  if (S.state !== 'off') runSync();
})();
