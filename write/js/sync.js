'use strict';
/* 純寫 sync: end-to-end encrypted, one secret GitHub Gist per book */
const API = 'https://api.github.com';
const TAG = '[純寫] ';
const PACK_MAX_ITEMS = 40, PACK_MAX_CHARS = 200000;
const S = { tok: '', login: '', key: null, busy: false, state: 'off', err: '', last: 0 };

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

/* ---------- setup ---------- */
async function syncLoad() {
  const c = await metaGet('sync', null);
  if (!c || !c.tok || !c.pass) { S.state = 'off'; return false; }
  S.tok = c.tok; S.login = c.login; S.key = await deriveKey(c.pass, c.login); S.state = 'idle';
  return true;
}
async function syncSetup(tok, pass) {
  tok = tok.trim(); if (pass.length < 6) throw new Error('同步密語至少 6 個字');
  const login = await checkToken(tok);
  S.tok = tok; S.login = login; S.key = await deriveKey(pass, login);
  // verify against an existing book, if any
  const gs = await listGists();
  if (gs.length) { const g = await gh('/gists/' + gs[0].id); await dec(await fileText(g.files['book.dat'])); }
  await metaSet('sync', { tok, pass, login });
  S.state = 'idle'; return { login, books: gs.length };
}
async function syncOff() { await metaSet('sync', null); Object.assign(S, { tok: '', login: '', key: null, state: 'off' }); }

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
  const t0 = now();
  for (let attempt = 0; attempt < 3; attempt++) {
    let g = book.gistId ? await gh('/gists/' + book.gistId, { ok404: true }) : null;
    if (book.gistId && !g) book.gistId = null;
    const R = g ? await dec(await fileText(g.files['book.dat'])) : null;
    const ver = g && g.history && g.history[0] ? g.history[0].version : null;
    const L = await itemsOf(book.id);
    const lmap = Object.fromEntries(L.map(x => [x.id, x]));
    const rmap = R ? Object.fromEntries(R.items.map(x => [x.id, x])) : {};

    // book-level meta
    const nb = { ...book };
    if (R) {
      if ((R.u || 0) > (book.u || 0)) Object.assign(nb, { title: R.title, color: R.color, del: R.del || 0, goal: R.goal, u: R.u });
      if ((R.vu || 0) > (book.vu || 0)) Object.assign(nb, { vols: R.vols, vu: R.vu });
    }

    // which remote packs do we need?
    const need = new Set();
    for (const r of Object.values(rmap)) {
      if (r.del) continue; const l = lmap[r.id];
      if (!l || (r.h !== l.base && r.h !== hash(l.text))) need.add(r.p);
    }
    const rtext = {};
    for (const p of need) { const f = g.files['p' + p + '.dat']; if (f) Object.assign(rtext, await dec(await fileText(f))); }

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
    const RB = { v: 1, id: book.id, title: nb.title, color: nb.color, goal: nb.goal || 0, del: nb.del || 0, u: nb.u || 0, vols: nb.vols || [], vu: nb.vu || 0, items: metaOut };
    const metaChanged = !R || JSON.stringify(RB) !== JSON.stringify({ ...R, items: R.items.map(x => ({ id: x.id, kind: x.kind, title: x.title, volId: x.volId || null, cat: x.cat || null, ext: x.ext || 'txt', ct: x.ct || 0, order: x.order, u: x.u || 0, del: x.del || 0, h: x.h, p: x.p })) });

    if (metaChanged || dirty.size) {
      const files = { 'book.dat': { content: await enc(RB) } };
      for (const p of dirty) {
        const pk = {}; for (const it of out) if (!it.del && it.p === p) pk[it.id] = it.text;
        files['p' + p + '.dat'] = Object.keys(pk).length ? { content: await enc(pk) } : (g && g.files['p' + p + '.dat'] ? null : undefined);
        if (files['p' + p + '.dat'] === undefined) delete files['p' + p + '.dat'];
      }
      if (g) {
        const cm = await gh(`/gists/${g.id}/commits?per_page=1`);
        if (cm[0] && ver && cm[0].version !== ver) { await sleep(400); continue; } // someone wrote meanwhile; redo
        await gh('/gists/' + g.id, { method: 'PATCH', body: { files } });
      } else {
        const ng = await gh('/gists', { method: 'POST', body: { description: TAG + book.id, public: false, files } });
        nb.gistId = ng.id;
      }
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
    if (curBook && (curBook.u || 0) > t0) Object.assign(nb, { title: curBook.title, color: curBook.color, del: curBook.del, goal: curBook.goal, u: curBook.u });
    nb.syncedAt = now();
    await dbPut('books', nb);
    if (onPulled && (pulled.length || conflicts.length)) onPulled(book.id, pulled, conflicts);
    return { pulled: pulled.length, conflicts };
  }
  throw new Error('雲端忙碌中，稍後再試');
}

async function syncAll(onPulled) {
  if (!S.key) return { skipped: true };
  if (S.busy) return { busy: true };
  if (!navigator.onLine) { S.state = 'offline'; return { offline: true }; }
  S.busy = true; S.state = 'busy'; S.err = ''; syncUI();
  let conflicts = [];
  try {
    const local = await dbAll('books');
    const known = new Set(local.map(b => b.gistId).filter(Boolean));
    for (const b of local) { const r = await syncBook(b, onPulled); conflicts.push(...(r.conflicts || [])); }
    // remote books not yet on this device
    for (const g of await listGists()) {
      if (known.has(g.id)) continue;
      const id = g.description.slice(TAG.length).trim();
      if (local.some(b => b.id === id)) continue;
      const b = { id, title: '…', color: '#6b7a8f', u: 0, vu: 0, vols: [], gistId: g.id, created: now() };
      await syncBook(b, onPulled);
    }
    S.state = 'idle'; S.last = now(); await metaSet('lastSync', S.last);
  } catch (e) { S.state = e.code === 'auth' || e.code === 'pass' ? 'bad' : 'err'; S.err = e.message || String(e); console.warn(e); }
  finally { S.busy = false; syncUI(); }
  return { conflicts };
}
