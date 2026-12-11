'use strict';
/* 純寫 app UI */
const DEF = { pt: 'paper', dark: 'auto', fs: 18, lh: 1.9, ff: 'sans', indent: true, goal: 2000,
  quick: '「」 『』 … —— ， 。 ？ ！ ： 、 ；（） “” ~' };
let SET = { ...DEF };
const C = { book: null, tab: 'ch', item: null, dirty: false, typedAt: 0 };
const COLORS = ['#b8562f', '#6b7a8f', '#3f6e5a', '#8a5a9c', '#c08a2b', '#2f5f8a', '#9c3d4f', '#4d4d4d'];

/* ---------- small UI kit ---------- */
let toastT;
function toast(m, ms = 2200) { const t = $('#toast'); t.textContent = m; t.classList.remove('hidden'); clearTimeout(toastT); toastT = setTimeout(() => t.classList.add('hidden'), ms); }
let sheetDone = null;
function sheet(title, html, done) {
  $('#shT').textContent = title; $('#shB').innerHTML = html; $('#shB').scrollTop = 0;
  $('#mask').classList.remove('hidden'); $('#sheet').classList.remove('hidden'); sheetDone = done || null;
  return $('#shB');
}
function closeSheet() { $('#mask').classList.add('hidden'); $('#sheet').classList.add('hidden'); const d = sheetDone; sheetDone = null; d && d(); }
$('#shX').onclick = closeSheet; $('#mask').onclick = closeSheet;
function pick(title, opts) { // opts: [[label, value, cls]]
  return new Promise(res => {
    const b = sheet(title, '<div class="lst">' + opts.map((o, i) => `<button data-i="${i}" class="${o[2] || ''}">${esc(o[0])}</button>`).join('') + '</div>', () => res(null));
    b.onclick = e => { const x = e.target.closest('[data-i]'); if (!x) return; sheetDone = null; closeSheet(); res(opts[+x.dataset.i][1]); };
  });
}
function ask(title, label, val = '', multi) {
  return new Promise(res => {
    const b = sheet(title, `<div class="fld"><label>${esc(label)}</label>${multi ? `<textarea id="askV">${esc(val)}</textarea>` : `<input id="askV" value="${esc(val)}">`}</div><button class="btn pri" id="askOk" style="width:100%">確定</button>`, () => res(null));
    const v = b.querySelector('#askV'); setTimeout(() => { v.focus(); v.select && v.select(); }, 250);
    const ok = () => { sheetDone = null; closeSheet(); res(v.value.trim()); };
    b.querySelector('#askOk').onclick = ok; if (!multi) v.onkeydown = e => { if (e.key === 'Enter') ok(); };
  });
}
async function confirmBox(title, msg, okLabel = '確定', cls = 'pri') {
  return new Promise(res => {
    const b = sheet(title, `<p class="note" style="font-size:15px">${esc(msg)}</p><div style="display:flex;gap:10px;margin-top:14px"><button class="btn" id="cfN" style="flex:1">取消</button><button class="btn ${cls}" id="cfY" style="flex:1">${esc(okLabel)}</button></div>`, () => res(false));
    b.querySelector('#cfN').onclick = () => { sheetDone = null; closeSheet(); res(false); };
    b.querySelector('#cfY').onclick = () => { sheetDone = null; closeSheet(); res(true); };
  });
}
function onHold(el, fn) {
  let t, moved;
  el.addEventListener('pointerdown', e => { moved = false; t = setTimeout(() => { t = null; fn(e); }, 520); });
  el.addEventListener('pointermove', () => { moved = true; });
  ['pointerup', 'pointercancel', 'pointerleave'].forEach(k => el.addEventListener(k, () => { clearTimeout(t); }));
  el.addEventListener('contextmenu', e => { e.preventDefault(); clearTimeout(t); fn(e); });
  el.addEventListener('click', e => { if (t === null) { e.stopImmediatePropagation(); e.preventDefault(); t = undefined; } }, true);
}
function show(id) { ['shelf', 'book', 'ed'].forEach(s => $('#' + s).classList.toggle('hidden', s !== id)); }

