'use strict';
/* 純寫 sync: end-to-end encrypted. Backends: Dropbox (app folder, one folder per book) or GitHub (one secret Gist per book) */
const API = 'https://api.github.com';
const TAG = '[純寫] ';
const DBX_KEY = 'mcvmptd1imx59lx';
const DBX_API = 'https://api.dropboxapi.com', DBX_CT = 'https://content.dropboxapi.com';
const PACK_MAX_ITEMS = 40, PACK_MAX_CHARS = 200000;
const S = { kind: '', tok: '', login: '', key: null, busy: false, state: 'off', err: '', last: 0, dbx: null };

/* ---------- crypto ---------- */
const b64 = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
const unb64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u; };
async function deriveKey(pass, login) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(pass), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'PBKDF2', salt: new TextEncoder().encode('purewrite:' + login.toLowerCase()), iterations: 210000, hash: 'SHA-256' }, base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}
async function enc(obj) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const ct = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, S.key, new TextEncoder().encode(JSON.stringify(obj))));
  const out = new Uint8Array(12 + ct.length); out.set(iv); out.set(ct, 12);
  return 'PW1:' + b64(out);
}
async function dec(str) {
  if (!str || !str.startsWith('PW1:')) throw new Error('格式不符');
  const u = unb64(str.slice(4));
  try { return JSON.parse(new TextDecoder().decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: u.subarray(0, 12) }, S.key, u.subarray(12)))); }
  catch (e) { const x = new Error('同步密語不符，無法解開雲端資料'); x.code = 'pass'; throw x; }
}

/* ---------- GitHub ---------- */
async function gh(path, opt = {}) {
  const r = await fetch(path.startsWith('http') ? path : API + path, {
    method: opt.method || 'GET', cache: 'no-store',
    headers: { Authorization: 'token ' + S.tok, Accept: 'application/vnd.github+json', ...(opt.body ? { 'Content-Type': 'application/json' } : {}) },
    body: opt.body ? JSON.stringify(opt.body) : undefined
  });
  if (r.status === 404 && opt.ok404) return null;
  if (r.status === 401) { const e = new Error('GitHub 金鑰失效或過期，請到設定重新貼上'); e.code = 'auth'; throw e; }
  if (!r.ok) { let m = ''; try { m = (await r.json()).message; } catch (x) {} throw new Error(`GitHub ${r.status} ${m || ''}`.trim()); }
  return opt.raw ? r : r.status === 204 ? null : r.json();
}
async function fileText(f) {
  if (!f) return null;
  if (!f.truncated) return f.content;
  const r = await fetch(f.raw_url, { cache: 'no-store' }); if (!r.ok) throw new Error('下載雲端檔案失敗'); return r.text();
}
async function checkToken(tok) {
  const r = await fetch(API + '/user', { cache: 'no-store', headers: { Authorization: 'token ' + tok, Accept: 'application/vnd.github+json' } });
  if (!r.ok) throw new Error('金鑰無效');
  const scopes = (r.headers.get('x-oauth-scopes') || '').split(',').map(s => s.trim());
  const u = await r.json();
  if (r.headers.get('x-oauth-scopes') !== null && !scopes.includes('gist')) throw new Error('金鑰沒有勾選 gist 權限');
  return u.login;
}
async function listGists() {
  const out = [];
  for (let p = 1; p < 30; p++) {
    const arr = await gh(`/gists?per_page=100&page=${p}`);
    out.push(...arr.filter(g => (g.description || '').startsWith(TAG) && g.files['book.dat']));
    if (arr.length < 100) break;
  }
  return out;
}

