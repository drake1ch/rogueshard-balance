'use strict';

/* Dungeon rooms: where enemies spawn.
 *
 * A dungeon floor is stitched together from preset rooms; the mod ships three sets of them
 * (crypts, bastions, catacombs) as scr_preset_* scripts, the caves are the game's own
 * scr_preset_caves (the mod edits it only when there are edits). A room holds nothing but instances
 * — walls, floor, props, and the spawn markers this view edits. Every marker becomes enemies
 * when the floor is generated: o_mob_point a whole group from the Spawn groups table (by the
 * dungeon's tier and faction), the boss-room points one enemy of their role, and so on.
 *
 * Edits are kept per room as differences from the mod's preset, instance by name:
 *   moved   { name: [x, y] }   removed [ name ]   added [ { name, obj, x, y, layer } ]
 * in the same balance_overrides.gml as the tables (doc.rooms[preset][room]).
 *
 * Since 23.11.2026 also the world map's encounters (scr_preset_encounter) and the game's own
 * rooms that hold enemies ("game_rooms": crypt and fortress entrances, Bandit Farm, the Order
 * prison...; their instances are named id_<instance number>). An enemy placed in a room by
 * hand (an encounter's bear) is a point too. The Dungeons mode never visits these, so their
 * edits are `shared`: always written to the normal section, and the mod applies them to both.
 */

const ROOM_PRESETS = [
  { id: 'scr_preset_crypt_1', title: 'Crypts' },
  { id: 'scr_preset_bastion_1', title: 'Bastions' },
  { id: 'scr_preset_catacombs', title: 'Catacombs' },
  { id: 'scr_preset_caves', title: 'Caves' },
  { id: 'scr_preset_encounter', title: 'Encounters', shared: true },
  { id: 'game_rooms', title: 'World', shared: true },
];
const DUNGEON_PRESETS = new Set(['scr_preset_crypt_1', 'scr_preset_bastion_1', 'scr_preset_catacombs', 'scr_preset_caves']);
const isShared = (preset) => !!(ROOM_PRESETS.find((p) => p.id === preset) || {}).shared;

const TILE = 26;
// The cell a marker lands on: the game places by x div 26, and many cave bats sit off the grid.
const cell = (v) => Math.floor(v / TILE);

const SPAWN_TYPES = {
  o_mob_point: { label: 'Enemy group', short: 'G', color: '#e0533d',
    hint: 'A whole group from Spawn groups, picked by the dungeon\'s tier and faction; they stand on the free tiles around the point.' },
  o_mob_point_single: { label: 'Single enemy', short: '1', color: '#e0973d',
    hint: 'One enemy of any role, picked the same way.' },
  o_bossroom_point_tank: { label: 'Boss room · tank', short: 'T', color: '#5b8fd6',
    hint: 'One enemy of the Tank role — the guards of a boss room.' },
  o_bossroom_point_dd: { label: 'Boss room · damage', short: 'D', color: '#c04a8b',
    hint: 'One enemy of a damage role.' },
  o_bossroom_point_support: { label: 'Boss room · support', short: 'S', color: '#6fb04a',
    hint: 'One enemy of the Support role.' },
  o_bossroom_point_ritual: { label: 'Boss room · ritual', short: 'R', color: '#9b6be0',
    hint: 'The ritual point of a boss room.' },
  o_dog_point: { label: 'Dogs', short: 'd', color: '#c9a227', hint: 'Dogs of the dungeon\'s faction.' },
  o_mob_point_corpse: { label: 'Quest corpse', short: '✝', color: '#9a9a9a',
    hint: 'A skeleton corpse for the corpse-hunting contracts.' },
  // Markers of one kind of place. Their tools show only in a set whose rooms already hold
  // them (the base eight above in every dungeon set).
  o_bats_point: { label: 'Bat', short: 'b', color: '#7a6ad0', local: true,
    hint: 'One sleeping bat, with a 35% chance.' },
  o_crawler_point: { label: 'Crawler', short: 'C', color: '#3fa7a0', local: true,
    hint: 'One crawler.' },
  o_rockeater_point: { label: 'Rockeater', short: 'E', color: '#a8774a', local: true,
    hint: 'One rockeater: worker, soldier or hunter at random.' },
  o_bandit_random_spawner: { label: 'Bandit', short: 'B', color: '#d0684a', local: true,
    hint: 'One bandit of the area\'s tier, with an 80% chance.' },
  o_bandit_random_spawner_camp: { label: 'Camp bandit', short: 'B', color: '#b8563a', local: true,
    hint: 'One bandit of the area\'s tier, with a 95% chance (bandit camps).' },
  o_bandit_dog_random_spawner: { label: 'Bandit dog', short: 'd', color: '#b89a3a', local: true,
    hint: 'One bandit dog, with an 80% chance.' },
  o_ghoul_spawner: { label: 'Night ghoul', short: 'g', color: '#7f9a5a', local: true,
    hint: 'A small ghoul by a crypt entrance: only at night (21:00-5:00), at most once a day, 10% for each point.' },
  o_mob_dungeon_entrance_spawner: { label: 'Entrance bandit', short: 'B', color: '#c2783e', local: true,
    hint: 'One bandit of the fortress\'s tier at the entrance.' },
  o_bandit_spawner_BanditFarm: { label: 'Farm bandit', short: 'B', color: '#c0643a', local: true,
    hint: 'One bandit of the area\'s tier, with a 95% chance (Bandit Farm quest).' },
  o_deathstinger_point: { label: 'Hornets', short: 'h', color: '#c9b13a', local: true,
    hint: 'A swarm of hornets.' },
};

