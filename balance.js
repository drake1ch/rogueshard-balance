'use strict';

/* Balance: the six tables the mod edits (mobs, weapons, armour, items, chests, spawn
 * groups) and the dungeon rooms (rooms.js).
 *
 * The game's tables are the base (data/tables.json, read from vanilla.win). What the mod
 * changes is a list of differences, cell by cell — row by its key, column by its name —
 * kept in output/balance_overrides.gml. That file goes into the mod's Codes folder; the
 * mod lays it over whatever tables the game has at build time, so new items and columns
 * of a game update stay in. The extractor seeds that file from the mod's own copy, so the
 * editor opens on what the mod changes today; "reset to vanilla" drops a difference.
 */

const BAL_TABLES = [
  { route: 'mobs', name: 'table_mobs_stats', title: 'Mobs', noun: 'mob', cards: true },
  { route: 'weapons', name: 'table_weapons', title: 'Weapons', noun: 'weapon', cards: true },
  { route: 'armor', name: 'table_armor', title: 'Armor', noun: 'armor piece', cards: true },
  { route: 'items', name: 'table_items_stats', title: 'Items', noun: 'item' },
  { route: 'chests', name: 'table_drops', title: 'Chests', noun: 'chest' },
  { route: 'spawns', name: 'table_dungeons_spawn', title: 'Spawn groups', noun: 'spawn group' },
  // Рецепты (04.12.2026): одна вкладка, две таблицы игры - готовка и мастерство.
  { route: 'recipes', name: 'table_recipes_cook', title: 'Recipes', noun: 'recipe', tab: 'recipes', sub: 'Cooking' },
  { route: 'schematics', name: 'table_recipes_craft', title: 'Recipes', noun: 'recipe', tab: 'recipes', sub: 'Crafting' },
];
// The nav tab a route lights up (app.js, setActiveTab).
window.TAB_OF = { schematics: 'recipes' };

/* Recipes. The game reads both tables at start into maps by column name and builds every
 * text from them: the recipe item's hover lists Recipe1..6 by the items' own names
 * (scr_crafting_recipe_get_components_data), the crafting window checks the same cells
 * (scr_crafting_recipe_components_check). So an edited recipe needs no text of its own.
 * A component cell is "-" (no component) or alternatives joined by ", " - the game splits on
 * exactly ", ", so the editor writes them that way. An alternative is an item id, a category
 * of items (vegetable, meat...) or a mark a mod item carries (rs_bandage_worn). */
const RECIPE_TABLES = ['table_recipes_cook', 'table_recipes_craft'];
const isRecipeCol = (name, col) => RECIPE_TABLES.includes(name) && (/^Recipe\d+$/.test(col) || col === 'ADDITIVES');
function normalizeRecipeCell(name, col, value) {
  if (!isRecipeCol(name, col)) return value;
  const v = String(value).trim();
  if (col === 'ADDITIVES' && /^[VXvx]$/.test(v)) return v.toUpperCase();
  const parts = v.split(',').map((x) => x.trim()).filter((x) => x && x !== '-');
  return parts.length ? parts.join(', ') : '-';
}
let recipeKnown = null;
function recipeTokens() {
  if (recipeKnown) return recipeKnown;
  const k = recipeKnown = new Set(['rs_bandage_worn']);
  const it = B.t.table_items_stats;
  if (it) {
    for (const key of it.index.keys()) k.add(key);
    for (const col of ['Cat', 'Subcat', 'tags']) {
      const i = it.colIndex.get(col);
      if (i !== undefined) for (const r of it.rows) for (const x of String(r[i] || '').split(',')) if (x.trim()) k.add(x.trim());
    }
  }
  for (const n of ['table_weapons', 'table_armor']) if (B.t[n]) for (const key of B.t[n].index.keys()) k.add(key);
  // The mod's own items (plank, cow deed...): new rows of the balance file, both modes.
  for (const doc of [B.doc, B.doc && B.doc.dungeon_crawl])
    for (const r of (doc && doc.tables && doc.tables.table_items_stats && doc.tables.table_items_stats.rows) || []) k.add(r.key);
  for (const n of RECIPE_TABLES) {
    const t = B.t[n];
    if (!t) continue;
    for (const [c, i] of t.colIndex) if (isRecipeCol(n, c)) for (const r of t.rows) if (r[0]) for (const x of String(r[i] || '').split(',')) k.add(x.trim());
  }
  return k;
}
// What a component cell reads as: the game's names of its alternatives, and the ones the game
// would not find (shown in red: such a slot can never be filled).
function recipeCellInfo(name, col, value) {
  if (!isRecipeCol(name, col) || !value || value === '-' || /^[VX]$/.test(value)) return null;
  const known = recipeTokens();
  const lang = typeof C !== 'undefined' ? C.lang : 'ru';
  const names = B.names.table_items_stats || {};
  const out = [], bad = [];
  for (const x of value.split(',').map((y) => y.trim()).filter(Boolean)) {
    const n = names[x];
    out.push(n ? (n[lang] || n.en || n.ru) + ' (' + x + ')' : x);
    if (!known.has(x)) bad.push(x);
  }
  return { title: out.join(' / ') + (bad.length ? '\nNot in the game: ' + bad.join(', ') : ''), bad: bad.length > 0 };
}

// Column groups are the game's own: an empty header cell separates them. A group is
// named after its first column, so a group a game update adds still gets a label.
const GROUP_NAMES = {
  Tier: 'Identity', Template_Type: 'Group', category1: 'Class & body', XP: 'HP & armor', Hit_Chance: 'Combat',
  Magic_Power: 'Magic', MP_Restoration: 'Restoration', Bleeding_Resistance: 'Control resistances',
  Bleeding_Chance: 'Control chances', 'STR k': 'Attribute scaling', STR: 'Attributes',
  Bonus_Range: 'Misc', Head: 'Body parts', IP: 'Morale', Bodypart_Damage: 'Damage',
  Physical_Resistance: 'Resistance classes', Slashing_Resistance: 'Damage resistances',
  Pyromantic_Power: 'School powers', canBlock: 'Flags',
  Armor_Piercing: 'Penetration', Slashing_Damage: 'Damage', FMB: 'Accuracy & crit',
  MP: 'Energy & magic', max_hp: 'Health', Balance: 'Tags & flags', PRR: 'Defense',
  VSN: 'Health & vision', tags: 'Tags & flags', tier: 'Tier & slot 1',
};
// Where the same first column means something else in another table.
const GROUP_NAMES_BY_TABLE = {
  table_items_stats: {
    Price: 'Identity', Fresh: 'Food', Hunger: 'Hunger', Thirsty: 'Thirst', Immunity: 'Immunity',
    Intoxication: 'Intoxication', Pain: 'Pain', MoraleSituational: 'Morale & sanity', Condition: 'Health',
    max_mp: 'Energy', Fatigue: 'Fatigue', Received_XP: 'Combat', Bleeding_Resistance: 'Control resistances',
    Physical_Resistance: 'Resistances', Nausea_Chance: 'Nausea & poisoning', sling_ammo: 'Ammo & liquids',
    purse: 'Flags & tags',
  },
  table_recipes_cook: { CAT: 'Recipe' },
  table_recipes_craft: { CAT: 'Recipe' },
};
// Which groups a table opens with.
const DEFAULT_GROUPS = {
  table_mobs_stats: ['Identity', 'HP & armor', 'Combat', 'Attributes', 'Damage'],
  table_weapons: ['Identity', 'Penetration', 'Damage', 'Accuracy & crit', 'Added by mod'],
  table_armor: ['Identity', 'Defense', 'Damage resistances'],
  table_items_stats: ['Identity', 'Food', 'Hunger', 'Flags & tags'],
  table_drops: ['Tier & slot 1', 'Slot 2', 'Slot 3', 'Equipment 1', 'Equipment 2'],
  table_dungeons_spawn: ['Group'],
  table_recipes_cook: ['Recipe'],
  table_recipes_craft: ['Recipe'],
};