/* ---------- Dropbox ---------- */
const dbxRedirect = () => location.origin + location.pathname.replace(/index\.html$/, '');
const b64url = u8 => b64(u8).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const dbxKey = async () => DBX_KEY || (await metaGet('dbxKey', '')) || '';
const isStandalone = () => { try { return !!(navigator.standalone || matchMedia('(display-mode: standalone)').matches); } catch (e) { return false; } };
async function dbxLogin(paste) { // paste: open Dropbox in a new window and copy the code back (home-screen app keeps its own storage)
  const key = await dbxKey(); if (!key) throw new Error('還沒設定 Dropbox App key');
  const ver = b64url(crypto.getRandomValues(new Uint8Array(48)));
  const ch = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver))));
  localStorage.setItem('pw-dbx-ver', ver); localStorage.setItem('pw-dbx-mode', paste ? 'paste' : 'redirect');
  const q = new URLSearchParams({ client_id: key, response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', token_access_type: 'offline', ...(paste ? {} : { redirect_uri: dbxRedirect(), state: 'pw' }) });
  const url = 'https://www.dropbox.com/oauth2/authorize?' + q;
  if (paste) { window.open(url, '_blank'); return 'paste'; }
  location.href = url; return 'redirect';
}
async function dbxAuthUrl() { // built ahead of the tap, so the link opens without being blocked as a popup
  const key = await dbxKey(); if (!key) return '';
  let ver = localStorage.getItem('pw-dbx-ver');
  if (!ver || localStorage.getItem('pw-dbx-mode') !== 'paste') { ver = b64url(crypto.getRandomValues(new Uint8Array(48))); localStorage.setItem('pw-dbx-ver', ver); localStorage.setItem('pw-dbx-mode', 'paste'); }
  const ch = b64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ver))));
  return 'https://www.dropbox.com/oauth2/authorize?' + new URLSearchParams({ client_id: key, response_type: 'code', code_challenge: ch, code_challenge_method: 'S256', token_access_type: 'offline' });
}
async function dbxToken(params) {
  const r = await fetch(DBX_API + '/oauth2/token', { method: 'POST', cache: 'no-store', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: await dbxKey(), ...params }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error(j.error === 'invalid_grant' ? 'Dropbox 登入代碼失效，請重新登入' : 'Dropbox 登入失敗 ' + (j.error_description || j.error || r.status)); e.code = 'auth'; throw e; }
  return j;
}
async function dbxExchange(code) { // returns cfg (without pass) or null when this browser has no verifier
  const ver = localStorage.getItem('pw-dbx-ver'); if (!ver) return null;
  const paste = localStorage.getItem('pw-dbx-mode') === 'paste';
  const j = await dbxToken({ grant_type: 'authorization_code', code: code.trim(), code_verifier: ver, ...(paste ? {} : { redirect_uri: dbxRedirect() }) });
  localStorage.removeItem('pw-dbx-ver'); localStorage.removeItem('pw-dbx-mode');
  return { kind: 'dbx', rt: j.refresh_token, at: j.access_token, exp: now() + (j.expires_in || 14400) * 1000, acct: j.account_id };
}
async function dbxAuth(force) {
  const d = S.dbx;
  if (force || !d.at || d.exp - now() < 120e3) {
    const j = await dbxToken({ grant_type: 'refresh_token', refresh_token: d.rt });
    d.at = j.access_token; d.exp = now() + (j.expires_in || 14400) * 1000;
    const c = await metaGet('sync', null); if (c && c.kind === 'dbx') await metaSet('sync', { ...c, at: d.at, exp: d.exp });
  }
  return 'Bearer ' + d.at;
}
const asciiJSON = o => JSON.stringify(o).replace(/[\u007f-￿]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
async function dbx(url, opt = {}, retried) { // opt: {arg, body, json, raw}
  const h = { Authorization: await dbxAuth() };
  if (opt.arg !== undefined) h['Dropbox-API-Arg'] = asciiJSON(opt.arg);
  let body;
  if (opt.json !== undefined) { h['Content-Type'] = 'application/json'; body = JSON.stringify(opt.json); }
  else if (opt.body !== undefined) { h['Content-Type'] = 'application/octet-stream'; body = opt.body; }
  const r = await fetch(url, { method: 'POST', cache: 'no-store', headers: h, body });
  if (r.status === 401 && !retried) { await dbxAuth(true); return dbx(url, opt, true); }
  if (r.status === 401) { const e = new Error('Dropbox 登入失效，請到設定重新登入'); e.code = 'auth'; throw e; }
  if (r.status === 409) { let j = {}; try { j = await r.json(); } catch (x) {} const e = new Error('Dropbox：' + (j.error_summary || '衝突')); e.code = 409; e.sum = j.error_summary || ''; throw e; }
  if (r.status === 429) { await sleep(2000); return dbx(url, opt, retried); }
  if (!r.ok) {
    let t = ''; try { t = await r.text(); } catch (x) {}
    if (/scope/i.test(t)) { const e = new Error('Dropbox 權限不足：到 Dropbox App 的 Permissions 勾 files.content.read 和 files.content.write，按 Submit，再重新登入'); e.code = 'scope'; throw e; }
    throw new Error(('Dropbox ' + r.status + ' ' + t.replace(/\s+/g, ' ').slice(0, 160)).trim());
  }
  return opt.raw ? r : r.json();
}
async function dbxGet(path) { // -> {text, rev} | null
  try {
    const r = await dbx(DBX_CT + '/2/files/download', { arg: { path }, raw: true });
    let rev = null; try { rev = JSON.parse(r.headers.get('Dropbox-API-Result') || 'null').rev; } catch (e) {}
    const text = await r.text();
    if (!rev) { try { rev = (await dbx(DBX_API + '/2/files/get_metadata', { json: { path } })).rev; } catch (e) {} }
    return { text, rev };
  } catch (e) { if (e.code === 409 && /not_found/.test(e.sum)) return null; throw e; }
}
async function dbxPut(path, text, mode) {
  return dbx(DBX_CT + '/2/files/upload', { arg: { path, mode, autorename: false, mute: true }, body: new TextEncoder().encode(text) });
}
// all books live in one folder 純寫/<bookId>/ (older versions put them at the Dropbox top level)
const DBX_DIR = '/純寫', dbxDir = id => DBX_DIR + '/' + id;
async function dbxFolders(path) {
  const out = []; let j;
  try { j = await dbx(DBX_API + '/2/files/list_folder', { json: { path, recursive: false } }); }
  catch (e) { if (e.code === 409 && /not_found/.test(e.sum)) return out; throw e; }
  for (;;) {
    for (const x of j.entries) if (x['.tag'] === 'folder') out.push(x.name);
    if (!j.has_more) break;
    j = await dbx(DBX_API + '/2/files/list_folder/continue', { json: { cursor: j.cursor } });
  }
  return out;
}
let dbxMoving = null;
function dbxMigrate() { return dbxMoving || (dbxMoving = dbxMigrateRun().catch(e => { dbxMoving = null; throw e; })); }
async function dbxMigrateRun() { // move top-level book folders into 純寫/ before any sync, once per app start
  const have = new Set(await dbxFolders(DBX_DIR));
  for (const n of await dbxFolders('')) {
    if (!/^[a-z0-9]{10,20}$/.test(n) || have.has(n)) continue;
    try { await dbx(DBX_API + '/2/files/get_metadata', { json: { path: '/' + n + '/book.dat' } }); } catch (e) { if (e.code === 409) continue; throw e; }
    try { await dbx(DBX_API + '/2/files/move_v2', { json: { from_path: '/' + n, to_path: dbxDir(n), autorename: false } }); }
    catch (e) { if (e.code !== 409) throw e; }
  }
}
async function dbxListBooks() {
  await dbxMigrate();
  return (await dbxFolders(DBX_DIR)).filter(n => /^[\w-]+$/.test(n) && n[0] !== '_').map(id => ({ id }));
}

/* ---------- backends ---------- */
const BE = {
  gist: {
    async open(book) {
      const g = book.gistId ? await gh('/gists/' + book.gistId, { ok404: true }) : null;
      if (book.gistId && !g) book.gistId = null;
      return { exists: !!g, g, ver: g && g.history && g.history[0] ? g.history[0].version : null, read: n => g && g.files[n] ? fileText(g.files[n]) : null };
    },
    packName: p => 'p' + p + '.dat',
    async write(h, nb, w) { // w: {book, packs:{name:text}, stale:[name]}
      const files = { 'book.dat': { content: w.book } };
      for (const n in w.packs) files[n] = { content: w.packs[n] };
      for (const n of w.stale) if (!(n in files) && h.g && h.g.files[n]) files[n] = null;
      if (h.g) {
        const cm = await gh(`/gists/${h.g.id}/commits?per_page=1`);
        if (cm[0] && h.ver && cm[0].version !== h.ver) return false;
        await gh('/gists/' + h.g.id, { method: 'PATCH', body: { files } });
      } else {
        const ng = await gh('/gists', { method: 'POST', body: { description: TAG + nb.id, public: false, files } });
        nb.gistId = ng.id;
      }
      return true;
    },
    async list() { return (await listGists()).map(g => ({ id: g.description.slice(TAG.length).trim(), gistId: g.id })); },
    async remove(book) { if (book.gistId) await gh('/gists/' + book.gistId, { method: 'DELETE', ok404: true }); },
    async first() { const gs = await listGists(); if (!gs.length) return { n: 0 }; const g = await gh('/gists/' + gs[0].id); return { n: gs.length, dat: await fileText(g.files['book.dat']) }; }
  },
  dbx: {
    async open(book) {
      await dbxMigrate(); const dir = dbxDir(book.id), f = await dbxGet(dir + '/book.dat');
      return { exists: !!f, rev: f && f.rev, dat: f && f.text, read: async n => n === 'book.dat' ? (f && f.text) : ((await dbxGet(dir + '/' + n)) || {}).text ?? null };
    },
    packName: p => 'p' + p + '-' + uid().slice(0, 8) + '.dat',
    async write(h, nb, w) {
      const dir = dbxDir(nb.id);
      for (const n in w.packs) await dbxPut(dir + '/' + n, w.packs[n], 'overwrite');
      try { await dbxPut(dir + '/book.dat', w.book, h.exists && h.rev ? { '.tag': 'update', update: h.rev } : 'add'); }
      catch (e) {
        if (e.code === 409) { dbx(DBX_API + '/2/files/delete_batch', { json: { entries: Object.keys(w.packs).map(n => ({ path: dir + '/' + n })) } }).catch(() => {}); return false; }
        throw e;
      }
      const st = w.stale.filter(n => !(n in w.packs));
      if (st.length) dbx(DBX_API + '/2/files/delete_batch', { json: { entries: st.map(n => ({ path: dir + '/' + n })) } }).catch(() => {});
      return true;
    },
    list: dbxListBooks,
    async remove(book) { await dbxMigrate(); try { await dbx(DBX_API + '/2/files/delete_v2', { json: { path: dbxDir(book.id) } }); } catch (e) { if (!(e.code === 409 && /not_found/.test(e.sum))) throw e; } },
    async plainPut(path, text) { await dbxPut(path, text, 'overwrite'); },
    async plainDel(path) { try { await dbx(DBX_API + '/2/files/delete_v2', { json: { path } }); } catch (e) { if (!(e.code === 409 && /not_found/.test(e.sum))) throw e; } },
    async first() { const bs = await dbxListBooks(); for (const b of bs) { const f = await dbxGet(dbxDir(b.id) + '/book.dat'); if (f) return { n: bs.length, dat: f.text }; } return { n: 0 }; }
  }
};
const be = () => BE[S.kind];

/* ---------- setup ---------- */
async function syncLoad() {
  const c = await metaGet('sync', null);
  if (!c || !c.pass || !(c.tok || c.rt)) { S.state = 'off'; S.kind = ''; return false; }
  if (c.kind === 'dbx') { S.kind = 'dbx'; S.dbx = { rt: c.rt, at: c.at, exp: c.exp || 0 }; S.login = 'Dropbox'; S.key = await deriveKey(c.pass, 'dbx:' + c.acct); }
  else { S.kind = 'gist'; S.tok = c.tok; S.login = c.login; S.key = await deriveKey(c.pass, c.login); }
  S.state = 'idle';
  return true;
}
async function verifyPass() { const f = await be().first(); if (f.dat) await dec(f.dat); return f.n; }
async function syncSetup(tok, pass) {
  tok = tok.trim(); if (pass.length < 6) throw new Error('同步密語至少 6 個字');
  const login = await checkToken(tok);
  const prev = { ...S };
  Object.assign(S, { kind: 'gist', tok, login, key: await deriveKey(pass, login) });
  let books; try { books = await verifyPass(); } catch (e) { Object.assign(S, prev); throw e; }
  await metaSet('sync', { kind: 'gist', tok, pass, login });
  S.state = 'idle'; return { login, books };
}
async function syncSetupDbx(cfg, pass) { // cfg from dbxExchange
  if (pass.length < 6) throw new Error('同步密語至少 6 個字');
  const prev = { ...S };
  Object.assign(S, { kind: 'dbx', dbx: { rt: cfg.rt, at: cfg.at, exp: cfg.exp }, login: 'Dropbox', key: await deriveKey(pass, 'dbx:' + cfg.acct) });
  let books; try { books = await verifyPass(); } catch (e) { Object.assign(S, prev); throw e; }
  await metaSet('sync', { ...cfg, at: S.dbx.at, exp: S.dbx.exp, pass });
  S.state = 'idle'; return { login: 'Dropbox', books };
}
async function syncRemoveBook(book) { if (S.key && be()) await be().remove(book); }
async function syncOff() { await metaSet('sync', null); Object.assign(S, { kind: '', tok: '', login: '', key: null, dbx: null, state: 'off' }); }

/* ---------- book sync ---------- */
function assignPacks(items, rmap) {
  const packs = {}; // p -> {n, chars}
  for (const it of items) if (!it.del && it.p != null) { const k = packs[it.p] || (packs[it.p] = { n: 0, c: 0 }); k.n++; k.c += (it.text || '').length; }
  let next = Math.max(-1, ...Object.keys(packs).map(Number)) + 1;
  for (const it of items) {
    if (it.del || it.p != null) continue;
    let p = Object.keys(packs).map(Number).sort((a, b) => b - a).find(k => packs[k].n < PACK_MAX_ITEMS && packs[k].c + (it.text || '').length < PACK_MAX_CHARS);
    if (p == null) { p = next++; packs[p] = { n: 0, c: 0 }; }
    it.p = p; packs[p].n++; packs[p].c += (it.text || '').length;
  }
}

async function syncBook(book, onPulled) {
  const t0 = now(), remoteOnly = book.remoteOnly; delete book.remoteOnly;
  for (let attempt = 0; attempt < 3; attempt++) {
    const B = be(), H = await B.open(book);
    const R = H.exists ? await dec(await H.read('book.dat')) : null;
    if (!R && remoteOnly) return { pulled: 0, conflicts: [] };
    const pf = p => (R && R.pf && R.pf[p]) || 'p' + p + '.dat';
    const L = await itemsOf(book.id);
    const lmap = Object.fromEntries(L.map(x => [x.id, x]));
    const rmap = R ? Object.fromEntries(R.items.map(x => [x.id, x])) : {};

    // book-level meta
    const nb = { ...book };
    if (R) {
      if ((R.u || 0) > (book.u || 0)) Object.assign(nb, { title: R.title, color: R.color, del: R.del || 0, goal: R.goal, plain: !!R.plain, u: R.u });
      if ((R.vu || 0) > (book.vu || 0)) Object.assign(nb, { vols: R.vols, vu: R.vu });
    }

    // which remote packs do we need?
    const need = new Set();
    for (const r of Object.values(rmap)) {
      if (r.del) continue; const l = lmap[r.id];
      if (!l || (r.h !== l.base && r.h !== hash(l.text))) need.add(r.p);
    }
    const rtext = {};
    for (const p of need) { const t = await H.read(pf(p)); if (t) Object.assign(rtext, await dec(t)); }

    const out = [], pulled = [], conflicts = [];
    for (const id of new Set([...Object.keys(lmap), ...Object.keys(rmap)])) {
      const l = lmap[id], r = rmap[id];
      const m = mergeMeta(l, r); m.bookId = book.id; m.kind = m.kind || 'ch';
      if (!l) { m.text = ''; m.base = null; m.tu = r.u; }
      if (r && r.p != null) m.p = r.p;
      if (m.del) { out.push(m); continue; }
      const lh = l ? hash(l.text) : null, rh = r && !r.del ? r.h : null;
      const d = decideText(lh, rh, l ? l.base : null, !!l, rh != null);
      if (d === 'pull') {
        if (!(id in rtext)) throw new Error('雲端資料缺漏，稍後再試');
        if (l && l.text) await snap(l, '雲端更新前');
        m.text = rtext[id]; m.tu = Math.max(r.u || 0, now()); pulled.push(id);
      } else if (d === 'conflict') {
        await snap(l, '衝突前本機版');
        const cp = { id: uid(), bookId: book.id, kind: m.kind, cat: m.cat, ext: m.ext, ct: now(), title: (m.title || '') + '（雲端衝突版）', volId: m.volId, order: (m.order || 0) + 0.5, u: now(), tu: now(), del: 0, base: null, text: rtext[id] ?? '', p: null };
        out.push(cp); conflicts.push(cp.title);
        m.text = l.text;
      } else m.text = l ? l.text : '';
      out.push(m);
    }

    // drop pack of items whose text changed if pack would overflow? keep simple: reassign only new
    for (const it of out) if (it.del) it.p = null;
    assignPacks(out, rmap);
    for (const it of out) it.h = it.del ? null : hash(it.text);

    // changed packs
    const dirty = new Set();
    for (const it of out) {
      const r = rmap[it.id];
      if (!it.del && (!r || r.del || r.h !== it.h || r.p !== it.p)) dirty.add(it.p);
      if (r && !r.del && r.p != null && (it.del || r.p !== it.p)) dirty.add(r.p);
    }
    const metaOut = out.map(it => ({ id: it.id, kind: it.kind, title: it.title, volId: it.volId || null, cat: it.cat || null, ext: it.ext || 'txt', ct: it.ct || 0, order: it.order, u: it.u || 0, del: it.del || 0, h: it.h, p: it.del ? null : it.p }));
    const RB = { v: 1, id: book.id, title: nb.title, color: nb.color, goal: nb.goal || 0, del: nb.del || 0, ...(nb.plain ? { plain: true } : {}), u: nb.u || 0, vols: nb.vols || [], vu: nb.vu || 0, items: metaOut };
    const metaChanged = !R || JSON.stringify(RB) !== JSON.stringify({ ...R, pf: undefined, items: R.items.map(x => ({ id: x.id, kind: x.kind, title: x.title, volId: x.volId || null, cat: x.cat || null, ext: x.ext || 'txt', ct: x.ct || 0, order: x.order, u: x.u || 0, del: x.del || 0, h: x.h, p: x.p })) });

    if (metaChanged || dirty.size) {
      const packs = {}, npf = {};
      const used = new Set(out.filter(it => !it.del).map(it => it.p));
      for (const p of used) npf[p] = dirty.has(p) ? B.packName(p) : pf(p);
      for (const p of dirty) if (used.has(p)) { const pk = {}; for (const it of out) if (!it.del && it.p === p) pk[it.id] = it.text; packs[npf[p]] = await enc(pk); }
      const oldNames = R ? [...new Set(R.items.filter(x => !x.del && x.p != null).map(x => pf(x.p)))] : [];
      const keep = new Set(Object.values(npf));
      const ok = await B.write(H, nb, { book: await enc({ ...RB, pf: npf }), packs, stale: oldNames.filter(n => !keep.has(n)) });
      if (!ok) { await sleep(400); continue; } // someone wrote meanwhile; redo
    }

    // save locally, without clobbering typing that happened during sync
    for (const it of out) {
      const cur = await dbGet('items', it.id);
      const rec = { ...it, base: it.del ? (cur && cur.base) || null : it.h };
      if (cur && (cur.tu || 0) > t0) { rec.text = cur.text; rec.tu = cur.tu; if ((cur.u || 0) > t0) Object.assign(rec, { title: cur.title, volId: cur.volId, order: cur.order, del: cur.del, u: cur.u }); }
      rec.words = countWords(rec.text);
      await dbPut('items', rec);
    }
    const curBook = await dbGet('books', book.id);
    if (curBook && (curBook.u || 0) > t0) Object.assign(nb, { title: curBook.title, color: curBook.color, del: curBook.del, goal: curBook.goal, plain: curBook.plain, u: curBook.u });
    if (B.plainPut) try { await plainCopy(B, nb, out, R); } catch (e) { console.warn('plain copy', e); }
    nb.syncedAt = now();
    await dbPut('books', nb);
    if (onPulled && (pulled.length || conflicts.length)) onPulled(book.id, pulled, conflicts);
    return { pulled: pulled.length, conflicts };
  }
  throw new Error('雲端忙碌中，稍後再試');
}

/* opt-in plain-text copy of one book (純寫/_Claude/<書名>.md), so Claude can read it; the encrypted copy stays the real sync data */
const PLAIN_DIR = '/純寫/_Claude';
const plainName = t => (String(t || '未命名').replace(/[\\/:*?"<>|\u0000-\u001f]/g, '_').replace(/^[ .]+|[ .]+$/g, '').slice(0, 80) || '未命名');
function bookMarkdown(b, items) {
  const by = (a, c) => (a.order || 0) - (c.order || 0);
  const vols = (b.vols || []).slice().sort(by), vid = new Set(vols.map(v => v.id));
  const live = items.filter(x => !x.del), chs = live.filter(x => x.kind !== 'note').sort(by), notes = live.filter(x => x.kind === 'note').sort(by);
  const one = x => '### ' + (x.title || '未命名') + '\n\n' + (x.text || '').replace(/\s+$/, '') + '\n';
  const L = ['# ' + (b.title || '未命名'), ''];
  chs.filter(x => !x.volId || !vid.has(x.volId)).forEach(x => L.push(one(x)));
  for (const v of vols) { L.push('## ' + (v.title || '未命名卷') + '\n'); chs.filter(x => x.volId === v.id).forEach(x => L.push(one(x))); }
  if (notes.length) { L.push('## 資料\n'); notes.forEach(x => L.push(one(x))); }
  return L.join('\n');
}
async function plainCopy(B, nb, out, R) {
  if (!nb.plain || nb.del) { if (nb.plainPath || (R && R.plain)) { await B.plainDel(nb.plainPath || PLAIN_DIR + '/' + plainName(nb.title) + '.md'); nb.plainPath = null; nb.plainH = null; } return; }
  const md = bookMarkdown(nb, out), h = hash(md), path = PLAIN_DIR + '/' + plainName(nb.title) + '.md';
  if (h === nb.plainH && path === nb.plainPath) return;
  await B.plainPut(path, md);
  if (nb.plainPath && nb.plainPath !== path) await B.plainDel(nb.plainPath);
  nb.plainPath = path; nb.plainH = h;
}

async function syncAll(onPulled) {
  if (!S.key) return { skipped: true };
  if (S.busy) return { busy: true };
  if (!navigator.onLine) { S.state = 'offline'; return { offline: true }; }
  S.busy = true; S.state = 'busy'; S.err = ''; syncUI();
  let conflicts = [];
  try {
    const local = await dbAll('books');
    for (const b of local) { const r = await syncBook(b, onPulled); conflicts.push(...(r.conflicts || [])); }
    // remote books not yet on this device
    for (const rb of await be().list()) {
      if (local.some(b => b.id === rb.id || (rb.gistId && b.gistId === rb.gistId))) continue;
      const b = { id: rb.id, title: '…', color: '#6b7a8f', u: 0, vu: 0, vols: [], created: now(), remoteOnly: true, ...(rb.gistId ? { gistId: rb.gistId } : {}) };
      await syncBook(b, onPulled);
    }
    S.state = 'idle'; S.last = now(); await metaSet('lastSync', S.last);
  } catch (e) { S.state = e.code === 'auth' || e.code === 'pass' ? 'bad' : 'err'; S.err = e.message || String(e); console.warn(e); }
  finally { S.busy = false; syncUI(); }
  return { conflicts };
}