// An enemy placed in a room as it is (room_objects.json marks it `mob`).
const MOB_TYPE = { short: 'M', color: '#d84a4a', mob: true };
function mobLabel(obj) {
  const e = (typeof S !== 'undefined' && S.enemies || []).find((x) => x.id === obj);
  return e ? cardName(e) : obj.replace(/^o_/, '');
}
function spawnType(obj) {
  if (SPAWN_TYPES[obj]) return SPAWN_TYPES[obj];
  const o = R.objects && R.objects[obj];
  if (!o || !o.mob) return null;
  let t = R.mobTypes.get(obj);
  if (!t) R.mobTypes.set(obj, t = { ...MOB_TYPE, label: mobLabel(obj), hint: 'This enemy, standing here.' });
  return t;
}

// Tools for a preset: the base markers in dungeons, and the local ones its rooms hold.
function spawnTools(preset) {
  const present = new Set();
  for (const r of (R.presets[preset] || { rooms: [] }).rooms)
    for (const l of r.layers) for (const i of l.inst) if (SPAWN_TYPES[i[1]]) present.add(i[1]);
  return Object.entries(SPAWN_TYPES).filter(([obj, t]) => present.has(obj) || !t.local && DUNGEON_PRESETS.has(preset));
}

const R = {
  objects: null, sprites: null, mobs: [], mobTypes: new Map(),
  presets: {},
  mob: null,           // the enemy the "Add · Enemy" tool places
  img: new Map(),
  list: { preset: 'scr_preset_crypt_1', search: '', filter: 'all' },
  opts: { grid: true, service: false, dim: false, removed: true },
  undo: new Map(),     // room -> stack of edit snapshots
  redrawers: new Set(),
};

/* ------------------------------------------------------------------ data */

async function roomsLoad(preset) {
  const get = async (path) => (await fetch(path, { cache: 'no-store' })).json();
  if (!R.objects) {
    const o = await get('data/room_objects.json');
    R.objects = o.objects;
    R.sprites = o.sprites;
    R.mobs = o.mobs || [];
  }
  if (!R.presets[preset]) {
    const d = await get(`data/rooms_${preset}.json`);
    R.presets[preset] = { rooms: d.rooms, byName: new Map(d.rooms.map((r) => [r.name, r])) };
  }
  return R.presets[preset];
}

function image(file) {
  let img = R.img.get(file);
  if (!img) {
    img = new Image();
    img.onload = () => scheduleRedraw();
    img.src = file;
    R.img.set(file, img);
  }
  return img;
}

let redrawQueued = false;
function scheduleRedraw() {
  if (redrawQueued) return;
  redrawQueued = true;
  requestAnimationFrame(() => {
    redrawQueued = false;
    for (const fn of R.redrawers) fn();
  });
}

// Whose rooms: the normal game's (`rooms`) or, on Dungeons, the mode's
// (`dungeon_crawl.rooms`). A room the mode has not edited reads as the normal game's; the
// first edit in the mode copies the normal game's edits of that room, and from then on
// the mode's entry is the whole difference from the game for that room. Encounters and world
// rooms are shared: always the normal section.
const roomsDoc = (preset) => (B.mode === 'dc' && !isShared(preset) ? B.doc.dungeon_crawl.rooms : B.doc.rooms);

function roomEdits(preset, room, create) {
  const rooms = roomsDoc(preset);
  let e = rooms[preset] && rooms[preset][room];
  if (!e && B.mode === 'dc' && !isShared(preset)) {
    const normal = B.doc.rooms[preset] && B.doc.rooms[preset][room];
    if (!create) return normal || null;
    if (normal) e = clone(normal);
  }
  if (!e) { if (!create) return null; e = {}; }
  if (create) { rooms[preset] ||= {}; rooms[preset][room] = e; }
  if (create) { e.moved ||= {}; e.removed ||= []; e.added ||= []; }
  return e;
}