/* ---------- settings ---------- */
async function loadSet() { SET = { ...DEF, ...(await metaGet('set', {})) }; applySet(); }
async function saveSet() { await metaSet('set', SET); applySet(); }
function applySet() {
  const h = document.documentElement;
  const dark = SET.dark === 'dark' || (SET.dark === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  h.dataset.theme = dark ? 'dark' : 'light';
  h.dataset.pt = dark && (SET.pt === 'paper' || SET.pt === 'white') ? 'night' : SET.pt;
  h.dataset.ff = SET.ff;
  h.style.setProperty('--fs', SET.fs + 'px'); h.style.setProperty('--lh', SET.lh);
  document.querySelector('meta[name=theme-color]').content = getComputedStyle(h).getPropertyValue('--pbg').trim() || '#f4f1ea';
  buildQbar();
}
matchMedia('(prefers-color-scheme: dark)').addEventListener?.('change', applySet);

/* ---------- daily count ---------- */
let dailyCache = null;
async function daily() { if (!dailyCache) dailyCache = await metaGet('daily', {}); return dailyCache; }
async function addDaily(n) { if (n <= 0) return; const d = await daily(); d[today()] = (d[today()] || 0) + n; await metaSet('daily', d); }

/* ---------- data ops ---------- */
function markDirty() { C.dirty = true; metaSet('dirty', true); syncUI(); }
async function newBook(title) {
  const b = { id: uid(), title, color: COLORS[Math.floor(Math.random() * COLORS.length)], created: now(), u: now(), vu: now(), vols: [], goal: 0, del: 0 };
  await dbPut('books', b); markDirty(); return b;
}
async function saveBook(b, struct) { b.u = now(); if (struct) b.vu = now(); await dbPut('books', b); markDirty(); }
async function newItem(book, kind, title, volId, text = '') {
  const its = live(await itemsOf(book.id)).filter(x => x.kind === kind);
  const it = { id: uid(), bookId: book.id, kind, title, volId: volId || null, order: (its.length ? Math.max(...its.map(x => x.order)) : 0) + 1, u: now(), tu: now(), del: 0, base: null, text, words: countWords(text) };
  if (kind === 'note' && volId) it.cat = volId;
  await dbPut('items', it); markDirty(); return it;
}
async function saveItemMeta(it) { it.u = now(); await dbPut('items', it); markDirty(); }
const bookWords = async b => live(await itemsOf(b.id)).filter(x => x.kind === 'ch').reduce((s, x) => s + (x.words || 0), 0);

/* ---------- shelf ---------- */
async function renderShelf() {
  const books = (await dbAll('books')).filter(b => !b.del).sort((a, b) => (b.lastOpen || b.u) - (a.lastOpen || a.u));
  const d = await daily(), td = d[today()] || 0, goal = SET.goal || 0;
  let total = 0; const counts = {};
  for (const b of books) total += counts[b.id] = await bookWords(b);
  const body = $('#shelfBody');
  body.innerHTML = `<div class="sum"><div><b>${td.toLocaleString()}</b>今日字數</div><div><b>${total.toLocaleString()}</b>總字數</div><div><b>${books.length}</b>作品</div></div>
    ${goal ? `<div class="goal" style="margin:-6px 2px 18px"><i style="width:${Math.min(100, td / goal * 100)}%"></i></div>` : ''}
    ${books.length ? '<div class="grid">' + books.map(b => `<button class="bk" data-id="${b.id}"><div class="cv" style="background:${esc(b.color)}"><b>${esc(b.title)}</b><i>${counts[b.id].toLocaleString()} 字</i></div><span class="m">${b.syncedAt ? '☁︎ ' : ''}${fmtTime(b.u)}</span></button>`).join('') + '</div>'
      : '<div class="empty">還沒有作品<br>按右下角 ＋ 開一本新書<br><br>已在其他裝置寫過？到 ⚙︎ 設定同步</div>'}`;
  body.querySelectorAll('.bk').forEach(el => {
    el.onclick = () => openBook(el.dataset.id);
    onHold(el, () => bookMenu(el.dataset.id));
  });
}
$('#btnNewBook').onclick = async () => { const t = await ask('新書', '書名'); if (!t) return; const b = await newBook(t); openBook(b.id); };
$('#btnSet').onclick = () => openSettings();

async function bookMenu(id) {
  const b = await dbGet('books', id); if (!b) return;
  const r = await pick(b.title, [['重新命名', 'ren'], ['封面顏色', 'color'], ['匯出 TXT', 'txt'], ['匯出 Word (.docx)', 'docx'], ['匯出 Markdown', 'md'], ['匯入 TXT 章節', 'imp'], ['回收站', 'bin'], ['刪除此書', 'del', 'warn']]);
  if (!r) return;
  if (r === 'ren') { const t = await ask('重新命名', '書名', b.title); if (t) { b.title = t; await saveBook(b); } }
  if (r === 'color') {
    const bb = sheet('封面顏色', '<div class="seg">' + COLORS.map(c => `<button data-c="${c}" style="background:${c};width:44px;height:44px;border-radius:10px"></button>`).join('') + '</div>');
    bb.onclick = async e => { const x = e.target.closest('[data-c]'); if (!x) return; b.color = x.dataset.c; await saveBook(b); closeSheet(); refresh(); };
    return;
  }
  if (r === 'txt' || r === 'docx' || r === 'md') await exportBook(b, r);
  if (r === 'imp') await importTxt(b);
  if (r === 'bin') return openBin(b);
  if (r === 'del') { if (await confirmBox('刪除「' + b.title + '」', '會移到回收站（設定 → 回收站），可以復原。')) { b.del = now(); await saveBook(b); toast('已移到回收站'); if (C.book && C.book.id === b.id) { C.book = null; show('shelf'); } } }
  refresh();
}

/* ---------- book ---------- */
async function openBook(id) {
  const b = await dbGet('books', id); if (!b) return;
  b.lastOpen = now(); await dbPut('books', b);
  C.book = b; $('#bkTitle').textContent = b.title; show('book'); await renderBook();
}
$$('#book .tab').forEach(t => t.onclick = () => { C.tab = t.dataset.tab; $$('#book .tab').forEach(x => x.classList.toggle('on', x === t)); renderBook(); });
$('#book [data-back]').onclick = () => { C.book = null; show('shelf'); renderShelf(); };
$('#btnBkMore').onclick = () => C.book && bookMenu(C.book.id);
$('#btnBkSearch').onclick = () => C.book && searchBook();
const NOTE_CATS = ['大綱', '人物', '設定', '素材', '其他'];

async function renderBook() {
  if (!C.book) return;
  const b = C.book = await dbGet('books', C.book.id); if (!b) return;
  $('#bkTitle').textContent = b.title;
  const all = live(await itemsOf(b.id)), body = $('#bookBody');
  if (C.tab === 'ch') {
    const chs = all.filter(x => x.kind === 'ch'); const vols = (b.vols || []).slice().sort((a, c) => a.order - c.order);
    const grp = v => chs.filter(x => (x.volId || null) === v);
    const row = x => `<div class="row" data-id="${x.id}"><button class="t" data-open="${x.id}" style="text-align:left"><b>${esc(x.title || '未命名')}</b><small>${(x.words || 0).toLocaleString()} 字 · ${fmtTime(x.tu || x.u)}</small></button><button class="more" data-more="${x.id}">⋯</button></div>`;
    let h = '';
    const none = grp(null).concat(chs.filter(x => x.volId && !vols.some(v => v.id === x.volId)));
    if (none.length || !vols.length) h += (vols.length ? '<div class="vol"><span>未分卷</span></div>' : '') + none.map(row).join('');
    for (const v of vols) h += `<div class="vol"><span>${esc(v.title)}</span><button class="more" data-vol="${v.id}">⋯</button></div>` + grp(v.id).map(row).join('');
    body.innerHTML = chs.length || vols.length ? h : '<div class="empty">按 ＋ 新增章節或分卷</div>';
  } else if (C.tab === 'note') {
    const ns = all.filter(x => x.kind === 'note');
    let h = '';
    for (const c of NOTE_CATS) { const g = ns.filter(x => (x.cat || '其他') === c); if (!g.length) continue; h += `<div class="vol"><span>${c}</span></div>` + g.map(x => `<div class="row"><button class="t" data-open="${x.id}" style="text-align:left"><b>${esc(x.title || '未命名')}</b><small>${esc((x.text || '').replace(/\s+/g, ' ').slice(0, 40))}</small></button><button class="more" data-more="${x.id}">⋯</button></div>`).join(''); }
    body.innerHTML = h || '<div class="empty">大綱、人物、設定、素材都放這裡<br>按 ＋ 新增</div>';
  } else {
    const chs = all.filter(x => x.kind === 'ch'); const tot = chs.reduce((s, x) => s + (x.words || 0), 0);
    const d = await daily(); const days = [...Array(7)].map((_, i) => today(now() - (6 - i) * 864e5)); const mx = Math.max(1, ...days.map(k => d[k] || 0));
    body.innerHTML = `<div class="sum"><div><b>${tot.toLocaleString()}</b>本書字數</div><div><b>${chs.length}</b>章節</div><div><b>${chs.length ? Math.round(tot / chs.length).toLocaleString() : 0}</b>平均每章</div></div>
      <div class="vol"><span>近 7 天（全部作品）</span></div><div class="bar7">${days.map(k => `<div><span>${d[k] || 0}</span><i style="height:${(d[k] || 0) / mx * 80}px"></i><span>${k.slice(5).replace('-', '/')}</span></div>`).join('')}</div>
      <div class="vol"><span>本書目標字數</span></div><div class="row"><span class="t"><b>${b.goal ? b.goal.toLocaleString() + ' 字' : '未設定'}</b>${b.goal ? `<div class="goal"><i style="width:${Math.min(100, tot / b.goal * 100)}%"></i></div>` : ''}</span><button class="btn" id="setBkGoal">設定</button></div>`;
    $('#setBkGoal').onclick = async () => { const v = await ask('本書目標字數', '字數', b.goal || ''); if (v === null) return; b.goal = parseInt(v) || 0; await saveBook(b); renderBook(); };
  }
  body.querySelectorAll('[data-open]').forEach(el => el.onclick = () => openItem(el.dataset.open));
  body.querySelectorAll('[data-more]').forEach(el => el.onclick = () => itemMenu(el.dataset.more));
  body.querySelectorAll('[data-vol]').forEach(el => el.onclick = () => volMenu(el.dataset.vol));
}
$('#btnAdd').onclick = async () => {
  const b = C.book; if (!b) return;
  if (C.tab === 'note') { const c = await pick('新增資料', NOTE_CATS.map(x => [x, x])); if (!c) return; const t = await ask('新增' + c, '標題'); if (t === null) return; const it = await newItem(b, 'note', t || c, c); return openItem(it.id); }
  const r = await pick('新增', [['新章節', 'ch'], ['新分卷', 'vol']]); if (!r) return;
  if (r === 'vol') { const t = await ask('新分卷', '卷名', '第' + ((b.vols || []).length + 1) + '卷'); if (!t) return; b.vols = b.vols || []; b.vols.push({ id: uid(), title: t, order: b.vols.length + 1 }); await saveBook(b, true); C.tab = 'ch'; return renderBook(); }
  const chs = live(await itemsOf(b.id)).filter(x => x.kind === 'ch'); const last = chs[chs.length - 1];
  const t = await ask('新章節', '章節標題', '第' + (chs.length + 1) + '章'); if (t === null) return;
  const it = await newItem(b, 'ch', t || '未命名', last ? last.volId : null); openItem(it.id);
};
async function volMenu(vid) {
  const b = C.book, v = (b.vols || []).find(x => x.id === vid); if (!v) return;
  const r = await pick(v.title, [['在此卷新增章節', 'add'], ['重新命名', 'ren'], ['上移', 'up'], ['下移', 'down'], ['刪除此卷（章節保留）', 'del', 'warn']]); if (!r) return;
  const vs = b.vols.sort((a, c) => a.order - c.order); const i = vs.indexOf(v);
  if (r === 'add') { const t = await ask('新章節', '章節標題'); if (t === null) return; const it = await newItem(b, 'ch', t || '未命名', vid); return openItem(it.id); }
  if (r === 'ren') { const t = await ask('重新命名', '卷名', v.title); if (!t) return; v.title = t; }
  if (r === 'up' && i > 0) [vs[i - 1].order, v.order] = [v.order, vs[i - 1].order];
  if (r === 'down' && i < vs.length - 1) [vs[i + 1].order, v.order] = [v.order, vs[i + 1].order];
  if (r === 'del') { if (!(await confirmBox('刪除「' + v.title + '」', '卷內章節會移到「未分卷」。'))) return; for (const x of await itemsOf(b.id)) if (x.volId === vid) { x.volId = null; await saveItemMeta(x); } b.vols = vs.filter(x => x !== v); }
  await saveBook(b, true); renderBook();
}
async function itemMenu(id) {
  const it = await dbGet('items', id); if (!it) return;
  const isCh = it.kind === 'ch';
  const opts = [['重新命名', 'ren'], ['上移', 'up'], ['下移', 'down']];
  if (isCh && (C.book.vols || []).length) opts.push(['移到其他卷', 'mv']);
  if (!isCh) opts.push(['改分類', 'cat']);
  opts.push(['歷史版本', 'hist'], ['匯出 TXT', 'txt'], ['刪除', 'del', 'warn']);
  const r = await pick(it.title || '未命名', opts); if (!r) return;
  if (r === 'ren') { const t = await ask('重新命名', '標題', it.title); if (t === null) return; it.title = t; await saveItemMeta(it); }
  if (r === 'up' || r === 'down') {
    const sib = live(await itemsOf(it.bookId)).filter(x => x.kind === it.kind && (isCh ? (x.volId || null) === (it.volId || null) : (x.cat || '其他') === (it.cat || '其他')));
    const i = sib.findIndex(x => x.id === id), j = r === 'up' ? i - 1 : i + 1;
    if (j >= 0 && j < sib.length) { const o = sib[j]; [o.order, it.order] = [it.order, o.order]; if (o.order === it.order) it.order += r === 'up' ? -0.5 : 0.5; await saveItemMeta(o); await saveItemMeta(it); }
  }
  if (r === 'mv') { const v = await pick('移到', [['未分卷', '__none'], ...C.book.vols.sort((a, c) => a.order - c.order).map(v => [v.title, v.id])]); if (!v) return; it.volId = v === '__none' ? null : v; const sib = live(await itemsOf(it.bookId)).filter(x => x.kind === 'ch' && (x.volId || null) === it.volId && x.id !== it.id); it.order = (sib.length ? Math.max(...sib.map(x => x.order)) : 0) + 1; await saveItemMeta(it); }
  if (r === 'cat') { const c = await pick('改分類', NOTE_CATS.map(x => [x, x])); if (!c) return; it.cat = c; await saveItemMeta(it); }
  if (r === 'hist') return openHist(it);
  if (r === 'txt') return share(new Blob([(it.title ? it.title + '\n\n' : '') + it.text], { type: 'text/plain;charset=utf-8' }), safeName(it.title || '章節') + '.txt');
  if (r === 'del') { if (await confirmBox('刪除「' + (it.title || '未命名') + '」', '會移到回收站，可以復原。')) { await snap(it, '刪除前'); it.del = now(); await saveItemMeta(it); toast('已移到回收站'); } }
  renderBook();
}

/* ---------- editor ---------- */
const txt = $('#txt');
let saveT, snapAt = 0, lastWords = 0;
async function openItem(id) {
  const it = await dbGet('items', id); if (!it) return;
  if (!C.book || C.book.id !== it.bookId) C.book = await dbGet('books', it.bookId);
  C.item = it; lastWords = countWords(it.text); snapAt = now();
  txt.value = it.text || ''; $('#edTitle').value = it.title || '';
  $('#ed').classList.remove('focus'); show('ed'); updWC();
  const pos = await metaGet('pos:' + id, null);
  requestAnimationFrame(() => { if (pos != null) { txt.scrollTop = pos.s || 0; try { txt.setSelectionRange(pos.c, pos.c); } catch (e) {} } });
}
async function updWC() {
  const it = C.item; if (!it) return;
  const d = await daily();
  $('#edwc').textContent = `${countWords(txt.value).toLocaleString()} 字${it.kind === 'ch' ? ' · 今日 ' + (d[today()] || 0).toLocaleString() : ''}`;
}
async function flush(why) {
  clearTimeout(saveT); const it = C.item; if (!it) return;
  const v = txt.value;
  if (v !== it.text) {
    const w = countWords(v);
    if (it.kind === 'ch') await addDaily(w - lastWords);
    lastWords = w;
    const cur = await dbGet('items', it.id) || it;
    Object.assign(cur, { text: v, words: w, tu: now() });
    C.item = cur; await dbPut('items', cur); markDirty();
    if (now() - snapAt > 5 * 60e3 || why) { snapAt = now(); await snap(cur, why || '自動'); }
    $('#edstat').textContent = '已儲存 ' + fmtTime(now()).split(' ')[1];
  }
  await metaSet('pos:' + it.id, { s: txt.scrollTop, c: txt.selectionStart });
  updWC();
}
txt.addEventListener('input', () => { C.typedAt = now(); $('#edstat').textContent = '…'; clearTimeout(saveT); saveT = setTimeout(() => flush(), 500); });
function insertText(s, back = 0) {
  txt.focus();
  if (!document.execCommand('insertText', false, s)) { const a = txt.selectionStart, b = txt.selectionEnd; txt.setRangeText(s, a, b, 'end'); txt.dispatchEvent(new Event('input')); }
  if (back) { const p = txt.selectionStart - back; txt.setSelectionRange(p, p); }
}
txt.addEventListener('beforeinput', e => {
  if (!SET.indent || !C.item || C.item.kind !== 'ch') return;
  if (e.inputType === 'insertParagraph' || e.inputType === 'insertLineBreak') { e.preventDefault(); insertText('\n　　'); }
});
txt.addEventListener('focus', () => { if (SET.indent && C.item && C.item.kind === 'ch' && !txt.value) insertText('　　'); });
$('#edTitle').addEventListener('change', async () => { const it = await dbGet('items', C.item.id); it.title = $('#edTitle').value.trim(); C.item = it; await saveItemMeta(it); });
$('#edTitle').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); txt.focus(); } });
async function closeEd() {
  await flush(); if (C.item && C.item.text) await snap(C.item, '關閉');
  C.item = null; txt.blur(); show('book'); renderBook(); autoSync();
}
$('#edBack').onclick = closeEd;
function buildQbar() {
  const q = $('#qbar'); if (!q) return;
  const keys = (SET.quick || DEF.quick).split(/\s+/).filter(Boolean);
  q.innerHTML = '<button class="k" data-f="1">專注</button><button class="k" data-u="1">↶</button>' + keys.map(k => `<button data-q="${esc(k)}">${esc(k)}</button>`).join('');
}
$('#qbar').addEventListener('pointerdown', e => { if (e.target.closest('button')) e.preventDefault(); });
$('#qbar').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.f) { $('#ed').classList.toggle('focus'); return; }
  if (b.dataset.u) { txt.focus(); document.execCommand('undo'); return; }
  const k = b.dataset.q; const pair = /^(「」|『』|（）|“”|‘’|【】|《》|〈〉|\(\)|\[\])$/.test(k);
  insertText(k, pair ? 1 : 0);
});
$('#btnEdMore').onclick = async () => {
  const it = C.item; if (!it) return; await flush();
  const r = await pick(it.title || '未命名', [['歷史版本', 'hist'], ['一鍵排版（段首縮排、清多餘空行）', 'tidy'], ['一鍵排版＋中英文間加空格', 'tidy2'], ['專注模式', 'focus'], ['紙張與字型', 'look'], ['匯出本章 TXT', 'txt'], ['分享全文', 'share']]);
  if (!r) return;
  if (r === 'hist') return openHist(it);
  if (r === 'tidy' || r === 'tidy2') { await snap(it, '排版前'); txt.select(); insertText(tidy(txt.value, it.kind === 'ch', r === 'tidy2')); await flush(); toast('已排版，可從歷史版本還原'); }
  if (r === 'focus') $('#ed').classList.add('focus');
  if (r === 'look') lookSheet();
  if (r === 'txt') share(new Blob([(it.title ? it.title + '\n\n' : '') + txt.value], { type: 'text/plain;charset=utf-8' }), safeName(it.title || '章節') + '.txt');
  if (r === 'share') { if (navigator.share) navigator.share({ text: txt.value }).catch(() => {}); else { await navigator.clipboard.writeText(txt.value); toast('已複製'); } }
};
// keep editor above iOS keyboard
if (window.visualViewport) {
  const vv = visualViewport, ed = $('#ed');
  const fit = () => { ed.style.top = vv.offsetTop + 'px'; ed.style.height = vv.height + 'px'; ed.style.bottom = 'auto'; };
  vv.addEventListener('resize', fit); vv.addEventListener('scroll', fit); fit();
}