const B = {
  loading: null,
  t: {},              // table name -> { header, rows, index, colIndex, groups }
  icons: {},          // table -> key -> { i, w, h, t, tw, th }: sprite and trimmed thumbnail
  names: {},          // table -> key -> { ru, en }: the game's name of the row (items)
  doc: null,          // what is being edited — written to output/balance_overrides.gml
  view: {},           // per table: groups shown, search, filter, sort
};

/* ------------------------------------------------------------------ data */

function balanceLoad() {
  if (B.loading) return B.loading;
  const get = async (path) => (await fetch(path, { cache: 'no-store' })).json();
  B.loading = (async () => {
    const [tables, saved] = await Promise.all([get('data/tables.json'), get('/api/balance')]);
    B.icons = tables.icons || {};
    B.names = tables.names || {};
    for (const [name, t] of Object.entries(tables.tables)) B.t[name] = buildTable(name, t);
    B.doc = normalizeDoc(saved);
    seedTables(tables.seed || {});
    mergeSharedTables();
  })();
  return B.loading;
}

// Tables the editor learned later (table_items_stats, October 2026: until then the mod
// edited it in C#). A file written before has no section for them, and put into the mod
// it would drop all of the mod's edits there, so the mod's section is added once, from
// tables.json. `seeded` remembers it, so a section emptied on purpose stays empty.
function seedTables(seed) {
  const added = [];
  let marked = false;
  for (const [name, section] of Object.entries(seed)) {
    if (B.doc.seeded.includes(name)) continue;
    B.doc.seeded.push(name);
    marked = true;
    if (!B.doc.tables[name]) { B.doc.tables[name] = JSON.parse(JSON.stringify(section)); added.push(name); }
  }
  if (marked) balanceSave();
  if (added.length) setTimeout(() => toast("The mod's edits of " + added.join(', ') + ' added to balance_overrides.gml'), 0);
}

// A mode edit of a shared table (weapons, armour: split from 14 to 26.11.2026) goes into the
// shared section, over its value there; added rows, removed rows and columns are joined.
function mergeSharedTables() {
  const merged = [];
  for (const name of SHARED_TABLES) {
    const dc = B.doc.dungeon_crawl.tables[name];
    if (!dc) continue;
    delete B.doc.dungeon_crawl.tables[name];
    const td = tdoc(B.doc, name, true);
    let n = 0;
    for (const [key, cells] of Object.entries(dc.cells || {})) {
      td.cells[key] = Object.assign(td.cells[key] || {}, cells);
      n += Object.keys(cells).length;
    }
    for (const row of dc.rows || []) {
      const have = td.rows.find((r) => r.key === row.key);
      if (have) have.cells = Object.assign(have.cells || {}, row.cells || {});
      else td.rows.push(row);
      n++;
    }
    for (const key of dc.removed || []) if (!td.removed.includes(key)) { td.removed.push(key); n++; }
    for (const col of dc.columns || []) if (!td.columns.some((c) => c.name === col.name)) { td.columns.push(col); n++; }
    if (n) merged.push(name + ' (' + n + ')');
  }
  if (!merged.length) return;
  balanceSave();
  setTimeout(() => toast('Shared by both modes now: the Dungeons edits of ' + merged.join(', ') + ' moved into the shared tables'), 0);
}

// The grid's box ends at the bottom of the window, wherever the header above it ends. The box
// scrolls both ways and its horizontal bar sits on its bottom edge: with a fixed height
// (100vh - 210px) a taller header - the Items tab's two-line note on Normal and its three rows of
// column groups - pushed that edge below the window, and the bar was out of sight (15.12.2026).
function fitWrap(wrap) {
  if (!wrap || !wrap.isConnected) return;
  const top = wrap.getBoundingClientRect().top + window.scrollY;
  wrap.style.maxHeight = Math.max(240, window.innerHeight - top - 14) + 'px';
}
window.addEventListener('resize', () => fitWrap(document.querySelector('.bal-wrap')));

// A line under a table's title. A table split by mode (mobs with their loot and skills, chests,
// items) says in both modes where an edit goes (04.12.2026, the user's request): the Dungeons take
// the normal game's values as their base. A shared table says so while the switch is on Dungeons.
function sharedNote(name) {
  const ru = typeof C !== 'undefined' && C.lang === 'ru';
  if (DC_TABLES.includes(name)) {
    const what = name === 'table_mobs_stats'
      ? (ru ? 'статы, добыча и умения' : 'stats, loot and skills')
      : (ru ? 'правки' : 'edits');
    return el('div', { class: 'bal-shared', text: B.mode === 'dc'
      ? (ru ? `Режим «Подземелья»: ${what} отсюда идут только в «Подземелья», обычная игра не меняется`
            : `Dungeons: ${what} here go into the Dungeons only, the normal game stays as it is`)
      : (ru ? `Обычный режим: ${what} отсюда идут в оба режима, и в обычную игру, и в «Подземелья» (кроме того, что в «Подземельях» поменяно отдельно)`
            : `Normal: ${what} here go into both modes, the normal game and the Dungeons (except what the Dungeons changed on their own)`) });
  }
  if (B.mode !== 'dc' || !SHARED_TABLES.includes(name)) return null;
  return el('div', { class: 'bal-shared', text: ru
    ? 'Общее для обоих режимов: правки здесь идут и в обычную игру, и в «Подземелья»'
    : 'Shared by both modes: edits here go into the normal game and the Dungeons alike' });
}

function normalizeDoc(doc) {
  doc = doc && typeof doc === 'object' ? doc : {};
  doc.version = doc.version || 1;
  doc.seeded = Array.isArray(doc.seeded) ? doc.seeded : [];
  doc.tables = doc.tables || {};
  doc.rooms = doc.rooms || {};
  doc.enemies = doc.enemies && typeof doc.enemies === 'object' ? doc.enemies : {};
  doc.dungeon_crawl = doc.dungeon_crawl && typeof doc.dungeon_crawl === 'object' ? doc.dungeon_crawl : {};
  doc.dungeon_crawl.tables = doc.dungeon_crawl.tables || {};
  doc.dungeon_crawl.enemies = doc.dungeon_crawl.enemies && typeof doc.dungeon_crawl.enemies === 'object'
    ? doc.dungeon_crawl.enemies : {};
  doc.dungeon_crawl.rooms = doc.dungeon_crawl.rooms && typeof doc.dungeon_crawl.rooms === 'object'
    ? doc.dungeon_crawl.rooms : {};
  // Traders (traders.js): the normal game's and the mode's.
  doc.traders = doc.traders && typeof doc.traders === 'object' ? doc.traders : {};
  doc.dungeon_crawl.traders = doc.dungeon_crawl.traders && typeof doc.dungeon_crawl.traders === 'object'
    ? doc.dungeon_crawl.traders : {};
  return doc;
}

/* ------------------------------------------------------------------ Dungeon Crawl mode
 * The mod's "Dungeons" game mode has its own balance: the normal game's (the game plus the
 * mod's edits) with the mode's own edits on top, kept in the file's `dungeon_crawl` section.
 * With the switch on "Dungeons", every tab reads and writes that section: all six tables
 * (`dungeon_crawl.tables`, their base - "as in the game", reset - is the normal game's value),
 * loot and skills on a mob's page (`dungeon_crawl.enemies`, app.js), rooms
 * (`dungeon_crawl.rooms`, rooms.js) and traders (`dungeon_crawl.traders`, traders.js).
 * Until November 2026 only Mobs, Chests and Traders were split, and an item edit made with
 * the switch on Dungeons went into the normal game as well.
 * Weapons and armour are shared by both games again since 26.11.2026 (the user's request):
 * the switch does not apply to them, and a mode edit of theirs left in an older file is moved
 * into the shared section when the file is opened (mergeSharedTables, the mode's value wins:
 * it was the newer edit). Items stay split: the mode's item edits are its own. */