const editsKey = (e) => JSON.stringify({
  moved: Object.entries((e && e.moved) || {}).sort(),
  removed: ((e && e.removed) || []).slice().sort(),
  added: ((e && e.added) || []).map((a) => [a.name, a.obj, a.x, a.y]).sort(),
});

const roomChanged = (preset, room) => editsKey(roomEdits(preset, room)) !== editsKey(null);

// Spawn markers as they are now: the preset's own, moved or removed, plus the added ones.
function spawnPoints(preset, room) {
  const e = roomEdits(preset, room.name) || {};
  const removed = new Set(e.removed || []);
  const out = [];
  const gone = [];
  for (const layer of room.layers) {
    for (const inst of layer.inst) {
      const [name, obj, x, y] = inst;
      if (!spawnType(obj)) continue;
      const point = { name, obj, x, y, baseX: x, baseY: y, layer: layer.name, added: false, moved: false };
      if (removed.has(name)) { gone.push(point); continue; }
      const mv = e.moved && e.moved[name];
      if (mv) { point.x = mv[0]; point.y = mv[1]; point.moved = true; }
      out.push(point);
    }
  }
  for (const a of e.added || []) out.push({ ...a, added: true, moved: false });
  return { points: out, removed: gone };
}

// The layer a new point goes to: one already holding this object, else one holding points,
// else MobPoints or Instances. Never an asset layer of a world room (its "$sprite" decor).
function pointLayer(room, obj) {
  const layers = room.layers.filter((l) => !l.inst.some((i) => i[1][0] === '$'));
  for (const prefer of [obj, null]) {
    for (const layer of layers)
      if (layer.inst.some((i) => (prefer ? i[1] === prefer : !!spawnType(i[1])))) return layer.name;
  }
  for (const name of ['MobPoints', 'Instances']) if (layers.some((l) => l.name === name)) return name;
  return layers.length ? layers[0].name : 'Instances';
}

function newInstanceName(preset) {
  const taken = new Set();
  for (const r of R.presets[preset].rooms) for (const l of r.layers) for (const i of l.inst) taken.add(i[0]);
  for (const doc of [B.doc.rooms, B.doc.dungeon_crawl.rooms]) for (const rooms of Object.values(doc)) for (const e of Object.values(rooms)) for (const a of e.added || []) taken.add(a.name);
  let name;
  do name = 'inst_RS_' + Math.floor(Math.random() * 0xffffffff).toString(16).toUpperCase().padStart(8, '0');
  while (taken.has(name));
  return name;
}

function pushUndo(preset, room) {
  const key = preset + '/' + room;
  if (!R.undo.has(key)) R.undo.set(key, []);
  const stack = R.undo.get(key);
  stack.push(clone(roomEdits(preset, room) || {}));
  if (stack.length > 200) stack.shift();
}

function popUndo(preset, room) {
  const stack = R.undo.get(preset + '/' + room);
  if (!stack || !stack.length) return false;
  const prev = stack.pop();
  roomsDoc(preset)[preset] ||= {};
  roomsDoc(preset)[preset][room] = prev;
  balanceSave();
  return true;
}

/* ------------------------------------------------------------------ drawing */

function drawScene(ctx, room, opts, scale) {
  const layers = room.layers.slice().sort((a, b) => b.depth - a.depth);
  ctx.imageSmoothingEnabled = false;
  for (const layer of layers) {
    if (!layer.visible && !opts.service) continue;
    for (const inst of layer.inst) {
      const [, obj, x, y, frame, sx, sy, rot] = inst;
      if (spawnType(obj)) continue;
      const o = R.objects[obj];
      if (!o) continue;
      if (!o.vis && !opts.service) continue;
      const s = o.spr ? R.sprites[o.spr] : null;
      if (!s) continue;
      const f = s.n ? ((frame % s.n) + s.n) % s.n : 0;
      const file = s.f[f] || s.f[0] || Object.values(s.f)[0];
      if (!file) continue;
      const img = image(file);
      if (!img.complete || !img.naturalWidth) continue;
      ctx.save();
      ctx.translate(x, y);
      if (rot) ctx.rotate(-rot * Math.PI / 180);
      ctx.scale(sx || 1, sy || 1);
      ctx.globalAlpha = o.vis && layer.visible ? (opts.dim ? 0.45 : 1) : 0.35;
      ctx.drawImage(img, -s.ox, -s.oy);
      ctx.restore();
    }
  }
  ctx.globalAlpha = 1;
}

