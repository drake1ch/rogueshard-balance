// Сайт редактора баланса (GitHub Pages). Локально редактор работает с маленьким сервером
// (tools/LootEditor/Server.cs): он хранит balance_overrides.gml в папке output. На сайте сервера
// нет, и этот скрипт отвечает на те же запросы /api/* сам:
//
//  - файл баланса берётся из репозитория (последний коммит ветки main), так что правки мода,
//    которые мы туда кладём, дизайнер получает при каждом открытии сайта;
//  - то, что дизайнер наредактировал и ещё не отправил, хранится в его браузере (черновик и
//    файл, от которого он начат) и при открытии накладывается на свежий файл: правки в разных
//    местах сливаются сами; если одно и то же место поменяли и мы, и он, остаётся его значение,
//    а сайт показывает, где это было;
//  - «Отправить» записывает файл в репозиторий коммитом от имени дизайнера (его ключ GitHub с
//    правом записи в этот репозиторий хранится только в его браузере); «Скачать» отдаёт файл.
(() => {
  'use strict';

  const REPO = 'drake1ch/rogueshard-balance';
  const BRANCH = 'main';
  const FILE = 'balance_overrides.gml';
  const KEY = { draft: 'site.draft', base: 'site.base', token: 'site.token', presets: 'site.presets', who: 'site.who' };

  const realFetch = window.fetch.bind(window);
  // Мелочи (ключ, пресеты) - в localStorage. Черновик и базовый файл - по мегабайту, а
  // localStorage у сайтов на drake1ch.github.io общий с вики и мал (запись молча не проходила),
  // поэтому они в IndexedDB.
  const store = {
    get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
    set: (k, v) => { try { localStorage.setItem(k, v); return true; } catch { return false; } },
    del: (k) => { try { localStorage.removeItem(k); } catch { /* nothing */ } },
  };
  let dbPromise = null;
  const db = () => dbPromise || (dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open('rogueshard-balance', 1);
    req.onupgradeneeded = () => req.result.createObjectStore('kv');
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  }));
  const big = {
    async get(k) {
      const d = await db();
      return new Promise((resolve, reject) => {
        const r = d.transaction('kv').objectStore('kv').get(k);
        r.onsuccess = () => resolve(r.result === undefined ? null : r.result);
        r.onerror = () => reject(r.error);
      });
    },
    async set(k, v) {
      const d = await db();
      return new Promise((resolve, reject) => {
        const t = d.transaction('kv', 'readwrite');
        t.objectStore('kv').put(v, k);
        t.oncomplete = () => resolve(true);
        t.onerror = () => reject(t.error);
      });
    },
    async del(k) {
      const d = await db();
      return new Promise((resolve) => {
        const t = d.transaction('kv', 'readwrite');
        t.objectStore('kv').delete(k);
        t.oncomplete = () => resolve(true);
        t.onerror = () => resolve(false);
      });
    },
  };
  let dirty = false;
  // Первая версия сайта (04.12.2026) пробовала держать их в localStorage - убрать остатки.
  store.del(KEY.draft);
  store.del(KEY.base);
  const reply = (body, status = 200) =>
    new Response(typeof body === 'string' ? body : JSON.stringify(body), {
      status, headers: { 'Content-Type': 'application/json; charset=utf-8' },
    });

  // ---- GitHub ---------------------------------------------------------------

  async function gh(path, opts = {}) {
    const token = store.get(KEY.token);
    const headers = { Accept: 'application/vnd.github+json' };
    if (token) headers.Authorization = 'Bearer ' + token;
    if (opts.body) headers['Content-Type'] = 'application/json';
    const r = await realFetch('https://api.github.com' + path, {
      method: opts.method || 'GET', headers, cache: 'no-store',
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    if (!r.ok) {
      const text = await r.text();
      const err = new Error('GitHub ' + r.status + ': ' + text.slice(0, 300));
      err.status = r.status;
      throw err;
    }
    return r.status === 204 ? null : r.json();
  }

  // Последний коммит ветки и файл в нём (по номеру коммита: CDN не отдаст старую копию).
  async function remoteFile() {
    const head = await gh(`/repos/${REPO}/commits/${BRANCH}`);
    const r = await realFetch(`https://raw.githubusercontent.com/${REPO}/${head.sha}/${FILE}`, { cache: 'no-store' });
    if (!r.ok) throw new Error('файл баланса не скачался: ' + r.status);
    return { text: await r.text(), commit: head.sha, tree: head.commit.tree.sha };
  }

  // ---- слияние ----------------------------------------------------------------

  const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
  const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const NONE = undefined;

  // Трёхстороннее слияние документов JSON: base - файл, от которого начат черновик, mine -
  // черновик, theirs - файл в репозитории сейчас. Объекты сливаются по ключам, остальное
  // (строки, числа, массивы) - целиком. Где обе стороны поменяли одно место по-разному,
  // остаётся черновик, а путь попадает в conflicts.
  function merge3(base, mine, theirs, path, conflicts) {
    if (same(mine, theirs)) return mine;
    if (same(base, mine)) return theirs;
    if (same(base, theirs)) return mine;
    if (isObj(mine) && isObj(theirs)) {
      const b = isObj(base) ? base : {};
      const out = {};
      const keys = [...Object.keys(theirs), ...Object.keys(mine).filter((k) => !(k in theirs))];
      for (const k of keys) {
        const v = merge3(k in b ? b[k] : NONE, k in mine ? mine[k] : NONE, k in theirs ? theirs[k] : NONE, path + '/' + k, conflicts);
        if (v !== NONE) out[k] = v;
      }
      return out;
    }
    conflicts.push(path || '/');
    return mine;
  }

  const pretty = (doc) => JSON.stringify(doc, null, 1) + '\n';

  // Черновик на свежий файл. Возвращает текст для редактора.
  async function rebase(remote) {
    const draft = await big.get(KEY.draft);
    const base = await big.get(KEY.base);
    if (!draft || !base) {
      await big.set(KEY.base, remote.text);
      await big.del(KEY.draft);
      dirty = false;
      return { text: remote.text, conflicts: [] };
    }
    dirty = true;
    if (base === remote.text) return { text: draft, conflicts: [] };
    const conflicts = [];
    const merged = merge3(JSON.parse(base), JSON.parse(draft), JSON.parse(remote.text), '', conflicts);
    const text = pretty(merged);
    await big.set(KEY.base, remote.text);
    if (same(JSON.parse(text), JSON.parse(remote.text))) { await big.del(KEY.draft); dirty = false; }
    else await big.set(KEY.draft, text);
    return { text, conflicts };
  }

  // ---- ответы вместо сервера -----------------------------------------------------

  let current = null;   // текст, который сейчас у редактора
  let note = null;      // сообщение при открытии (слияние, ошибка)

  async function getBalance() {
    try {
      const remote = await remoteFile();
      const r = await rebase(remote);
      current = r.text;
      if (r.conflicts.length)
        note = 'Пока вы правили, файл в репозитории поменялся там же, где и у вас: ' + r.conflicts.slice(0, 8).join(', ')
          + (r.conflicts.length > 8 ? ' и ещё ' + (r.conflicts.length - 8) : '') + '. Оставлены ваши значения.';
      else if (dirty) note = 'Неотправленные правки на месте, свежий файл из репозитория учтён.';
    } catch (err) {
      // Нет сети: работаем с тем, что есть в браузере.
      current = (await big.get(KEY.draft)) || (await big.get(KEY.base));
      note = 'Не удалось получить файл из репозитория (' + err.message + '). ' + (current ? 'Открыт сохранённый в браузере.' : '');
      if (!current) return reply('null');
    }
    return reply(current);
  }

  async function postBalance(body) {
    current = body;
    const base = await big.get(KEY.base);
    if (base && same(JSON.parse(body), JSON.parse(base))) { await big.del(KEY.draft); dirty = false; }
    else { await big.set(KEY.draft, body); dirty = true; }
    showState();
    return reply({ ok: true });
  }

  window.fetch = (input, init) => {
    const url = typeof input === 'string' ? input : input.url;
    const path = url.replace(location.origin, '');
    const method = ((init && init.method) || 'GET').toUpperCase();
    if (path.startsWith('/api/balance')) return method === 'POST' ? postBalance(init.body) : getBalance();
    if (path.startsWith('/api/presets')) {
      if (method === 'POST') { store.set(KEY.presets, init.body); return Promise.resolve(reply({ ok: true })); }
      return Promise.resolve(reply(store.get(KEY.presets) || '{"presets":[]}'));
    }
    if (path === '/api/legacy-loot') return Promise.resolve(reply('null'));
    if (path.startsWith('/api/legacy-loot/retire')) return Promise.resolve(reply({ ok: true }));
    if (path.startsWith('/api/reveal')) { download(); return Promise.resolve(reply({ ok: true })); }
    return realFetch(input, init);
  };

  // ---- кнопки -----------------------------------------------------------------

  function download() {
    const text = current;
    if (!text) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = FILE;
    document.body.append(a);
    a.click();
    a.remove();
  }

  function siteToast(text) {
    const t = document.getElementById('toast');
    if (!t) { alert(text); return; }
    t.textContent = text;
    t.hidden = false;
    clearTimeout(siteToast.timer);
    siteToast.timer = setTimeout(() => { t.hidden = true; }, 9000);
  }

  function showState() {
    const b = document.getElementById('siteSend');
    if (!b) return;
    b.textContent = dirty ? 'Отправить' : 'Отправлено';
    b.disabled = !dirty;
  }

  async function send() {
    const b = document.getElementById('siteSend');
    if (typeof window.balanceFlush === 'function') await window.balanceFlush();
    let token = store.get(KEY.token);
    if (!token) {
      token = prompt('Ключ GitHub (fine-grained token) с правом Contents: Read and write на репозиторий ' + REPO
        + '. Он сохранится только в этом браузере.');
      if (!token) return;
      store.set(KEY.token, token.trim());
    }
    b.disabled = true;
    b.textContent = 'Отправка…';
    try {
      // Файл в репозитории мог поменяться, пока сайт открыт: сначала слить.
      for (let attempt = 0; attempt < 3; attempt++) {
        const remote = await remoteFile();
        const r = await rebase(remote);
        current = r.text;
        if (r.conflicts.length) siteToast('Совпали правки в репозитории и ваши: ' + r.conflicts.slice(0, 8).join(', ') + '. Отправляются ваши.');
        const text = await big.get(KEY.draft);
        if (!text) { siteToast('Отправлять нечего: всё уже в репозитории.'); break; }
        const who = store.get(KEY.who) || '';
        const blob = await gh(`/repos/${REPO}/git/blobs`, { method: 'POST', body: { content: text, encoding: 'utf-8' } });
        const tree = await gh(`/repos/${REPO}/git/trees`, {
          method: 'POST', body: { base_tree: remote.tree, tree: [{ path: FILE, mode: '100644', type: 'blob', sha: blob.sha }] },
        });
        const commit = await gh(`/repos/${REPO}/git/commits`, {
          method: 'POST', body: { message: 'Баланс: правки из редактора' + (who ? ' (' + who + ')' : ''), tree: tree.sha, parents: [remote.commit] },
        });
        try {
          await gh(`/repos/${REPO}/git/refs/heads/${BRANCH}`, { method: 'PATCH', body: { sha: commit.sha, force: false } });
        } catch (err) {
          if (err.status === 422) continue;   // кто-то успел раньше: слить ещё раз
          throw err;
        }
        await big.set(KEY.base, text);
        await big.del(KEY.draft);
        dirty = false;
        siteToast('Отправлено в репозиторий.');
        break;
      }
    } catch (err) {
      if (err.status === 401 || err.status === 403 || err.status === 404) {
        store.del(KEY.token);
        siteToast('GitHub не принял ключ (' + err.status + '). Нужен ключ с правом записи в ' + REPO + ', попробуйте ещё раз.');
      } else siteToast('Не отправилось: ' + err.message);
    }
    showState();
  }

  document.addEventListener('DOMContentLoaded', () => {
    const reveal = document.getElementById('revealBtn');
    if (reveal) {
      reveal.textContent = 'Скачать';
      reveal.title = 'Скачать balance_overrides.gml';
    }
    const b = document.createElement('button');
    b.id = 'siteSend';
    b.className = 'btn';
    b.title = 'Записать правки в репозиторий ' + REPO;
    b.addEventListener('click', send);
    if (reveal) reveal.after(b); else document.querySelector('.topbar')?.append(b);
    showState();
    const wait = setInterval(() => {
      if (current === null) return;
      clearInterval(wait);
      if (note) siteToast(note);
      showState();
    }, 300);
  });
})();