const DC_TABLES = ['table_mobs_stats', 'table_drops', 'table_items_stats'];
// Общие для обоих режимов: оружие и броня с 26.11.2026, группы спавна с 04.12.2026 (просьба
// пользователя: одни и те же пачки в обычной игре и в «Подземельях»).
// Рецепты - общие с самого начала (04.12.2026).
const SHARED_TABLES = ['table_weapons', 'table_armor', 'table_dungeons_spawn', 'table_recipes_cook', 'table_recipes_craft'];
B.mode = (() => { try { return localStorage.getItem('bal.mode') === 'dc' ? 'dc' : 'normal'; } catch { return 'normal'; } })();

const isDc = (name) => B.mode === 'dc' && DC_TABLES.includes(name);
const dcDoc = () => ({ tables: B.doc.dungeon_crawl.tables });
const edoc = (name) => (isDc(name) ? dcDoc() : B.doc);

function setMode(mode) {
  B.mode = mode === 'dc' ? 'dc' : 'normal';
  try { localStorage.setItem('bal.mode', B.mode); } catch { /* fine */ }
  for (const b of document.querySelectorAll('#modeSwitch button')) b.classList.toggle('on', b.dataset.mode === B.mode);
  document.body.classList.toggle('mode-dc', B.mode === 'dc');
  if (typeof route === 'function') route();
}

for (const b of document.querySelectorAll('#modeSwitch button')) {
  b.classList.toggle('on', b.dataset.mode === B.mode);
  b.addEventListener('click', () => setMode(b.dataset.mode));
}
document.body.classList.toggle('mode-dc', B.mode === 'dc');

function buildTable(name, raw) {
  const header = raw.header;
  const t = { name, header, rows: raw.rows, index: new Map(), colIndex: new Map(), groups: [] };
  header.forEach((c, i) => { if (c && !t.colIndex.has(c)) t.colIndex.set(c, i); });
  for (const r of raw.rows) if (r[0] && !t.index.has(r[0])) t.index.set(r[0], r);
  let cur = null;
  let slot = 1, eq = 1;
  header.forEach((c, i) => {
    if (i === 0) return;               // the key column is the row header
    if (!c) { cur = null; return; }
    if (!cur) {
      let label = (GROUP_NAMES_BY_TABLE[name] || {})[c] || GROUP_NAMES[c] || c;
      if (/^slot\d+$/.test(c)) label = 'Slot ' + (++slot);
      if (/^eq\d+$/.test(c)) label = 'Equipment ' + eq++;
      cur = { label, cols: [] };
      t.groups.push(cur);
    }
    cur.cols.push(c);
  });
  return t;
}

const isLabel = (key) => !key || key.startsWith('[') || key.startsWith('//');

function tdoc(doc, name, create) {
  let td = doc.tables[name];
  if (!td && create) td = doc.tables[name] = {};
  if (td && create) { td.cells ||= {}; td.columns ||= []; td.rows ||= []; td.removed ||= []; }
  return td;
}

// A row the current mode compares with: the game's, or in the Dungeons mode also a row the
// normal game adds (the mod's new mobs, 04.12.2026): the mode edits it cell by cell like a game
// row, and its base - "as in the game", reset - is the normal game's value.
function hasBase(name, key) {
  return B.t[name].index.has(key) || (isDc(name) && !!addedRow(B.doc, name, key));
}

function addedRow(doc, name, key) {
  const td = doc.tables[name];
  return td && td.rows ? td.rows.find((r) => r.key === key) : undefined;
}

// Columns the mod adds that the game's table does not have.
function extraColumns(name) {
  const t = B.t[name];
  const out = [];
  for (const c of (tdoc(edoc(name), name) || {}).columns || [])
    if (!t.colIndex.has(c.name) && !out.includes(c.name)) out.push(c.name);
  return out;
}

// The base a table's values are compared with and reset to: the game, or in the Dungeons
// mode the normal game's value.
function vanillaValue(name, key, col) {
  return isDc(name) ? valueIn(B.doc, name, key, col) : gameValue(name, key, col);
}

function gameValue(name, key, col) {
  const t = B.t[name];
  const r = t.index.get(key);
  const i = t.colIndex.get(col);
  return r && i !== undefined ? (r[i] ?? '') : '';
}

function valueIn(doc, name, key, col) {
  const added = addedRow(doc, name, key);
  if (added) return (added.cells || {})[col] ?? '';
  const td = doc.tables[name];
  const cell = td && td.cells && td.cells[key] ? td.cells[key][col] : undefined;
  if (cell !== undefined) return cell;
  return doc === B.doc ? gameValue(name, key, col) : vanillaValue(name, key, col);
}

const valueOf = (name, key, col) => valueIn(edoc(name), name, key, col);

function isRemoved(doc, name, key) {
  const td = doc.tables[name];
  return !!(td && td.removed && td.removed.includes(key));
}

// 'mod' — differs from the game (or the row is the mod's own); '' — as in the game.
function cellState(name, key, col) {
  if (!hasBase(name, key) || valueOf(name, key, col) !== vanillaValue(name, key, col)) return 'mod';
  return '';
}

function setValue(name, key, col, value) {
  value = String(value ?? '').replace(/;/g, ',');   // a ";" would split the row
  value = normalizeRecipeCell(name, col, value);
  const td = tdoc(edoc(name), name, true);
  const added = addedRow(edoc(name), name, key);
  if (added) {
    added.cells ||= {};
    if (value === '') delete added.cells[col]; else added.cells[col] = value;
  } else {
    const isExtra = !B.t[name].colIndex.has(col);
    if (isExtra && !td.columns.some((c) => c.name === col)) td.columns.push({ name: col, after: '' });
    td.cells[key] ||= {};
    if (value === vanillaValue(name, key, col)) delete td.cells[key][col];
    else td.cells[key][col] = value;
    if (!Object.keys(td.cells[key]).length) delete td.cells[key];
  }
  balanceSave();
}

function resetCell(name, key, col) {
  setValue(name, key, col, vanillaValue(name, key, col));
}

/* ------------------------------------------------------------------ saving */

let balTimer = null;
let balPending = false;

function balanceSave() {
  balPending = true;
  markSaving('saving…', 'saving');
  clearTimeout(balTimer);
  balTimer = setTimeout(balanceFlush, 400);
}

// Empty sections are dropped, so the file holds only what actually differs.
function tidyTables(tables) {
  const out = {};
  for (const [name, td] of Object.entries(tables)) {
    const t = {};
    if (td.columns && td.columns.length) t.columns = td.columns;
    if (td.cells) {
      const cells = {};
      for (const [k, v] of Object.entries(td.cells)) if (Object.keys(v).length) cells[k] = v;
      if (Object.keys(cells).length) t.cells = cells;
    }
    if (td.rows && td.rows.length) t.rows = td.rows;
    if (td.removed && td.removed.length) t.removed = td.removed;
    if (Object.keys(t).length) out[name] = t;
  }
  return out;
}

function tidyRooms(presets) {
  const out = {};
  for (const [preset, rooms] of Object.entries(presets)) {
    const p = {};
    for (const [room, e] of Object.entries(rooms)) {
      const r = {};
      if (e.moved && Object.keys(e.moved).length) r.moved = e.moved;
      if (e.removed && e.removed.length) r.removed = e.removed;
      if (e.added && e.added.length) r.added = e.added;
      if (Object.keys(r).length) p[room] = r;
    }
    if (Object.keys(p).length) out[preset] = p;
  }
  return out;
}