/* ---------- history ---------- */
async function openHist(it) {
  const hs = (await dbIdx('hist', 'itemId', it.id)).sort((a, b) => b.t - a.t);
  const b = sheet('歷史版本 · ' + (it.title || ''), hs.length ? '<div class="hist">' + hs.map((h, i) => `<button class="h" data-i="${i}" style="width:100%;text-align:left"><small>${fmtTime(h.t)} · ${h.words.toLocaleString()} 字${h.why ? ' · ' + esc(h.why) : ''}</small><p>${esc(h.text.slice(0, 120))}</p></button>`).join('') + '</div>' : '<div class="empty">還沒有歷史版本<br>寫作時每 5 分鐘、關閉章節、排版與同步前都會自動存一份</div>');
  b.onclick = async e => {
    const x = e.target.closest('[data-i]'); if (!x) return; const h = hs[+x.dataset.i];
    const bb = sheet(fmtTime(h.t) + ' 的版本', `<div class="prev">${esc(h.text)}</div><div style="display:flex;gap:10px;margin-top:12px"><button class="btn" id="hvCopy" style="flex:1">另存為新${it.kind === 'ch' ? '章節' : '資料'}</button><button class="btn pri" id="hvRes" style="flex:1">還原成此版本</button></div>`);
    bb.querySelector('#hvRes').onclick = async () => {
      const cur = await dbGet('items', it.id); await snap(cur, '還原前');
      const w = countWords(h.text); Object.assign(cur, { text: h.text, words: w, tu: now() }); await dbPut('items', cur); markDirty();
      if (C.item && C.item.id === it.id) { C.item = cur; txt.value = h.text; lastWords = w; updWC(); }
      closeSheet(); toast('已還原'); if (!C.item) renderBook();
    };
    bb.querySelector('#hvCopy').onclick = async () => { const bk = await dbGet('books', it.bookId); await newItem(bk, it.kind, (it.title || '') + '（' + fmtTime(h.t) + '）', it.kind === 'ch' ? it.volId : it.cat, h.text); closeSheet(); toast('已另存'); if (!C.item) renderBook(); };
  };
}

