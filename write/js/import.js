'use strict';
/* 純寫 importers: 純純寫作 .pwb / .db、「匯出全部內容」ZIP、資料夾 ZIP、TXT/MD
   normalized result: [{ title, src, chs:[{title,text,ext,ct,tu,vol}] , vols:[title...] }]   (vol = index into vols or -1) */

function decodeBytes(buf) {
  let s = new TextDecoder('utf-8').decode(buf);
  const bad = (s.match(/�/g) || []).length;
  if (bad > 5) for (const enc of ['big5', 'gb18030']) { try { const t = new TextDecoder(enc).decode(buf); if ((t.match(/�/g) || []).length < bad) s = t; } catch (e) {} }
  return s.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
}
const isZip = u8 => u8[0] === 0x50 && u8[1] === 0x4b;
const isSqlite = u8 => new TextDecoder().decode(u8.slice(0, 15)) === 'SQLite format 3';
const baseName = p => p.split('/').pop();
const stripExt = n => n.replace(/\.(txt|md|markdown|text)$/i, '');
const TEXT_RE = /\.(txt|md|markdown|text)$/i;

let _SQL;
async function loadSQL() {
  if (_SQL) return _SQL;
  if (!G.initSqlJs) await new Promise((res, rej) => { const s = document.createElement('script'); s.src = '../vendor/sql-wasm.js'; s.onload = res; s.onerror = () => rej(new Error('讀取資料庫元件失敗，請連網後再試')); document.head.appendChild(s); });
  _SQL = await G.initSqlJs({ locateFile: f => '../vendor/' + f });
  return _SQL;
}

/* ---- 純純寫作資料庫（Folder / Category / Article） ---- */
async function parsePWDb(u8, src) {
  const SQL = await loadSQL();
  const db = new SQL.Database(u8);
  try {
    const cols = t => { try { return db.exec(`PRAGMA table_info(${t})`)[0]?.values.map(r => r[1]) || []; } catch (e) { return []; } };
    const rows = (q, p) => { const st = db.prepare(q); if (p) st.bind(p); const out = []; while (st.step()) out.push(st.getAsObject()); st.free(); return out; };
    const fc = cols('Folder'), ac = cols('Article'), cc = cols('Category');
    if (!ac.includes('content')) throw new Error('這不是純純寫作的資料庫');
    const has = (c, k) => c.includes(k);
    const ord = c => (has(c, 'orderKey') ? "COALESCE(orderKey,'')," : '') + (has(c, 'rank') ? 'rank,' : '') + (has(c, 'createTime') ? 'createTime' : has(c, 'createdTime') ? 'createdTime' : 'rowid');
    const notDel = c => has(c, 'deleted') ? 'COALESCE(deleted,0)=0' : '1';
    const folders = fc.length ? rows(`SELECT * FROM Folder WHERE id!='PW_Trash' AND ${notDel(fc)} ORDER BY ${ord(fc)}`) : [{ id: null, name: src }];
    const out = [];
    for (const f of folders) {
      const cats = cc.length && f.id != null ? rows(`SELECT * FROM Category WHERE folderId=? AND ${notDel(cc)} ORDER BY ${ord(cc)}`, [f.id]) : [];
      const arts = rows(`SELECT * FROM Article WHERE ${f.id != null ? 'folderId=? AND' : ''} ${notDel(ac)} ORDER BY ${ord(ac)}`, f.id != null ? [f.id] : undefined);
      if (!arts.length && !cats.length) continue;
      const vi = Object.fromEntries(cats.map((c, i) => [c.id, i]));
      out.push({
        title: f.name || '未命名作品', src, desc: f.description || '',
        vols: cats.map(c => c.name || '未命名卷'),
        chs: arts.map(a => ({ title: a.title || '', text: (a.content || '').replace(/\r\n?/g, '\n'), ext: /md|markdown/i.test(a.extension || '') ? 'md' : 'txt', ct: +a.createTime || 0, tu: +a.updateTime || 0, vol: a.categoryId in vi ? vi[a.categoryId] : -1 }))
      });
    }
    return out;
  } finally { db.close(); }
}