function tidyDoc(doc) {
  const out = { version: 1, tables: tidyTables(doc.tables), rooms: {} };
  if (doc.seeded && doc.seeded.length) out.seeded = doc.seeded;
  const dc = tidyTables((doc.dungeon_crawl || {}).tables || {});
  const dcTraders = (doc.dungeon_crawl || {}).traders || {};
  const dcEnemies = (doc.dungeon_crawl || {}).enemies || {};
  const dcRooms = tidyRooms((doc.dungeon_crawl || {}).rooms || {});
  if (Object.keys(dc).length || Object.keys(dcTraders).length || Object.keys(dcEnemies).length || Object.keys(dcRooms).length) {
    out.dungeon_crawl = {};
    if (Object.keys(dc).length) out.dungeon_crawl.tables = dc;
    if (Object.keys(dcTraders).length) out.dungeon_crawl.traders = dcTraders;
    if (Object.keys(dcEnemies).length) out.dungeon_crawl.enemies = dcEnemies;
    if (Object.keys(dcRooms).length) out.dungeon_crawl.rooms = dcRooms;
  }
  out.rooms = tidyRooms(doc.rooms);
  // Loot and skills (app.js), only the enemies that were edited.
  if (doc.enemies && Object.keys(doc.enemies).length) out.enemies = doc.enemies;
  // Traders (traders.js), only the ones that were edited.
  if (doc.traders && Object.keys(doc.traders).length) out.traders = doc.traders;
  return out;
}

async function balanceFlush() {
  if (!balPending) return;
  balPending = false;
  try {
    const r = await fetch('/api/balance', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(tidyDoc(B.doc), null, 1) + '\n',
    });
    if (!r.ok) throw new Error(await r.text());
    markSaving('saved');
  } catch (err) {
    balPending = true;
    markSaving('not saved!', 'error');
    toast('Could not save: ' + err.message);
  }
}
window.balanceFlush = balanceFlush;
window.addEventListener('beforeunload', () => { if (balPending) balanceFlush(); });

/* ------------------------------------------------------------------ router */