function drawPoints(ctx, points, removed, opts, selected, scale) {
  const lw = 1.5 / scale;
  if (opts.removed) {
    for (const p of removed) {
      ctx.strokeStyle = 'rgba(224,83,61,.55)';
      ctx.lineWidth = lw;
      ctx.beginPath();
      ctx.moveTo(p.x + 5, p.y + 5); ctx.lineTo(p.x + TILE - 5, p.y + TILE - 5);
      ctx.moveTo(p.x + TILE - 5, p.y + 5); ctx.lineTo(p.x + 5, p.y + TILE - 5);
      ctx.stroke();
    }
  }
  for (const p of points) {
    const t = spawnType(p.obj);
    if (p.moved) {
      ctx.setLineDash([3 / scale, 3 / scale]);
      ctx.strokeStyle = t.color;
      ctx.lineWidth = lw;
      ctx.strokeRect(p.baseX + 2, p.baseY + 2, TILE - 4, TILE - 4);
      ctx.beginPath();
      ctx.moveTo(p.baseX + TILE / 2, p.baseY + TILE / 2);
      ctx.lineTo(p.x + TILE / 2, p.y + TILE / 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    const o = R.objects[p.obj];
    const s = o && o.spr ? R.sprites[o.spr] : null;
    const file = s ? (s.f[0] || Object.values(s.f)[0]) : null;
    const img = file ? image(file) : null;
    ctx.fillStyle = t.color + '55';
    ctx.fillRect(p.x, p.y, TILE, TILE);
    if (img && img.complete && img.naturalWidth) ctx.drawImage(img, p.x - (s.ox || 0), p.y - (s.oy || 0));
    ctx.strokeStyle = p === selected ? '#ffffff' : t.color;
    ctx.lineWidth = (p === selected ? 3 : 2) / scale;
    ctx.strokeRect(p.x, p.y, TILE, TILE);
    if (scale >= 0.6) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 13px Segoe UI, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(t.short, p.x + TILE / 2, p.y + TILE / 2 + 0.5);
    }
    if (p.added) {
      ctx.fillStyle = '#ffe680';
      ctx.beginPath();
      ctx.arc(p.x + TILE - 3, p.y + 3, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

function drawGridLines(ctx, room, scale) {
  ctx.strokeStyle = 'rgba(255,255,255,.07)';
  ctx.lineWidth = 1 / scale;
  ctx.beginPath();
  for (let x = 0; x <= room.w; x += TILE) { ctx.moveTo(x, 0); ctx.lineTo(x, room.h); }
  for (let y = 0; y <= room.h; y += TILE) { ctx.moveTo(0, y); ctx.lineTo(room.w, y); }
  ctx.stroke();
}

/* ------------------------------------------------------------------ list */

function renderRoomList() {
  const view = $('#view');
  R.redrawers.clear();
  view.replaceChildren(el('div', { class: 'empty-state', text: 'Loading rooms…' }));
  const L = R.list;
  roomsLoad(L.preset).then((data) => {
    view.replaceChildren();
    const tabs = el('div', { class: 'bal-groups' }, ...ROOM_PRESETS.map((p) =>
      el('button', { class: 'bal-group' + (p.id === L.preset ? ' on' : ''), onclick: () => { L.preset = p.id; renderRoomList(); } }, p.title)));
    const search = el('input', { type: 'search', placeholder: 'Find a room…', value: L.search, autocomplete: 'off', spellcheck: 'false' });
    const filter = el('select', {},
      el('option', { value: 'all', text: 'All rooms' }),
      el('option', { value: 'spawn', text: 'With spawn points' }),
      el('option', { value: 'changed', text: 'Changed' }));
    filter.value = L.filter;
    const count = el('span', { class: 'bal-count' });
    view.append(el('div', { class: 'bal-head' },
      el('h1', { text: 'Rooms' }),
      el('div', { class: 'bal-tools' }, search, filter, count,
        el('span', { class: 'bal-legend' }, 'Every marker turns into enemies when a dungeon floor is generated. Open a room to move, add or remove them.'))),
      tabs);
    const grid = el('div', { class: 'room-grid' });
    view.append(grid);

    const observer = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { en.target._draw(); observer.unobserve(en.target); }
    }, { rootMargin: '300px' });

    const draw = () => {
      grid.replaceChildren();
      R.redrawers.clear();
      const needle = L.search.trim().toLowerCase();
      let shown = 0;
      for (const room of data.rooms) {
        if (needle && !room.name.toLowerCase().includes(needle)) continue;
        const sp = spawnPoints(L.preset, room);
        if (L.filter === 'spawn' && !sp.points.length && !sp.removed.length) continue;
        if (L.filter === 'changed' && !roomChanged(L.preset, room.name)) continue;
        shown++;
        const canvas = el('canvas', { class: 'room-thumb', width: 340, height: 240 });
        canvas._draw = () => {
          const fn = () => drawThumb(canvas, room, L.preset);
          R.redrawers.add(fn);
          fn();
        };
        const counts = {};
        for (const p of sp.points) { const k = SPAWN_TYPES[p.obj] ? p.obj : 'mob'; counts[k] = (counts[k] || 0) + 1; }
        const card = el('a', {
          class: 'room-card' + (roomChanged(L.preset, room.name) ? ' changed' : ''),
          href: '#/rooms/' + encodeURIComponent(L.preset) + '/' + encodeURIComponent(room.name),
        },
        canvas,
        el('div', { class: 'room-card-name', text: room.name.replace(/^r_pr[a-z]*_/, '') , title: room.name }),
        el('div', { class: 'room-card-meta' },
          `${Math.round(room.w / TILE)}×${Math.round(room.h / TILE)}`,
          ...Object.entries(counts).map(([obj, n]) => {
            const t = obj === 'mob' ? { ...MOB_TYPE, label: 'Enemies placed in the room' } : SPAWN_TYPES[obj];
            return el('span', { class: 'room-badge', style: `background:${t.color}`, title: t.label }, `${t.short} ${n}`);
          })));
        grid.append(card);
        observer.observe(canvas);
      }
      count.textContent = `${shown} rooms`;
    };
    search.addEventListener('input', () => { L.search = search.value; draw(); });
    filter.addEventListener('change', () => { L.filter = filter.value; draw(); });
    draw();
  }).catch((err) => view.replaceChildren(el('div', { class: 'empty-state', text: 'Could not load rooms: ' + err })));
}

function drawThumb(canvas, room, preset) {
  const ctx = canvas.getContext('2d');
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = '#0e0c0a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  if (!room.w || !room.h) return;
  const scale = Math.min((canvas.width - 8) / room.w, (canvas.height - 8) / room.h);
  ctx.setTransform(scale, 0, 0, scale, (canvas.width - room.w * scale) / 2, (canvas.height - room.h * scale) / 2);
  drawScene(ctx, room, { service: false, dim: false }, scale);
  const sp = spawnPoints(preset, room);
  for (const p of sp.points) {
    ctx.fillStyle = spawnType(p.obj).color;
    ctx.fillRect(p.x + 2, p.y + 2, TILE - 4, TILE - 4);
  }
}

/* ------------------------------------------------------------------ room editor */

function renderRoom(preset, roomName) {
  const view = $('#view');
  R.redrawers.clear();
  view.replaceChildren(el('div', { class: 'empty-state', text: 'Loading the room…' }));
  roomsLoad(preset).then((data) => {
    const room = data.byName.get(roomName);
    if (!room) { view.replaceChildren(el('div', { class: 'empty-state', text: 'No such room: ' + roomName })); return; }
    buildRoomEditor(view, preset, room);
  }).catch((err) => view.replaceChildren(el('div', { class: 'empty-state', text: 'Could not load the room: ' + err })));
}

function buildRoomEditor(view, preset, room) {
  const st = { tool: 'select', selected: null, zoom: 1, panX: 0, panY: 0, drag: null };
  const presetTitle = (ROOM_PRESETS.find((p) => p.id === preset) || {}).title || preset;
  const toolType = (tool) => (tool === 'mob' ? MOB_TYPE : spawnType(tool));
  R.mob = null;   // each room starts the enemy list on its own enemies

  const canvas = el('canvas', { class: 'room-canvas', tabindex: '0' });
  const stage = el('div', { class: 'room-stage' }, canvas);
  const side = el('aside', { class: 'room-side' });
  const status = el('span', { class: 'hint' });
  const head = el('div', { class: 'room-head' },
    el('a', { class: 'btn ghost', href: '#/rooms' }, '← Rooms'),
    el('div', { class: 'room-title' }, el('h1', { text: room.name }),
      el('span', { class: 'hint', text: `${presetTitle} · ${Math.round(room.w / TILE)}×${Math.round(room.h / TILE)} tiles`
        + (isShared(preset) ? ' · same in Normal and Dungeons' : '') })),
    status,
    el('div', { class: 'room-head-tools' },
      el('button', { class: 'btn small', title: 'Ctrl+Z', onclick: () => { if (popUndo(preset, room.name)) { st.selected = null; refresh(); } } }, 'Undo'),
      el('button', { class: 'btn small ghost', onclick: () => {
        pushUndo(preset, room.name);
        if (roomsDoc(preset)[preset]) delete roomsDoc(preset)[preset][room.name];
        balanceSave(); st.selected = null; refresh();
      } }, 'Reset room'),
      el('button', { class: 'btn small ghost', onclick: () => fit() }, 'Fit')));
  view.replaceChildren(head, el('div', { class: 'room-layout' }, stage, side));

  const toCanvas = (ev) => {
    const r = canvas.getBoundingClientRect();
    return { x: (ev.clientX - r.left - st.panX) / st.zoom, y: (ev.clientY - r.top - st.panY) / st.zoom };
  };
  const snap = (v) => Math.floor(v / TILE) * TILE;
  const clampX = (x) => Math.max(0, Math.min(room.w - TILE, x));
  const clampY = (y) => Math.max(0, Math.min(room.h - TILE, y));

  function hit(pos) {
    const pts = spawnPoints(preset, room).points;
    for (let i = pts.length - 1; i >= 0; i--) {
      const p = pts[i];
      if (pos.x >= p.x && pos.x < p.x + TILE && pos.y >= p.y && pos.y < p.y + TILE) return p;
    }
    return null;
  }

  function samePoint(a, b) { return a && b && a.name === b.name; }

  function draw() {
    const dpr = window.devicePixelRatio || 1;
    const w = stage.clientWidth, h = stage.clientHeight;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
      canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = '#0b0a08';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.setTransform(st.zoom * dpr, 0, 0, st.zoom * dpr, st.panX * dpr, st.panY * dpr);
    ctx.fillStyle = '#16130f';
    ctx.fillRect(0, 0, room.w, room.h);
    drawScene(ctx, room, R.opts, st.zoom);
    if (R.opts.grid) drawGridLines(ctx, room, st.zoom);
    ctx.strokeStyle = 'rgba(201,162,39,.5)';
    ctx.lineWidth = 1 / st.zoom;
    ctx.strokeRect(0, 0, room.w, room.h);
    const sp = spawnPoints(preset, room);
    const sel = sp.points.find((p) => samePoint(p, st.selected)) || null;
    drawPoints(ctx, sp.points, sp.removed, R.opts, sel, st.zoom);
    if (st.preview && st.tool !== 'select') {
      ctx.globalAlpha = 0.55;
      ctx.fillStyle = toolType(st.tool).color;
      ctx.fillRect(st.preview.x, st.preview.y, TILE, TILE);
      ctx.globalAlpha = 1;
    }
  }
  R.redrawers.add(draw);

  function fit() {
    const w = stage.clientWidth, h = stage.clientHeight;
    st.zoom = Math.max(0.2, Math.min(4, Math.min((w - 40) / room.w, (h - 40) / room.h)));
    st.panX = (w - room.w * st.zoom) / 2;
    st.panY = (h - room.h * st.zoom) / 2;
    draw();
  }

  function setStatus() {
    status.textContent = roomChanged(preset, room.name) ? 'changed — saved automatically' : 'unchanged';
    status.className = 'hint' + (roomChanged(preset, room.name) ? ' room-edited' : '');
  }

  function refresh() { drawSide(); draw(); setStatus(); }

  // ---- edits
  function movePoint(p, x, y) {
    const e = roomEdits(preset, room.name, true);
    if (p.added) {
      const a = e.added.find((a2) => a2.name === p.name);
      a.x = x; a.y = y;
    } else if (x === p.baseX && y === p.baseY) delete e.moved[p.name];
    else e.moved[p.name] = [x, y];
    balanceSave();
  }
  function deletePoint(p) {
    pushUndo(preset, room.name);
    const e = roomEdits(preset, room.name, true);
    if (p.added) e.added = e.added.filter((a) => a.name !== p.name);
    else { delete e.moved[p.name]; if (!e.removed.includes(p.name)) e.removed.push(p.name); }
    if (samePoint(st.selected, p)) st.selected = null;
    balanceSave();
    refresh();
  }
  function restorePoint(name) {
    pushUndo(preset, room.name);
    const e = roomEdits(preset, room.name, true);
    e.removed = e.removed.filter((n) => n !== name);
    balanceSave();
    refresh();
  }
  function addPoint(obj, x, y) {
    pushUndo(preset, room.name);
    const e = roomEdits(preset, room.name, true);
    const p = { name: newInstanceName(preset), obj, x, y, layer: pointLayer(room, obj) };
    e.added.push(p);
    st.selected = { ...p, added: true };
    balanceSave();
    refresh();
  }

  // ---- mouse
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());
  canvas.addEventListener('mousedown', (ev) => {
    canvas.focus();
    const pos = toCanvas(ev);
    if (ev.button === 1 || ev.button === 2) {
      st.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, px: st.panX, py: st.panY };
      return;
    }
    if (st.tool !== 'select') {
      const x = clampX(snap(pos.x)), y = clampY(snap(pos.y));
      const obj = st.tool === 'mob' ? R.mob : st.tool;
      if (obj && pos.x >= 0 && pos.y >= 0 && pos.x < room.w && pos.y < room.h) addPoint(obj, x, y);
      return;
    }
    const p = hit(pos);
    if (p) {
      st.selected = p;
      pushUndo(preset, room.name);
      st.drag = { kind: 'move', point: p, ox: pos.x - p.x, oy: pos.y - p.y, moved: false };
      refresh();
    } else {
      st.selected = null;
      st.drag = { kind: 'pan', sx: ev.clientX, sy: ev.clientY, px: st.panX, py: st.panY };
      refresh();
    }
  });
  window.addEventListener('mousemove', onMove);
  window.addEventListener('mouseup', onUp);
  function onMove(ev) {
    if (!document.body.contains(canvas)) { window.removeEventListener('mousemove', onMove); return; }
    const d = st.drag;
    if (!d) {
      if (st.tool !== 'select' && ev.target === canvas) {
        const pos = toCanvas(ev);
        const x = clampX(snap(pos.x)), y = clampY(snap(pos.y));
        if (!st.preview || st.preview.x !== x || st.preview.y !== y) { st.preview = { x, y }; draw(); }
      }
      return;
    }
    if (d.kind === 'pan') {
      st.panX = d.px + (ev.clientX - d.sx);
      st.panY = d.py + (ev.clientY - d.sy);
      draw();
    } else if (d.kind === 'move') {
      const pos = toCanvas(ev);
      const x = clampX(snap(pos.x - d.ox + TILE / 2)), y = clampY(snap(pos.y - d.oy + TILE / 2));
      if (x !== d.point.x || y !== d.point.y) {
        movePoint(d.point, x, y);
        d.point = spawnPoints(preset, room).points.find((p) => p.name === d.point.name) || d.point;
        st.selected = d.point;
        d.moved = true;
        draw();
      }
    }
  }
  function onUp() {
    if (!document.body.contains(canvas)) { window.removeEventListener('mouseup', onUp); return; }
    const d = st.drag;
    st.drag = null;
    if (d && d.kind === 'move') {
      if (!d.moved) R.undo.get(preset + '/' + room.name).pop();
      refresh();
    }
  }
  canvas.addEventListener('wheel', (ev) => {
    ev.preventDefault();
    const r = canvas.getBoundingClientRect();
    const mx = ev.clientX - r.left, my = ev.clientY - r.top;
    const k = ev.deltaY < 0 ? 1.15 : 1 / 1.15;
    const z = Math.max(0.15, Math.min(8, st.zoom * k));
    st.panX = mx - (mx - st.panX) * (z / st.zoom);
    st.panY = my - (my - st.panY) * (z / st.zoom);
    st.zoom = z;
    draw();
  }, { passive: false });
  canvas.addEventListener('mouseleave', () => { st.preview = null; draw(); });

  // ---- keyboard
  canvas.addEventListener('keydown', (ev) => {
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'z') {
      ev.preventDefault();
      if (popUndo(preset, room.name)) { st.selected = null; refresh(); }
      return;
    }
    if (ev.key === 'Escape') { setTool('select'); return; }
    const sel = st.selected && spawnPoints(preset, room).points.find((p) => samePoint(p, st.selected));
    if (!sel) return;
    if (ev.key === 'Delete' || ev.key === 'Backspace') { ev.preventDefault(); deletePoint(sel); return; }
    const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[ev.key];
    if (step) {
      ev.preventDefault();
      pushUndo(preset, room.name);
      movePoint(sel, clampX(sel.x + step[0] * TILE), clampY(sel.y + step[1] * TILE));
      st.selected = spawnPoints(preset, room).points.find((p) => p.name === sel.name);
      refresh();
    }
  });

  function setTool(tool) {
    st.tool = tool;
    st.preview = null;
    canvas.style.cursor = tool === 'select' ? 'default' : 'crosshair';
    drawSide();
    draw();
  }

  // The enemy "Add · Enemy" places: a list of every enemy of tier 1 and up, the room's own
  // enemies first. Picking one switches to the tool.
  function mobPicker() {
    const own = [...new Set(spawnPoints(preset, room).points.filter((p) => spawnType(p.obj).mob).map((p) => p.obj))];
    const all = [...new Set([...own, ...R.mobs])];
    if (!R.mob || !all.includes(R.mob)) R.mob = own[0] || all[0] || null;
    const sel = el('select', { class: 'room-mob-pick' },
      ...all.map((obj) => el('option', { value: obj, text: mobLabel(obj) + (own.includes(obj) ? ' · in this room' : '') })));
    sel.value = R.mob || '';
    sel.addEventListener('change', () => { R.mob = sel.value; setTool('mob'); });
    return sel;
  }

  // ---- side panel
  function drawSide() {
    const sp = spawnPoints(preset, room);
    const tools = el('div', { class: 'room-tools' },
      el('button', { class: 'room-tool' + (st.tool === 'select' ? ' on' : ''), onclick: () => setTool('select') },
        el('span', { class: 'room-swatch', style: 'background:#555' }, '↖'), 'Select & move'),
      ...spawnTools(preset).map(([obj, t]) =>
        el('button', { class: 'room-tool' + (st.tool === obj ? ' on' : ''), title: t.hint, onclick: () => setTool(obj) },
          el('span', { class: 'room-swatch', style: `background:${t.color}` }, t.short), 'Add · ' + t.label)),
      el('button', { class: 'room-tool' + (st.tool === 'mob' ? ' on' : ''), title: 'One enemy of your choice, standing here as in the room data.', onclick: () => setTool('mob') },
        el('span', { class: 'room-swatch', style: `background:${MOB_TYPE.color}` }, MOB_TYPE.short), 'Add · Enemy'),
      mobPicker());
    const toggles = el('div', { class: 'room-toggles' },
      ...[['grid', 'Tile grid'], ['service', 'Invisible service objects'], ['dim', 'Dim the scenery'], ['removed', 'Show removed markers']].map(([k, label]) => {
        const box = el('input', { type: 'checkbox' });
        box.checked = R.opts[k];
        box.addEventListener('change', () => { R.opts[k] = box.checked; draw(); });
        return el('label', { class: 'check' }, box, label);
      }));
    const list = el('div', { class: 'room-points' });
    if (!sp.points.length) list.append(el('div', { class: 'hint', text: 'No spawn markers in this room.' }));
    for (const p of sp.points) {
      const t = spawnType(p.obj);
      const row = el('div', { class: 'room-point' + (samePoint(p, st.selected) ? ' on' : '') },
        el('span', { class: 'room-swatch', style: `background:${t.color}` }, t.short),
        el('span', { class: 'room-point-name' }, t.label,
          el('span', { class: 'hint', text: ` ${cell(p.x)}, ${cell(p.y)}` + (p.added ? ' · new' : p.moved ? ' · moved' : '') })),
        el('button', { class: 'chip-x', title: 'Remove', onclick: (e) => { e.stopPropagation(); deletePoint(p); } }, '×'));
      row.addEventListener('click', () => {
        st.selected = p;
        const w = stage.clientWidth, h = stage.clientHeight;
        st.panX = w / 2 - (p.x + TILE / 2) * st.zoom;
        st.panY = h / 2 - (p.y + TILE / 2) * st.zoom;
        refresh();
        canvas.focus();
      });
      list.append(row);
    }
    const gone = sp.removed.length ? el('div', { class: 'room-removed' },
      el('h3', { text: 'Removed' }),
      ...sp.removed.map((p) => el('div', { class: 'room-point' },
        el('span', { class: 'room-swatch', style: `background:${spawnType(p.obj).color};opacity:.5` }, spawnType(p.obj).short),
        el('span', { class: 'room-point-name' }, spawnType(p.obj).label, el('span', { class: 'hint', text: ` ${cell(p.x)}, ${cell(p.y)}` })),
        el('button', { class: 'btn small ghost', onclick: () => restorePoint(p.name) }, 'Restore')))) : null;
    side.replaceChildren(...[
      el('h3', { text: 'Tool' }), tools,
      el('h3', { text: `Spawn markers (${sp.points.length})` }), list, gone,
      el('h3', { text: 'View' }), toggles,
      el('p', { class: 'hint room-help', text:
        'Drag a marker to move it, click with an "Add" tool to place one, Delete removes the selected marker, '
        + 'arrows move it a tile, Ctrl+Z undoes. Wheel zooms, dragging empty space (or with the right button) pans. '
        + 'Markers snap to the 26-pixel tile grid. Everything is saved as you go.' }),
    ].filter(Boolean));
  }

  new ResizeObserver(() => draw()).observe(stage);
  drawSide();
  setStatus();
  requestAnimationFrame(fit);
}