/* ---------- search ---------- */
async function searchBook() {
  const b = sheet('搜尋 · ' + C.book.title, '<div class="fld"><input id="sq" placeholder="關鍵字" enterkeyhint="search"></div><div id="sr"></div>');
  const q = b.querySelector('#sq'); setTimeout(() => q.focus(), 250);
  const items = live(await itemsOf(C.book.id));
  let t; q.oninput = () => { clearTimeout(t); t = setTimeout(run, 250); };
  function run() {
    const k = q.value.trim(), out = $('#sr'); if (!k) { out.innerHTML = ''; return; }
    const hits = []; for (const it of items) { let i = -1, n = 0; const s = it.text || ''; while ((i = s.indexOf(k, i + 1)) >= 0 && n < 5) { hits.push({ it, i }); n++; } if ((it.title || '').includes(k) && !n) hits.push({ it, i: -1 }); if (hits.length > 200) break; }
    out.innerHTML = hits.length ? `<div class="note">${hits.length} 處</div>` + hits.map((h, j) => { const s = h.it.text || ''; const a = Math.max(0, h.i - 18); return `<button class="hit" data-j="${j}"><small>${esc(h.it.title || '未命名')}</small><p>${h.i < 0 ? '' : esc(s.slice(a, h.i)) + '<mark>' + esc(k) + '</mark>' + esc(s.slice(h.i + k.length, h.i + k.length + 30))}</p></button>`; }).join('') : '<div class="empty">找不到</div>';
    out.querySelectorAll('[data-j]').forEach(el => el.onclick = async () => { const h = hits[+el.dataset.j]; closeSheet(); await openItem(h.it.id); if (h.i >= 0) setTimeout(() => { txt.focus(); txt.setSelectionRange(h.i, h.i + k.length); const lines = txt.value.slice(0, h.i).split('\n').length; txt.scrollTop = Math.max(0, lines * SET.fs * SET.lh - 120); }, 120); });
  }
}