// #/t/<table>[/<row>]      mobs, weapons, armour as cards (cards.js); the others as a table
// #/table/<table>[/<row>]  any of the six as a table
window.balanceRoute = (hash) => {
  let m = hash.match(/^#\/(t|table)\/([a-z]+)(?:\/(.+))?$/);
  if (m) {
    const spec = BAL_TABLES.find((s) => s.route === m[2]);
    if (!spec) return false;
    const key = m[3] ? decodeURIComponent(m[3]) : null;
    if (m[1] === 't' && spec.cards) {
      const cs = CARD_SPECS[spec.route];
      withCards(() => (key ? renderCardPage(cs, key) : renderCardRoster(cs)));
      return true;
    }
    withBalance(() => renderTable(spec, key));
    return true;
  }
  if (hash.startsWith('#/traders')) {
    m = hash.match(/^#\/traders\/(.+)$/);
    withBalance(() => (m ? renderTrader(decodeURIComponent(m[1])) : renderTraderList()));
    return true;
  }
  if (hash.startsWith('#/rooms')) {
    m = hash.match(/^#\/rooms\/([^/]+)\/(.+)$/);
    withBalance(() => (m ? renderRoom(decodeURIComponent(m[1]), decodeURIComponent(m[2])) : renderRoomList()));
    return true;
  }
  return false;
};

function withBalance(render) {
  const view = $('#view');
  if (!B.doc) view.replaceChildren(el('div', { class: 'empty-state', text: 'Loading tables…' }));
  balanceLoad().then(render).catch((err) => {
    view.replaceChildren(el('div', { class: 'empty-state' },
      el('p', { text: 'Could not load the balance data.' }),
      el('p', { class: 'hint', text: String(err) }),
      el('p', { class: 'hint', text: 'Run "Обновить данные из игры.bat" — it fills app/data.' })));
  });
}

/* ------------------------------------------------------------------ table view */

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const isNumeric = (s) => s !== '' && !isNaN(Number(s));

function viewOf(name) {
  if (!B.view[name]) {
    let saved = {};
    try { saved = JSON.parse(localStorage.getItem('bal.view.' + name) || '{}'); } catch { /* none */ }
    const t = B.t[name];
    const labels = t.groups.map((g) => g.label);
    const groups = (saved.groups || DEFAULT_GROUPS[name] || labels.slice(0, 3)).filter((g) => labels.includes(g) || g === 'Added by mod');
    B.view[name] = { groups: groups.length ? groups : labels.slice(0, 2), search: '', filter: 'all', sort: null };
  }
  return B.view[name];
}

function rememberView(name) {
  try { localStorage.setItem('bal.view.' + name, JSON.stringify({ groups: B.view[name].groups })); } catch { /* fine */ }
}

function allGroups(name) {
  const groups = B.t[name].groups.slice();
  const extra = extraColumns(name);
  if (extra.length) groups.push({ label: 'Added by mod', cols: extra });
  return groups;
}

function visibleColumns(name) {
  const v = viewOf(name);
  return allGroups(name).filter((g) => v.groups.includes(g.label)).flatMap((g) => g.cols);
}

// Rows as they appear: the game's rows (headings included), the mod's new rows after
// the row they follow.
function displayRows(name) {
  const t = B.t[name];
  const td = tdoc(edoc(name), name) || {};
  // In the Dungeons mode the normal game's new rows come first, then the mode's own.
  const shared = isDc(name) ? ((tdoc(B.doc, name) || {}).rows || []) : [];
  const added = shared.concat(td.rows || []);
  const out = [];
  const placeAfter = (key) => {
    for (let i = 0; i < added.length; i++) {
      if (added[i] && added[i].after === key) {
        const r = added[i];
        added[i] = null;
        out.push({ key: r.key, added: true });
        placeAfter(r.key);
      }
    }
  };
  for (const r of t.rows) {
    const key = r[0] || '';
    if (isLabel(key)) out.push({ label: key || r.slice(1).find((c) => c) || '' });
    else out.push({ key });
    placeAfter(key);
  }
  for (const r of added) if (r) out.push({ key: r.key, added: true });
  return out;
}

function rowMatches(name, key, needle, filter, cols) {
  if (filter === 'mod' && !rowState(name, key).mod) return false;
  if (!needle) return true;
  if (key.toLowerCase().includes(needle)) return true;
  const n = rowNames(name, key);
  if (n && ((n.ru || '').toLowerCase().includes(needle) || (n.en || '').toLowerCase().includes(needle))) return true;
  for (const c of cols) if (String(valueOf(name, key, c)).toLowerCase().includes(needle)) return true;
  return false;
}

function rowState(name, key) {
  const t = B.t[name];
  const cols = t.header.filter((c, i) => c && i > 0).concat(extraColumns(name));
  if (addedRow(edoc(name), name, key) || isRemoved(edoc(name), name, key)) return { mod: true };
  for (const c of cols) if (cellState(name, key, c)) return { mod: true };
  return { mod: false };
}

// The game's name of a row, in the cards' language. A new row of the mod has none of its
// own; one made by Duplicate shows the original's.
function rowNames(name, key) {
  const names = B.names[ICONS_FROM[name] || name];
  if (!names) return null;
  if (names[key]) return names[key];
  const a = addedRow(edoc(name), name, key);
  return a && a.after ? names[a.after] || null : null;
}

function rowName(name, key) {
  const n = rowNames(name, key);
  if (!n) return '';
  const lang = typeof C !== 'undefined' ? C.lang : 'ru';
  return n[lang] || n.en || n.ru || '';
}

// A recipe's row is the item it makes: its picture and name are the item's.
const ICONS_FROM = { table_recipes_cook: 'table_items_stats', table_recipes_craft: 'table_items_stats' };

function iconOf(name, key) {
  const icons = B.icons[ICONS_FROM[name] || name] || {};
  const ic = icons[key];
  return typeof ic === 'string' ? { i: ic } : ic || null;
}

// The box an icon gets in a table row. Weapons lie on their side in their thumbnails, so
// their box is wide and short; mobs and armour are upright.
function thumbBox(name, big) {
  if (name === 'table_weapons') return big ? [228, 84] : [116, 38];
  if (name === 'table_items_stats' || ICONS_FROM[name]) return big ? [96, 96] : [40, 40];
  return big ? [132, 124] : [66, 58];
}

// Pixel art is shown crisp at a whole multiple of its size when it fits, and smoothly
// scaled down when it does not.
function fitScale(w, h, bw, bh, cap) {
  const s = Math.min(bw / w, bh / h);
  return s >= 1 ? Math.min(Math.floor(s), cap || 4) : s;
}

function thumbHtml(ic, box) {
  const open = '<span class="bal-thumb" style="width:' + box[0] + 'px;height:' + box[1] + 'px">';
  if (!ic || !(ic.t || ic.i)) return open + '</span>';
  const src = ic.t || ic.i, w = ic.t ? ic.tw : ic.w, h = ic.t ? ic.th : ic.h;
  if (!w || !h) return open + '<img src="' + esc(src) + '" class="sm" alt=""></span>';
  const s = fitScale(w, h, box[0], box[1]);
  return open + '<img src="' + esc(src) + '" width="' + Math.max(1, Math.round(w * s))
    + '" height="' + Math.max(1, Math.round(h * s)) + '" class="' + (s >= 1 ? 'px' : 'sm') + '" alt=""></span>';
}

function bigIcons() {
  try { return localStorage.getItem('bal.bigIcons') === '1'; } catch { return false; }
}

// The whole sprite, large and crisp, next to the icon under the mouse.
function showPreview(name, key, anchor) {
  const ic = iconOf(name, key);
  if (!ic || !ic.i) return;
  hidePreview();
  const w = ic.w || 64, h = ic.h || 64;
  const s = Math.max(1, Math.floor(Math.min(300 / w, 300 / h)));
  const box = el('div', { id: 'bal-preview', class: 'bal-preview' },
    el('img', { src: ic.i, width: w * s, height: h * s, alt: '' }),
    el('div', { class: 'bal-preview-name', text: key }));
  document.body.append(box);
  const r = anchor.getBoundingClientRect();
  const left = r.right + 12 + box.offsetWidth > window.innerWidth ? r.left - box.offsetWidth - 12 : r.right + 12;
  box.style.left = Math.max(8, left) + 'px';
  box.style.top = Math.max(8, Math.min(window.innerHeight - box.offsetHeight - 8, r.top + r.height / 2 - box.offsetHeight / 2)) + 'px';
}

function hidePreview() {
  const p = $('#bal-preview');
  if (p) p.remove();
}

function renderTable(spec, openKey) {
  const name = spec.name;
  const t = B.t[name];
  if (!t) { $('#view').replaceChildren(el('div', { class: 'empty-state', text: 'No data for ' + name })); return; }
  const v = viewOf(name);
  const view = $('#view');
  view.replaceChildren();

  // ---- toolbar
  const search = el('input', { type: 'search', placeholder: `Find a ${spec.noun}…`, value: v.search, autocomplete: 'off', spellcheck: 'false' });
  search.addEventListener('input', () => { v.search = search.value; drawGrid(); });
  const filter = el('select', {},
    el('option', { value: 'all', text: 'All rows' }),
    el('option', { value: 'mod', text: 'Changed from the game' }));
  filter.value = v.filter === 'mod' ? 'mod' : 'all';
  filter.addEventListener('change', () => { v.filter = filter.value; drawGrid(); });
  const count = el('span', { class: 'bal-count' });

  const groupBar = el('div', { class: 'bal-groups' });
  for (const g of allGroups(name)) {
    const on = v.groups.includes(g.label);
    groupBar.append(el('button', {
      class: 'bal-group' + (on ? ' on' : ''),
      title: g.cols.join(', '),
      onclick: () => {
        v.groups = on ? v.groups.filter((x) => x !== g.label) : v.groups.concat(g.label);
        rememberView(name);
        renderTable(spec, null);
      },
    }, g.label, el('span', { class: 'bal-group-n', text: String(g.cols.length) })));
  }
  groupBar.append(el('button', {
    class: 'bal-group all', onclick: () => { v.groups = allGroups(name).map((g) => g.label); rememberView(name); renderTable(spec, null); },
  }, 'All columns'));

  const big = el('input', { type: 'checkbox' });
  big.checked = bigIcons();
  big.addEventListener('change', () => {
    try { localStorage.setItem('bal.bigIcons', big.checked ? '1' : '0'); } catch { /* fine */ }
    drawGrid();
  });
  const hasIcons = Object.keys(B.icons[ICONS_FROM[name] || name] || {}).length > 0;

  view.append(el('div', { class: 'bal-head' },
    el('h1', { text: spec.title }),
    spec.tab ? el('div', { class: 'bal-sub' }, ...BAL_TABLES.filter((s) => s.tab === spec.tab).map((s) =>
      el('a', { href: '#/t/' + s.route, class: s === spec ? 'on' : '', text: s.sub }))) : null,
    sharedNote(name),
    el('div', { class: 'bal-tools' }, search, filter, count,
      hasIcons ? el('label', { class: 'check' }, big, 'Large icons') : null,
      el('span', { class: 'bal-legend' },
        el('i', { class: 'lg mod' }), 'differs from the game',
        hasIcons ? el('span', { class: 'hint', text: ' · hover an icon to enlarge it' }) : null))),
    groupBar);

  const wrap = el('div', { class: 'bal-wrap' });
  view.append(wrap);
  fitWrap(wrap);
  requestAnimationFrame(() => fitWrap(wrap));   // once more after the header has wrapped
  wrap.addEventListener('mouseover', (e) => {
    const th = e.target.closest('.bal-thumb');
    if (th && th.firstChild) showPreview(name, th.closest('tr').dataset.key, th);
  });
  wrap.addEventListener('mouseout', (e) => { if (e.target.closest('.bal-thumb')) hidePreview(); });

  function drawGrid() {
    hidePreview();
    recipeKnown = null;   // a new item row may have been added since
    const cols = visibleColumns(name);
    const needle = v.search.trim().toLowerCase();
    let rows = displayRows(name);
    let shown = 0;
    if (v.sort) {
      const { col, dir } = v.sort;
      rows = rows.filter((r) => !r.label);
      rows.sort((a, b) => {
        const x = valueOf(name, a.key, col), y = valueOf(name, b.key, col);
        const c = isNumeric(x) && isNumeric(y) ? Number(x) - Number(y) : String(x).localeCompare(String(y));
        return dir * c;
      });
    }
    const keyTitle = t.header[0] || 'id';
    const box = thumbBox(name, bigIcons());
    const withIcons = Object.keys(B.icons[ICONS_FROM[name] || name] || {}).length > 0;
    const parts = ['<table class="bal-grid"><thead><tr><th class="bal-key">', esc(keyTitle), '</th>'];
    for (const c of cols) {
      const sorted = v.sort && v.sort.col === c ? (v.sort.dir > 0 ? ' ▲' : ' ▼') : '';
      parts.push('<th data-col="', esc(c), '">', esc(c.replace(/_/g, ' ')), sorted, '</th>');
    }
    parts.push('</tr></thead><tbody>');
    let pendingLabel = null;
    const visibleKeys = [];
    for (const r of rows) {
      if (r.label !== undefined) { pendingLabel = r.label; continue; }
      if (!rowMatches(name, r.key, needle, v.filter, cols)) continue;
      if (pendingLabel !== null && !needle && v.filter === 'all') {
        parts.push('<tr class="bal-label"><td colspan="', cols.length + 1, '">', esc(pendingLabel.replace(/^\/\/\s*/, '')), '</td></tr>');
      }
      pendingLabel = null;
      shown++;
      visibleKeys.push(r.key);
      const removed = isRemoved(edoc(name), name, r.key);
      const st = rowState(name, r.key);
      parts.push('<tr data-key="', esc(r.key), '" class="', removed ? 'removed' : '', '">',
        '<th class="bal-key', st.mod ? ' mod' : '', '">',
        withIcons ? thumbHtml(iconOf(name, r.key), box) : '',
        '<span class="bal-name">', esc(r.key), r.added ? ' <em class="tag">new</em>' : '', removed ? ' <em class="tag">removed</em>' : '',
        rowName(name, r.key) ? '<span class="bal-game-name">' + esc(rowName(name, r.key)) + '</span>' : '', '</span></th>');
      for (const c of cols) {
        const s = cellState(name, r.key, c);
        const val = valueOf(name, r.key, c);
        const ri = recipeCellInfo(name, c, val);
        const cls = [s, ri && ri.bad ? 'bad' : ''].filter(Boolean).join(' ');
        parts.push('<td data-col="', esc(c), '"', cls ? ' class="' + cls + '"' : '', ri ? ' title="' + esc(ri.title) + '"' : '', '>', esc(val), '</td>');
      }
      parts.push('</tr>');
    }
    parts.push('</tbody></table>');
    wrap.innerHTML = parts.join('');
    count.textContent = `${shown} ${shown === 1 ? spec.noun : 'rows'}`;
    B.visibleKeys = visibleKeys;
  }

  // ---- editing in place
  wrap.addEventListener('click', (e) => {
    const th = e.target.closest('thead th[data-col]');
    if (th) { columnMenu(spec, th.dataset.col, th, drawGrid); return; }
    const key = e.target.closest('tbody th.bal-key');
    if (key) {
      const k = key.parentElement.dataset.key;
      history.replaceState(null, '', '#/table/' + spec.route + '/' + encodeURIComponent(k));
      openRow(spec, k, drawGrid);
      return;
    }
  });
  gridSelection(name, wrap, drawGrid);

  drawGrid();
  if (openKey) openRow(spec, openKey, drawGrid);
}

/* ------------------------------------------------------------------ selection */

// Выделение и копирование, как в таблицах (просьба дизайнера, 04.12.2026): щелчок выделяет
// клетку, протяжка или Shift+щелчок - диапазон, стрелки двигают (с Shift - растягивают).
// Двойной щелчок, Enter, F2 или ввод с клавиатуры - правка клетки. Ctrl+C копирует диапазон
// текстом с табуляциями (вставляется в Excel и Google Таблицы), Ctrl+V вставляет такой текст
// от верхнего левого угла выделения, а одно значение - во все выделенные клетки. Delete
// возвращает выделенным клеткам значение игры. Ctrl+Z отменяет последнюю правку или вставку.
// Строки и столбцы - те, что видны сейчас (поиск, фильтр, группы столбцов, сортировка).
const balUndo = [];

function gridSelection(name, wrap, redraw) {
  let sel = null;        // { r0, c0, r1, c1 } - концы диапазона, индексы видимых строк и столбцов
  let dragging = false;
  const keys = () => B.visibleKeys || [];
  const cols = () => visibleColumns(name);
  const cellAt = (r, c) => {
    const k = keys()[r], col = cols()[c];
    if (k === undefined || col === undefined) return null;
    return wrap.querySelector(`tr[data-key="${CSS.escape(k)}"] td[data-col="${CSS.escape(col)}"]`);
  };
  const posOf = (td) => {
    const r = keys().indexOf(td.parentElement.dataset.key);
    const c = cols().indexOf(td.dataset.col);
    return r < 0 || c < 0 ? null : { r, c };
  };
  const box = () => sel && ({
    top: Math.min(sel.r0, sel.r1), bottom: Math.max(sel.r0, sel.r1),
    left: Math.min(sel.c0, sel.c1), right: Math.max(sel.c0, sel.c1),
  });
  function paint() {
    for (const td of wrap.querySelectorAll('td.sel, td.sel-focus')) td.classList.remove('sel', 'sel-focus');
    const b = box();
    if (!b) return;
    for (let r = b.top; r <= b.bottom; r++)
      for (let c = b.left; c <= b.right; c++) { const td = cellAt(r, c); if (td) td.classList.add('sel'); }
    const f = cellAt(sel.r1, sel.c1);
    if (f) { f.classList.add('sel-focus'); f.scrollIntoView({ block: 'nearest', inline: 'nearest' }); }
  }
  const active = () => document.body.contains(wrap) && sel && !wrap.querySelector('.bal-input')
    && !document.activeElement?.matches('input, textarea, select');

  // Перерисовка сетки (поиск, фильтр, правка) стирает классы: вернуть.
  new MutationObserver(() => { if (sel) paint(); }).observe(wrap, { childList: true });

  wrap.addEventListener('mousedown', (e) => {
    const td = e.target.closest('tbody td[data-col]');
    if (!td || e.button !== 0 || td.querySelector('.bal-input')) return;
    const p = posOf(td);
    if (!p) return;
    e.preventDefault();
    if (document.activeElement && document.activeElement !== document.body) document.activeElement.blur();
    if (e.shiftKey && sel) { sel.r1 = p.r; sel.c1 = p.c; }
    else sel = { r0: p.r, c0: p.c, r1: p.r, c1: p.c };
    dragging = true;
    paint();
  });
  wrap.addEventListener('mouseover', (e) => {
    if (!dragging) return;
    const td = e.target.closest('tbody td[data-col]');
    const p = td && posOf(td);
    if (!p || (p.r === sel.r1 && p.c === sel.c1)) return;
    sel.r1 = p.r; sel.c1 = p.c;
    paint();
  });
  document.addEventListener('mouseup', () => { dragging = false; });
  wrap.addEventListener('dblclick', (e) => {
    const td = e.target.closest('tbody td[data-col]');
    if (td && !td.querySelector('.bal-input')) editCell(name, td, redraw);
  });
  wrap.addEventListener('baledited', (e) => {
    const p = posOf(e.target);
    if (p) { sel = { r0: p.r, c0: p.c, r1: p.r, c1: p.c }; requestAnimationFrame(paint); }
  });

  function apply(changes) {
    // changes: [{ key, col, value }]; одна запись отмены на всю пачку
    const undo = [];
    for (const ch of changes) {
      const before = valueOf(name, ch.key, ch.col);
      const value = String(ch.value ?? '').replace(/;/g, ',');
      if (before === value) continue;
      undo.push({ key: ch.key, col: ch.col, value: before });
      setValue(name, ch.key, ch.col, value);
    }
    if (undo.length) { balUndo.push({ name, changes: undo }); if (balUndo.length > 100) balUndo.shift(); }
    redraw();
    return undo.length;
  }

  document.addEventListener('keydown', (e) => {
    if (!active()) return;
    const ctrl = e.ctrlKey || e.metaKey;
    const n = keys().length, m = cols().length;
    const move = (dr, dc) => {
      e.preventDefault();
      const r = Math.max(0, Math.min(n - 1, sel.r1 + dr)), c = Math.max(0, Math.min(m - 1, sel.c1 + dc));
      if (e.shiftKey) { sel.r1 = r; sel.c1 = c; } else sel = { r0: r, c0: c, r1: r, c1: c };
      paint();
    };
    if (e.key === 'ArrowDown') return move(1, 0);
    if (e.key === 'ArrowUp') return move(-1, 0);
    if (e.key === 'ArrowRight') return move(0, 1);
    if (e.key === 'ArrowLeft') return move(0, -1);
    if (e.key === 'Tab') return move(0, e.shiftKey ? -1 : 1);
    if (ctrl && (e.key === 'z' || e.key === 'Z' || e.key === 'я' || e.key === 'Я')) {
      e.preventDefault();
      const last = balUndo.pop();
      if (!last) return;
      for (const ch of last.changes) setValue(last.name, ch.key, ch.col, ch.value);
      redraw();
      toast('Undone: ' + last.changes.length + (last.changes.length === 1 ? ' cell' : ' cells'));
      return;
    }
    if (ctrl && (e.key === 'a' || e.key === 'A' || e.key === 'ф' || e.key === 'Ф')) {
      e.preventDefault();
      sel = { r0: 0, c0: 0, r1: n - 1, c1: m - 1 };
      paint();
      return;
    }
    if (ctrl || e.altKey) return;
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const b = box(), changes = [];
      for (let r = b.top; r <= b.bottom; r++)
        for (let c = b.left; c <= b.right; c++) changes.push({ key: keys()[r], col: cols()[c], value: vanillaValue(name, keys()[r], cols()[c]) });
      const k = apply(changes);
      if (k) toast('Reset to the game: ' + k + (k === 1 ? ' cell' : ' cells') + ' (Ctrl+Z to undo)');
      return;
    }
    const f = cellAt(sel.r1, sel.c1);
    if (!f) return;
    if (e.key === 'Enter' || e.key === 'F2') { e.preventDefault(); sel = { r0: sel.r1, c0: sel.c1, r1: sel.r1, c1: sel.c1 }; editCell(name, f, redraw); return; }
    if (e.key.length === 1) {
      // Начать печатать - правка клетки с этого символа, как в таблицах.
      e.preventDefault();
      sel = { r0: sel.r1, c0: sel.c1, r1: sel.r1, c1: sel.c1 };
      editCell(name, f, redraw);
      const input = f.querySelector('.bal-input');
      if (input) { input.value = e.key; input.setSelectionRange(1, 1); }
    }
  });

  document.addEventListener('copy', (e) => {
    if (!active()) return;
    const b = box(), lines = [];
    for (let r = b.top; r <= b.bottom; r++) {
      const row = [];
      for (let c = b.left; c <= b.right; c++) row.push(valueOf(name, keys()[r], cols()[c]));
      lines.push(row.join('\t'));
    }
    e.clipboardData.setData('text/plain', lines.join('\r\n'));
    e.preventDefault();
    const cells = (b.bottom - b.top + 1) * (b.right - b.left + 1);
    toast('Copied ' + cells + (cells === 1 ? ' cell' : ' cells'));
  });

  document.addEventListener('paste', (e) => {
    if (!active()) return;
    const text = (e.clipboardData && e.clipboardData.getData('text/plain')) || '';
    e.preventDefault();
    const grid = text.replace(/\r/g, '').replace(/\n$/, '').split('\n').map((l) => l.split('\t'));
    if (!grid.length) return;
    const b = box(), changes = [];
    if (grid.length === 1 && grid[0].length === 1) {
      // Одно значение - во все выделенные клетки.
      for (let r = b.top; r <= b.bottom; r++)
        for (let c = b.left; c <= b.right; c++) changes.push({ key: keys()[r], col: cols()[c], value: grid[0][0] });
    } else {
      for (let i = 0; i < grid.length; i++)
        for (let j = 0; j < grid[i].length; j++) {
          const r = b.top + i, c = b.left + j;
          if (r < keys().length && c < cols().length) changes.push({ key: keys()[r], col: cols()[c], value: grid[i][j] });
        }
      sel = { r0: b.top, c0: b.left, r1: Math.min(keys().length - 1, b.top + grid.length - 1), c1: Math.min(cols().length - 1, b.left + Math.max(...grid.map((l) => l.length)) - 1) };
    }
    const k = apply(changes);
    toast('Pasted ' + k + (k === 1 ? ' cell' : ' cells') + (k ? ' (Ctrl+Z to undo)' : ''));
  });
}

function editCell(name, td, redraw) {
  if (td.querySelector('input')) return;
  const tr = td.parentElement;
  const key = tr.dataset.key;
  const col = td.dataset.col;
  const before = valueOf(name, key, col);
  const input = el('input', { type: 'text', value: before, class: 'bal-input', spellcheck: 'false', list: 'bal-suggest' });
  // Suggestions: the values this column already has.
  let dl = $('#bal-suggest');
  if (!dl) { dl = el('datalist', { id: 'bal-suggest' }); document.body.append(dl); }
  if (!isNumeric(before)) {
    const seen = new Set();
    for (const k of B.visibleKeys || []) { const x = valueOf(name, k, col); if (x && !isNumeric(x)) seen.add(x); if (seen.size > 40) break; }
    dl.replaceChildren(...[...seen].sort().map((x) => el('option', { value: x })));
  } else dl.replaceChildren();
  td.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (commit, move) => {
    if (done) return;
    done = true;
    if (commit && input.value !== before) setValue(name, key, col, input.value);
    const s = cellState(name, key, col);
    const val = valueOf(name, key, col);
    const ri = recipeCellInfo(name, col, val);
    td.className = [s, ri && ri.bad ? 'bad' : ''].filter(Boolean).join(' ');
    if (ri) td.title = ri.title; else td.removeAttribute('title');
    td.textContent = val;
    td.dispatchEvent(new CustomEvent('baledited', { bubbles: true }));
    const keyTh = tr.querySelector('th.bal-key');
    const st = rowState(name, key);
    keyTh.className = 'bal-key' + (st.mod ? ' mod' : '');
    if (move) {
      let next = null;
      if (move === 'right') next = td.nextElementSibling;
      else if (move === 'left') next = td.previousElementSibling;
      else {
        let row = move === 'down' ? tr.nextElementSibling : tr.previousElementSibling;
        while (row && !row.dataset.key) row = move === 'down' ? row.nextElementSibling : row.previousElementSibling;
        if (row) next = row.querySelector(`td[data-col="${CSS.escape(col)}"]`);
      }
      if (next && next.matches('td[data-col]')) editCell(name, next, redraw);
    }
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true, e.shiftKey ? 'up' : 'down'); }
    else if (e.key === 'Tab') { e.preventDefault(); finish(true, e.shiftKey ? 'left' : 'right'); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
    else if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.altKey && input.selectionStart === input.value.length) {
      e.preventDefault(); finish(true, e.key === 'ArrowDown' ? 'down' : 'up');
    }
  });
  input.addEventListener('blur', () => finish(true));
}