/* ---- ZIP：.pwb 備份 或 資料夾結構（書/卷/篇章.txt） ---- */
async function parseZip(u8, name, opt = {}) {
  const z = await JSZip.loadAsync(u8);
  const ents = Object.values(z.files).filter(f => !f.dir && !/(^|\/)(__MACOSX|\.DS_Store)|(^|\/)\._/.test(f.name));
  const dbs = ents.filter(f => /\.db$/i.test(f.name) && !/history/i.test(baseName(f.name)));
  if (dbs.length) { // 純純寫作 .pwb
    let best = null, bu = null;
    for (const f of dbs) { const b = await f.async('uint8array'); if (isSqlite(b) && (!bu || b.length > bu.length)) { best = f; bu = b; } }
    if (bu) return parsePWDb(bu, name);
  }
  const files = ents.filter(f => TEXT_RE.test(f.name) && !/(^|\/)Assets\//i.test(f.name));
  if (!files.length) throw new Error('壓縮檔裡沒有找到文字檔或純純寫作備份');
  // strip a single common top folder only when it wraps several books (or none)
  let parts = files.map(f => f.name.split('/'));
  const tops = new Set(parts.map(p => p.length > 1 ? p[0] : ''));
  const depth = Math.max(...parts.map(p => p.length));
  const wrapped = tops.size === 1 && !tops.has('') && depth >= 3;
  const autoUn = depth >= 4 || /^(純寫作品|PureWriter|純純寫作|Pure ?Writer)/i.test([...tops][0] || '');
  if (wrapped && (opt.unwrap ?? autoUn)) parts = parts.map(p => p.slice(1));
  const zipTitle = stripExt(name.replace(/\.(zip|pwb)$/i, ''));
  const books = new Map(); // title -> {vols: Map, loose: []}
  for (let i = 0; i < files.length; i++) {
    const p = parts[i]; let bookT, volT = null;
    if (p.length === 1) bookT = zipTitle;
    else if (p.length === 2) bookT = p[0];
    else { bookT = p[0]; volT = p.slice(1, -1).join(' / '); }
    if (!books.has(bookT)) books.set(bookT, { vols: new Map(), loose: [] });
    const B = books.get(bookT), file = { f: files[i], name: p[p.length - 1] };
    if (volT == null) B.loose.push(file); else { if (!B.vols.has(volT)) B.vols.set(volT, []); B.vols.get(volT).push(file); }
  }
  const out = [];
  for (const [title, B] of books) {
    const volNames = smartSort([...B.vols.keys()], x => x);
    const chs = [];
    const add = async (list, vol) => { for (const it of smartSort(list, x => x.name)) chs.push({ title: stripExt(it.name).replace(/^\d{1,4}[-_.\s]+(?=\S)/, ''), text: decodeBytes(await it.f.async('uint8array')), ext: /\.(md|markdown)$/i.test(it.name) ? 'md' : 'txt', ct: +it.f.date || 0, tu: +it.f.date || 0, vol }); };
    await add(B.loose, -1);
    for (let v = 0; v < volNames.length; v++) await add(B.vols.get(volNames[v]), v);
    out.push({ title, src: name, vols: volNames, chs });
  }
  out.wrapper = wrapped ? [...tops][0] : null; out.unwrapped = wrapped && (opt.unwrap ?? autoUn);
  return out;
}

/* ---- 單一 TXT / MD：依「第X章」自動分章 ---- */
function parseText(text, name) {
  const md = /\.(md|markdown)$/i.test(name);
  const parts = splitChapters(text);
  return [{ title: stripExt(name), src: name, vols: [], chs: parts.map(p => ({ title: p.title, text: p.text, ext: md ? 'md' : 'txt', ct: 0, tu: 0, vol: -1 })) }];
}

async function parseImport(file, opt) {
  const u8 = new Uint8Array(await file.arrayBuffer());
  if (isZip(u8)) return parseZip(u8, file.name, opt);
  if (isSqlite(u8)) return parsePWDb(u8, file.name.replace(/\.db$/i, ''));
  return parseText(decodeBytes(u8), file.name);
}

if (typeof module !== 'undefined') module.exports = { parseImport, parseZip, parsePWDb, parseText, decodeBytes };