/* ---------- export / import ---------- */
const safeName = s => (s || '未命名').replace(/[\\/:*?"<>|]/g, '_').slice(0, 60);
async function share(blob, name) {
  const f = new File([blob], name, { type: blob.type });
  if (navigator.canShare && navigator.canShare({ files: [f] })) { try { await navigator.share({ files: [f], title: name }); return; } catch (e) { if (e.name === 'AbortError') return; } }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
}
async function bookOutline(b) {
  const all = live(await itemsOf(b.id)).filter(x => x.kind === 'ch'); const vols = (b.vols || []).slice().sort((a, c) => a.order - c.order);
  const out = []; const none = all.filter(x => !x.volId || !vols.some(v => v.id === x.volId));
  if (none.length) out.push({ vol: null, chs: none });
  for (const v of vols) out.push({ vol: v.title, chs: all.filter(x => x.volId === v.id) });
  return out;
}
const xmlEsc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '');
function docxBlob(paras) { // paras: [{t, style:'Title'|'H1'|'H2'|null}]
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
async function exportBook(b, kind) {
  const o = await bookOutline(b); const name = safeName(b.title);
  if (kind === 'txt') { let s = b.title + '\n\n'; for (const g of o) { if (g.vol) s += '\n' + g.vol + '\n\n'; for (const c of g.chs) s += c.title + '\n\n' + (c.text || '') + '\n\n'; } return share(new Blob([s.replace(/\n{4,}/g, '\n\n\n')], { type: 'text/plain;charset=utf-8' }), name + '.txt'); }
  if (kind === 'md') { let s = '# ' + b.title + '\n\n'; for (const g of o) { if (g.vol) s += '## ' + g.vol + '\n\n'; for (const c of g.chs) s += (g.vol ? '### ' : '## ') + c.title + '\n\n' + (c.text || '').split('\n').map(l => l.replace(/^[　 ]+/, '')).join('\n\n').replace(/\n{3,}/g, '\n\n') + '\n\n'; } return share(new Blob([s], { type: 'text/markdown;charset=utf-8' }), name + '.md'); }
  const ps = [{ t: b.title, style: 'Title' }];
  for (const g of o) { if (g.vol) ps.push({ t: g.vol, style: 'Heading1' }); g.chs.forEach(c => { ps.push({ t: c.title, style: 'Heading2' }); (c.text || '').split('\n').forEach(l => ps.push({ t: l })); }); }
  return share(await docxBlob(ps), name + '.docx');
}
function pickFile(accept) { return new Promise(res => { const f = $('#fileIn'); f.value = ''; f.accept = accept; f.onchange = () => res(f.files[0] || null); f.click(); }); }
async function readTextSmart(file) {
  const buf = new Uint8Array(await file.arrayBuffer());
  let s = new TextDecoder('utf-8').decode(buf);
  const bad = (s.match(/�/g) || []).length;
  if (bad > 5) for (const enc of ['big5', 'gb18030']) { try { const t = new TextDecoder(enc).decode(buf); if ((t.match(/�/g) || []).length < bad) s = t; } catch (e) {} }
  return s.replace(/^﻿/, '');
}
async function importTxt(b) {
  const f = await pickFile('.txt,text/plain'); if (!f) return;
  const parts = splitChapters(await readTextSmart(f));
  if (!b) b = await newBook(f.name.replace(/\.txt$/i, ''));
  const ok = await confirmBox('匯入 ' + f.name, `辨識出 ${parts.length} 章，加入「${b.title}」？`, '匯入'); if (!ok) return;
  for (const p of parts) await newItem(b, 'ch', p.title, null, tidy(p.text, SET.indent, false));
  toast('已匯入 ' + parts.length + ' 章'); if (C.book && C.book.id === b.id) renderBook(); else openBook(b.id);
}

/* ---------- recycle bin ---------- */
async function openBin(only) {
  const books = (await dbAll('books')).filter(b => b.del && (!only || b.id === only.id));
  const items = []; for (const bk of (only ? [only] : (await dbAll('books')).filter(b => !b.del))) items.push(...(await itemsOf(bk.id)).filter(x => x.del && (x.text || x.title)).map(x => ({ ...x, bookTitle: bk.title })));
  const b = sheet('回收站', (books.length || items.length ? '' : '<div class="empty">空的</div>') +
    books.map(x => `<div class="row"><span class="t"><b>📕 ${esc(x.title)}</b><small>整本書 · ${fmtTime(x.del)}</small></span><button class="btn" data-rb="${x.id}">復原</button><button class="btn warn" data-xb="${x.id}">永久刪除</button></div>`).join('') +
    items.sort((a, c) => c.del - a.del).map(x => `<div class="row"><span class="t"><b>${esc(x.title || '未命名')}</b><small>${esc(x.bookTitle)} · ${fmtTime(x.del)}</small></span><button class="btn" data-ri="${x.id}">復原</button></div>`).join(''));
  b.onclick = async e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.dataset.rb) { const x = await dbGet('books', t.dataset.rb); x.del = 0; await saveBook(x); toast('已復原'); }
    if (t.dataset.ri) { const x = await dbGet('items', t.dataset.ri); x.del = 0; await saveItemMeta(x); toast('已復原'); }
    if (t.dataset.xb) {
      const x = await dbGet('books', t.dataset.xb);
      if (!(await confirmBox('永久刪除「' + x.title + '」', '本機與雲端都會刪除，無法復原。', '永久刪除', 'warn'))) return openBin(only);
      if (x.gistId && S.tok) { try { await gh('/gists/' + x.gistId, { method: 'DELETE', ok404: true }); } catch (er) { toast('雲端刪除失敗：' + er.message); return; } }
      for (const it of await itemsOf(x.id)) { for (const h of await dbIdx('hist', 'itemId', it.id)) await dbDel('hist', h.id); await dbDel('items', it.id); }
      await dbDel('books', x.id); toast('已永久刪除');
    }
    closeSheet(); refresh();
  };
}