/* ------------------------------------------------------------------ column menu */

function closePopover() {
  const p = $('#bal-pop');
  if (p) p.remove();
}
document.addEventListener('mousedown', (e) => {
  const p = $('#bal-pop');
  if (p && !p.contains(e.target)) p.remove();
});

function columnMenu(spec, col, anchor, redraw) {
  closePopover();
  const name = spec.name;
  const v = viewOf(name);
  const keys = (B.visibleKeys || []).filter((k) => !isRemoved(edoc(name), name, k));
  const n = keys.length;
  const value = el('input', { type: 'text', placeholder: 'value', class: 'bal-pop-input' });
  const bulk = (fn, what) => {
    let changed = 0;
    for (const k of keys) {
      const before = valueOf(name, k, col);
      const after = fn(before, k);
      if (after === null || after === undefined || String(after) === before) continue;
      setValue(name, k, col, String(after));
      changed++;
    }
    closePopover();
    redraw();
    toast(`${what}: ${changed} of ${n} rows changed`);
  };
  const num = (s) => (isNumeric(s) ? Number(s) : null);
  const fmt = (x) => String(Math.round(x * 1000) / 1000);
  const pop = el('div', { id: 'bal-pop', class: 'bal-pop' },
    el('div', { class: 'bal-pop-title', text: col }),
    el('div', { class: 'bal-pop-row' },
      el('button', { class: 'btn small', onclick: () => { v.sort = { col, dir: 1 }; closePopover(); redraw(); } }, 'Sort ▲'),
      el('button', { class: 'btn small', onclick: () => { v.sort = { col, dir: -1 }; closePopover(); redraw(); } }, 'Sort ▼'),
      v.sort ? el('button', { class: 'btn small ghost', onclick: () => { v.sort = null; closePopover(); redraw(); } }, 'Table order') : null),
    el('div', { class: 'bal-pop-sub', text: `For the ${n} rows shown:` }),
    el('div', { class: 'bal-pop-row' }, value),
    el('div', { class: 'bal-pop-row' },
      el('button', { class: 'btn small', onclick: () => bulk(() => value.value, 'Set') }, 'Set'),
      el('button', { class: 'btn small', title: 'numbers only', onclick: () => {
        const d = num(value.value); if (d === null) { toast('Enter a number'); return; }
        bulk((x) => (num(x) === null ? null : fmt(num(x) + d)), 'Add');
      } }, 'Add'),
      el('button', { class: 'btn small', title: 'numbers only', onclick: () => {
        const m = num(value.value); if (m === null) { toast('Enter a number'); return; }
        bulk((x) => (num(x) === null ? null : fmt(num(x) * m)), 'Multiply');
      } }, '× Multiply')),
    el('div', { class: 'bal-pop-row' },
      el('button', { class: 'btn small ghost', onclick: () => bulk((x, k) => vanillaValue(name, k, col), 'Reset to vanilla') }, 'Reset to vanilla')));
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(window.innerWidth - pop.offsetWidth - 10, Math.max(10, r.left)) + 'px';
  pop.style.top = (r.bottom + 4) + 'px';
  value.focus();
}