/* ---------- settings ---------- */
function lookSheet() {
  const b = sheet('紙張與字型', `
    <div class="fld"><label>紙張</label><div class="seg" id="sPt">${[['paper', '米白'], ['white', '純白'], ['sepia', '羊皮'], ['green', '護眼綠'], ['blue', '霧藍'], ['night', '夜間'], ['black', '純黑']].map(([k, n]) => `<button data-v="${k}" class="${SET.pt === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="fld"><label>介面</label><div class="seg" id="sDk">${[['auto', '跟隨系統'], ['light', '淺色'], ['dark', '深色']].map(([k, n]) => `<button data-v="${k}" class="${SET.dark === k ? 'on' : ''}">${n}</button>`).join('')}</div></div>
    <div class="fld"><label>字型</label><div class="seg" id="sFf"><button data-v="sans" class="${SET.ff === 'sans' ? 'on' : ''}">黑體</button><button data-v="serif" class="${SET.ff === 'serif' ? 'on' : ''}">明體</button></div></div>
    <div class="fld"><label>字級 <span id="fsV">${SET.fs}</span></label><div class="seg"><button id="fsM">A−</button><button id="fsP">A＋</button></div></div>
    <div class="fld"><label>行距</label><div class="seg" id="sLh">${[1.6, 1.9, 2.2, 2.5].map(v => `<button data-v="${v}" class="${SET.lh == v ? 'on' : ''}">${v}</button>`).join('')}</div></div>`);
  const seg = (id, key, num) => b.querySelector(id).onclick = e => { const x = e.target.closest('[data-v]'); if (!x) return; SET[key] = num ? +x.dataset.v : x.dataset.v; b.querySelectorAll(id + ' button').forEach(y => y.classList.toggle('on', y === x)); saveSet(); };
  seg('#sPt', 'pt'); seg('#sDk', 'dark'); seg('#sFf', 'ff'); seg('#sLh', 'lh', true);
  b.querySelector('#fsM').onclick = () => { SET.fs = Math.max(13, SET.fs - 1); $('#fsV').textContent = SET.fs; saveSet(); };
  b.querySelector('#fsP').onclick = () => { SET.fs = Math.min(30, SET.fs + 1); $('#fsV').textContent = SET.fs; saveSet(); };
}
async function openSettings() {
  const last = await metaGet('lastSync', 0);
  const b = sheet('設定', `
    <div class="vol"><span>雲端同步</span></div>
    <div class="row"><span class="t"><b>${S.state === 'off' ? '尚未設定' : 'GitHub：' + esc(S.login)}</b><small>${S.state === 'off' ? '設定後，iPhone、Mac、任何瀏覽器都看到同一份' : (last ? '上次同步 ' + fmtTime(last) : '尚未同步') + (S.err ? ' · ' + esc(S.err) : '')}</small></span>${S.state === 'off' ? '<button class="btn pri" id="stSync">設定</button>' : '<button class="btn" id="stNow">立即同步</button>'}</div>
    ${S.state !== 'off' ? '<div class="lst"><button id="stRe">重新設定金鑰或密語</button><button id="stOff" class="warn">在這台裝置關閉同步</button></div>' : ''}
    <div class="vol"><span>寫作</span></div>
    <div class="lst"><button id="stLook">紙張、字型、字級、行距</button><button id="stIndent">段首自動縮排：${SET.indent ? '開' : '關'}</button><button id="stGoal">每日目標：${SET.goal ? SET.goal.toLocaleString() + ' 字' : '未設定'}</button><button id="stQuick">快捷輸入列</button></div>
    <div class="vol"><span>資料與安全</span></div>
    <div class="lst"><button id="stPin">${hasPin ? '密碼鎖：開' : '密碼鎖：關'}</button><button id="stBin">回收站</button><button id="stImp">匯入 TXT 成新書</button><button id="stBak">匯出完整備份（JSON）</button><button id="stRes">從備份還原</button></div>
    <p class="note" style="margin-top:16px">純寫 v1 · 資料先存在這台裝置，有網路時加密後同步到你的 GitHub 私密 Gist。</p>`);
  const on = (id, fn) => { const el = b.querySelector(id); if (el) el.onclick = fn; };
  on('#stSync', syncSheet); on('#stRe', syncSheet);
  on('#stNow', async () => { closeSheet(); await runSync(true); });
  on('#stOff', async () => { if (await confirmBox('關閉同步', '這台裝置的資料保留，只是不再上傳下載。雲端資料不受影響。', '關閉')) { await syncOff(); syncUI(); } });
  on('#stLook', lookSheet);
  on('#stIndent', async () => { SET.indent = !SET.indent; await saveSet(); openSettings(); });
  on('#stGoal', async () => { const v = await ask('每日目標字數', '字數（0 = 不設定）', SET.goal || ''); if (v === null) return; SET.goal = parseInt(v) || 0; await saveSet(); refresh(); });
  on('#stQuick', async () => { const v = await ask('快捷輸入列', '用空白隔開；成對符號（「」『』（））按下會把游標放中間', SET.quick, true); if (v === null) return; SET.quick = v.replace(/\n/g, ' ') || DEF.quick; await saveSet(); });
  on('#stPin', () => { closeSheet(); pinMenu(hasPin); });
  on('#stBin', () => openBin());
  on('#stImp', () => { closeSheet(); importTxt(null); });
  on('#stBak', backup); on('#stRes', restore);
}
async function backup() {
  const data = { app: 'purewrite', v: 1, at: now(), books: await dbAll('books'), items: await dbAll('items'), daily: await daily(), set: SET };
  share(new Blob([JSON.stringify(data)], { type: 'application/json' }), '純寫備份-' + today() + '.json');
}
async function restore() {
  const f = await pickFile('.json,application/json'); if (!f) return;
  let d; try { d = JSON.parse(await f.text()); if (d.app !== 'purewrite') throw 0; } catch (e) { return toast('不是純寫的備份檔'); }
  if (!(await confirmBox('從備份還原', `備份內有 ${d.books.length} 本書、${d.items.length} 個章節與資料。會與目前資料合併，較新的版本優先。`, '還原'))) return;
  for (const b of d.books) { const c = await dbGet('books', b.id); if (!c || (b.u || 0) > (c.u || 0)) await dbPut('books', { ...b, gistId: c ? c.gistId : b.gistId }); }
  for (const it of d.items) { const c = await dbGet('items', it.id); if (!c) await dbPut('items', { ...it, base: null }); else if ((it.tu || 0) > (c.tu || 0)) { await snap(c, '還原備份前'); await dbPut('items', { ...c, text: it.text, words: countWords(it.text), tu: now() }); } }
  markDirty(); toast('已還原'); closeSheet(); refresh();
}
function syncSheet() {
  const link = 'https://github.com/settings/tokens/new?scopes=gist&description=' + encodeURIComponent('純寫同步');
  const b = sheet('設定雲端同步', `
    <p class="note">每台裝置做一次。資料會先在裝置上用「同步密語」加密，再存到你 GitHub 帳號的私密 Gist，GitHub 和其他人都看不到內容。</p>
    <div class="fld"><label>1. 建立 GitHub 金鑰</label><a class="btn" href="${link}" target="_blank" rel="noopener" style="display:block;text-align:center;text-decoration:none">開啟 GitHub 建立金鑰 ↗</a>
      <p class="note">已預先勾好「gist」權限。Expiration 選 No expiration（或 1 年），按最下方 Generate token，複製 ghp_ 開頭那串。之後其他裝置可沿用同一串。</p></div>
    <div class="fld"><label>2. 貼上金鑰</label><input id="syTok" placeholder="ghp_…" autocomplete="off" autocapitalize="off" spellcheck="false"></div>
    <div class="fld"><label>3. 同步密語（每台裝置輸入一樣的）</label><input id="syPass" type="password" placeholder="至少 6 個字" autocomplete="new-password"><p class="note">忘記密語就解不開雲端資料（本機資料不受影響），請記在密碼管理器。</p></div>
    <button class="btn pri" id="syGo" style="width:100%">連線並同步</button><p class="note" id="syMsg"></p>`);
  b.querySelector('#syGo').onclick = async () => {
    const m = $('#syMsg'); m.textContent = '連線中…';
    try { const r = await syncSetup($('#syTok').value, $('#syPass').value); m.textContent = `已連上 ${r.login}${r.books ? `，雲端有 ${r.books} 本書` : ''}。同步中…`; closeSheet(); await runSync(true); }
    catch (e) { m.textContent = e.message || String(e); }
  };
}

/* ---------- sync glue ---------- */
function syncUI() {
  const p = $('#syncPill'); if (!p) return;
  const st = S.state; p.classList.toggle('err', st === 'err' || st === 'bad');
  p.textContent = st === 'off' ? '設定同步' : st === 'busy' ? '同步中…' : st === 'offline' ? '離線' : st === 'err' ? '同步失敗' : st === 'bad' ? '需重新設定' : C.dirty ? '待同步' : '已同步';
}
$('#syncPill').onclick = () => { if (S.state === 'off' || S.state === 'bad') return syncSheet(); if (S.state === 'err') toast(S.err, 4000); runSync(true); };
async function onPulled(bookId, ids, conflicts) {
  if (C.item && ids.includes(C.item.id) && now() - C.typedAt > 3000) {
    const it = await dbGet('items', C.item.id); C.item = it; const pos = txt.selectionStart; txt.value = it.text; lastWords = countWords(it.text); try { txt.setSelectionRange(pos, pos); } catch (e) {} updWC();
  }
  if (conflicts.length) toast(`兩台裝置同時改了 ${conflicts.length} 處，雲端版另存為「…（雲端衝突版）」`, 5000);
}
async function runSync(manual) {
  if (S.state === 'off') return;
  if (C.item) await flush();
  const wasDirty = C.dirty; C.dirty = false; await metaSet('dirty', false);
  const r = await syncAll(onPulled);
  if (S.state !== 'idle') { if (wasDirty) { C.dirty = true; await metaSet('dirty', true); } if (manual && S.err) toast(S.err, 4000); }
  else if (manual) toast('已同步');
  syncUI(); if (!C.item) refresh();
  return r;
}
let autoT;
function autoSync() { clearTimeout(autoT); autoT = setTimeout(() => { if (C.dirty && S.state !== 'off') runSync(); }, 1500); }
setInterval(() => { if (C.dirty && S.state !== 'off' && !S.busy && now() - C.typedAt > 8000) runSync(); }, 90e3);
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (C.item) flush(); if (C.dirty && S.state !== 'off') runSync(); if (hasPin) { $('#lock').classList.remove('hidden'); } }
  else { if (hasPin) lockIfNeeded(); if (S.state !== 'off' && now() - (S.last || 0) > 60e3) runSync(); }
});
window.addEventListener('online', () => { if (S.state !== 'off') runSync(); });
window.addEventListener('pagehide', () => { if (C.item) flush(); });
function refresh() { if (C.book && !$('#book').classList.contains('hidden')) renderBook(); else if (!$('#shelf').classList.contains('hidden')) renderShelf(); }

/* ---------- 4-digit lock (as in 月讀) ---------- */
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
    if (S.state !== 'off' && await confirmBox('忘記密碼', '會清除這台裝置的資料，之後從雲端同步回來（雲端以外、尚未同步的內容會遺失）。', '清除並重新同步', 'warn')) { _db && _db.close(); _db = null; indexedDB.deleteDatabase('purewrite'); setTimeout(() => location.reload(), 300); }
    else if (S.state === 'off') toast('未設定同步，無法重設。請回想密碼。', 3500);
    return;
  }
  if (st.buf.length >= 4) return;
  st.buf += b.textContent; drawDots();
  if (st.buf.length === 4) { const v = st.buf; await sleep(120); if (lockState === st) { lockState = null; st.res(v); } }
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

/* ---------- boot ---------- */
(async function boot() {
  try { await navigator.storage?.persist?.(); } catch (e) {}
  await loadSet();
  hasPin = !!(await metaGet('pin', null));
  C.dirty = !!(await metaGet('dirty', false));
  S.last = await metaGet('lastSync', 0);
  await syncLoad(); syncUI();
  await renderShelf();
  if (hasPin) await lockIfNeeded();
  if (S.state !== 'off') runSync();
})();