/* ------------------------------------------------------------------ row card */

function openRow(spec, key, redraw) {
  const name = spec.name;
  const t = B.t[name];
  const added = !!addedRow(edoc(name), name, key);
  if (!hasBase(name, key) && !added) { toast('No such row: ' + key); location.hash = '#/table/' + spec.route; return; }
  closeRow();
  const close = () => { closeRow(); history.replaceState(null, '', '#/table/' + spec.route); };
  const icon = iconOf(name, key);
  const removed = isRemoved(edoc(name), name, key);
  const body = el('div', { class: 'bal-card-body' });

  const draw = () => {
    body.replaceChildren();
    for (const g of allGroups(name)) {
      const box = el('div', { class: 'bal-card-group' }, el('h3', { text: g.label }));
      for (const c of g.cols) {
        const v = valueOf(name, key, c);
        const van = vanillaValue(name, key, c);
        const s = cellState(name, key, c);
        const input = el('input', { type: 'text', value: v, spellcheck: 'false' });
        input.addEventListener('change', () => { setValue(name, key, c, input.value); draw(); redraw(); });
        const changed = v !== van && hasBase(name, key);
        box.append(el('label', { class: 'bal-field' + (s ? ' ' + s : '') },
          el('span', { class: 'bal-field-name', text: c.replace(/_/g, ' '), title: c + (hasBase(name, key) ? `\nin the game: ${van || '(empty)'}` : '') }),
          input,
          el('span', { class: 'bal-field-reset' },
            changed ? el('button', { class: 'linkish', title: 'back to the game: ' + (van || '(empty)'), onclick: () => { resetCell(name, key, c); draw(); redraw(); } }, 'game: ' + (van || '—')) : null)));
      }
      body.append(box);
    }
  };
  draw();

  const actions = el('div', { class: 'bal-card-actions' },
    el('button', { class: 'btn small', onclick: () => duplicateRow(spec, key, redraw) }, 'Duplicate'),
    removed
      ? el('button', { class: 'btn small', onclick: () => { restoreRow(name, key); closeRow(); redraw(); openRow(spec, key, redraw); } }, 'Restore')
      : el('button', { class: 'btn small danger', onclick: () => { deleteRow(name, key); close(); redraw(); } }, 'Delete'),
    hasBase(name, key) ? el('button', { class: 'btn small ghost', onclick: () => { resetRow(name, key); draw(); redraw(); } }, 'Reset row to vanilla') : null);

  let pic = null;
  if (icon && (icon.t || icon.i)) {
    const w = icon.t ? icon.tw : icon.w, h = icon.t ? icon.th : icon.h;
    const s = w && h ? fitScale(w, h, 220, 110) : 1;
    pic = el('img', { src: icon.t || icon.i, alt: '', class: s >= 1 ? 'px' : 'sm', width: w ? Math.round(w * s) : null, height: h ? Math.round(h * s) : null });
  }
  const card = el('aside', { id: 'bal-card', class: 'bal-card' },
    el('div', { class: 'bal-card-head' },
      pic,
      el('div', { class: 'bal-card-title' }, el('h2', { text: key }),
        rowName(name, key) && !added ? el('div', { class: 'bal-game-name', text: rowName(name, key) }) : null,
        el('span', { class: 'hint', text: added ? 'new row, not in the game' : removed ? 'removed from the game' : spec.title })),
      el('button', { class: 'btn ghost', onclick: close }, 'Close')),
    actions, body);
  document.body.append(card);
  card.addEventListener('keydown', (e) => { if (e.key === 'Escape') close(); });
}

function closeRow() {
  const c = $('#bal-card');
  if (c) c.remove();
}

function resetRow(name, key) {
  const t = B.t[name];
  const cols = t.header.filter((c, i) => c && i > 0).concat(extraColumns(name));
  for (const c of cols) resetCell(name, key, c);
}

function deleteRow(name, key) {
  const td = tdoc(edoc(name), name, true);
  const i = td.rows.findIndex((r) => r.key === key);
  if (i >= 0) td.rows.splice(i, 1);
  else if (!td.removed.includes(key)) td.removed.push(key);
  balanceSave();
}

function restoreRow(name, key) {
  const td = tdoc(edoc(name), name, true);
  td.removed = td.removed.filter((k) => k !== key);
  balanceSave();
}

function duplicateRow(spec, key, redraw) {
  const name = spec.name;
  const t = B.t[name];
  let base = key + ' Copy';
  let n = 2;
  while (t.index.has(base) || addedRow(edoc(name), name, base) || addedRow(B.doc, name, base)) base = key + ' Copy ' + n++;
  const newKey = (window.prompt(`Key of the new ${spec.noun} (first column, must be unique):`, base) || '').trim();
  if (!newKey) return;
  if (t.index.has(newKey) || addedRow(edoc(name), name, newKey) || addedRow(B.doc, name, newKey)) { toast('That key is taken'); return; }
  const cells = {};
  const cols = t.header.filter((c, i) => c && i > 0).concat(extraColumns(name));
  for (const c of cols) { const v = valueOf(name, key, c); if (v !== '') cells[c] = v; }
  tdoc(edoc(name), name, true).rows.push({ key: newKey, after: key, cells });
  balanceSave();
  redraw();
  location.hash = '#/t/' + spec.route + '/' + encodeURIComponent(newKey);
}
