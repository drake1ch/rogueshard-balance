'use strict';

/* Rogueshard balance editor: loot and skills of enemies, and the app shell.
 *
 * Data comes from app/data/*.json, extracted from the game itself. Edits live in
 * output/balance_overrides.gml — JSON despite the name, since that is the only
 * extension ModShardLauncher packs; loot and skills are its "enemies" section. It
 * holds ONLY the enemies that were actually changed, so a game update is never
 * overwritten by a stale copy of it.
 */

const S = {
  enemies: [],
  byId: new Map(),
  items: [],
  itemById: new Map(),
  equipment: { slots: [], named: [] },
  meta: {},
  doc: { version: 1, enemies: {} },
  presets: [],
  orphans: [],
  unpatchable: new Map(),
  skills: { active: [], passive: [] },
};

/* ------------------------------------------------------------------ utils */

const $ = (sel, root = document) => root.querySelector(sel);

function el(tag, props, ...kids) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(props || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'html') node.innerHTML = v;
    else if (k.startsWith('on')) node.addEventListener(k.slice(2), v);
    else if (v === true) node.setAttribute(k, '');
    else node.setAttribute(k, v);
  }
  for (const kid of kids.flat()) {
    if (kid === null || kid === undefined || kid === false) continue;
    node.append(kid.nodeType ? kid : document.createTextNode(String(kid)));
  }
  return node;
}

const clone = (v) => JSON.parse(JSON.stringify(v));

function toast(message) {
  const t = $('#toast');
  t.textContent = message;
  t.hidden = false;
  clearTimeout(toast._timer);
  toast._timer = setTimeout(() => { t.hidden = true; }, 2200);
}

/* ------------------------------------------------------------- persistence */

function markSaving(text, cls) {
  const s = $('#saveState');
  s.textContent = text;
  s.className = 'save-state' + (cls ? ' ' + cls : '');
}

// Loot and skills are the "enemies" section of the balance document (balance.js):
// one file, output/balance_overrides.gml, saved as a whole.
function save() {
  balanceSave();
}

async function flush() {
  await balanceFlush();
}

async function savePresets() {
  try {
    await fetch('/api/presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ presets: S.presets }, null, 1),
    });
  } catch (err) { console.error(err); }
}

/* ------------------------------------------------------------------- model */

// Whose loot and skills the page edits: the normal game's (`enemies`) or, with the
// Normal / Dungeons switch on Dungeons, the mode's (`dungeon_crawl.enemies`). The mode's
// base is the normal game with the mod's edits: a section the mode did not edit reads
// through to the normal game's, then to vanilla.
const enemiesDoc = () => (B.mode === 'dc' ? B.doc.dungeon_crawl.enemies : B.doc.enemies);
const baseRows = (id) => {
  const normal = B.mode === 'dc' ? B.doc.enemies[id] : null;
  return normal && normal.rows ? normal.rows : (S.byId.get(id).loot.rows || []);
};
const baseSkills = (id) => {
  const normal = B.mode === 'dc' ? B.doc.enemies[id] : null;
  return normal && normal.skills ? normal.skills : (S.byId.get(id).skills.list || []);
};

// The rows shown for an enemy: the edited set if there is one, else the base.
function rowsOf(id) {
  const edited = enemiesDoc()[id];
  return edited && edited.rows ? edited.rows : baseRows(id);
}

const isChanged = (id) => Object.prototype.hasOwnProperty.call(enemiesDoc(), id);

// The enemy's entry in the document, created empty on first touch.
//
// Empty on purpose: each section is copied out of the game only when someone
// actually edits it. Materialising both at once would mean that changing a skill
// also pins the loot to a snapshot of today's vanilla, and the next game update's
// drop changes for that enemy would be silently overwritten.
function draft(id) {
  const doc = enemiesDoc();
  if (!doc[id]) doc[id] = {};
  return doc[id];
}

function draftRows(id) {
  const entry = draft(id);
  if (!entry.rows) entry.rows = clone(baseRows(id));
  return entry.rows;
}

function revert(id) {
  delete enemiesDoc()[id];
  save();
}

function newRow(kind) {
  const base = {
    kind, chance: 100, chanceMode: 'flat', condition: '',
    items: [], countMin: 1, countMax: 1, goldMin: 0, goldMax: 0,
    weaponMode: 'random', weaponName: '', weaponTypes: [],
    tierMin: 1, tierMax: 2, materials: [], tags: [],
    quality: 0, durMin: 0, durMax: 0,
    goldLooseMin: 0, goldLooseMax: 0, gml: '', special: '',
  };
  if (kind === 'gold') { base.goldLooseMin = 10; base.goldLooseMax = 25; }
  if (kind === 'weapon') { base.weaponTypes = ['sword']; base.durMin = 30; base.durMax = 60; }
  return base;
}

/* -------------------------------------------------------------- item names */

function itemName(objectId) {
  const it = S.itemById.get(objectId);
  return it ? (it.name.en || it.name.ru || objectId) : objectId;
}

function itemIcon(objectId) {
  const it = S.itemById.get(objectId);
  return it && it.icon ? it.icon : null;
}

function iconNode(src, alt, cls) {
  return src ? el('img', { src, alt: alt || '', loading: 'lazy' })
             : el('span', { class: cls || 'noimg', text: '?' });
}

/* ------------------------------------------------------------------ router */

function route() {
  const hash = location.hash || '#/';
  setActiveTab(hash);
  for (const id of ['bal-card', 'bal-pop', 'bal-preview', 'gc-tip']) { const n = document.getElementById(id); if (n) n.remove(); }
  if (typeof R !== 'undefined') R.redrawers.clear();
  window.rerenderMob = null;
  // Old links to an enemy's loot page lead to its mob page now.
  const m = hash.match(/^#\/enemy\/(.+)$/);
  if (m) {
    const e = S.byId.get(decodeURIComponent(m[1]));
    location.replace('#/t/mobs' + (e ? '/' + encodeURIComponent(e.key) : ''));
    return;
  }
  // Mobs, weapons, armour (cards.js), the tables and the rooms (balance.js, rooms.js).
  if (window.balanceRoute && window.balanceRoute(hash)) return;
  location.replace('#/t/mobs');
}

window.addEventListener('hashchange', route);

function setActiveTab(hash) {
  const m = hash.match(/^#\/(?:t|table)\/([a-z]+)/);
  const tab0 = m ? m[1] : hash.startsWith('#/rooms') ? 'rooms' : hash.startsWith('#/traders') ? 'traders' : 'mobs';
  const tab = (window.TAB_OF || {})[tab0] || tab0;
  for (const a of document.querySelectorAll('#tabs a')) a.classList.toggle('on', a.dataset.tab === tab);
}

/* ------------------------------------------------------------------ roster */

// The wiki groups enemies the way the game's own mob table does: by what they
// are. `type` is that column, so the grouping needs no table of our own.
const GROUP_LABEL = {
  human: 'Humans',
  undead: 'Undead',
  // The game files call the Proselytes "vampire"; nothing in the game does.
  vampire: 'Proselytes',
  beast: 'Beasts',
  spawner: 'Spawners',
  arachnid: 'Arachnids',
  monster: 'Monsters',
  demon: 'Demons',
  plant: 'Plants',
  construct: 'Constructs',
  insect: 'Insects',
  elf: 'Elves',
  dwarf: 'Dwarves',
};

// Wraiths and ghosts are their own `type` in the files, but they are undead
// everywhere it matters — the wiki puts them in that table too.
const GROUP_MERGE = { spectre: 'undead', spirit: 'undead' };

const groupOf = (e) => GROUP_MERGE[e.type] || e.type || '';

const groupTitle = (t) => GROUP_LABEL[t] || (t ? t[0].toUpperCase() + t.slice(1) : 'Other');

// The game reuses one display name across variants — five Marauders differing only
// in what they carry. Add what tells them apart, and only where it is needed: the
// weapon first, and the object's own name when even that is shared.
const nameCount = new Map();
const nameWeaponCount = new Map();
const sameNameIds = new Map();

const bump = (map, key) => map.set(key, (map.get(key) || 0) + 1);

// o_bandit_goon_club and o_bandit_goon_flail differ in one word. Show that word,
// not the whole object name — the rest is the same for everything on the card.
function tail(e, key) {
  const ids = sameNameIds.get(key) || [e.id];
  const parts = ids.map((id) => id.split('_'));
  let common = 0;
  while (parts.every((p) => p[common] === parts[0][common]) && common < parts[0].length - 1) common++;
  return e.id.split('_').slice(common).join('_');
}

function cardName(e) {
  if (nameCount.get(e.name.en) === 1) return e.name.en;
  const key = e.name.en + '|' + e.weapon;
  if (!e.weapon) return `${e.name.en} · ${tail(e, key)}`;
  if (nameWeaponCount.get(key) === 1) return `${e.name.en} (${e.weapon})`;
  return `${e.name.en} (${e.weapon}) · ${tail(e, key)}`;
}

const ROMAN = { 1: 'I', 2: 'II', 3: 'III', 4: 'IV', 5: 'V', 6: 'VI', 7: 'VII' };


/* ------------------------------------------------------------- enemy page */

// The loot of one enemy object, as a panel of the mob's page (cards.js). Skills are
// in the mob's card there.
function lootPanel(id) {
  const e = S.byId.get(id);
  const box = el('div', { class: 'loot-panel' });

  box.append(el('div', { class: 'loot-head' },
    el('h2', { class: 'section-head', text: 'Loot' }),
    el('span', { class: 'hint mono', text: e.id }),
    el('div', { class: 'hero-actions' },
      el('button', { class: 'btn small', onclick: () => openPresets(id) }, 'Presets'),
      el('button', {
        class: 'btn small danger', disabled: !isChanged(id),
        onclick: () => {
          if (!confirm('Reset this enemy\'s loot and skills to vanilla? Every change to them is lost.')) return;
          revert(id);
          renderEnemy(id);
          toast('Vanilla loot and skills restored');
        },
      }, 'Reset loot & skills'))));

  if (isChanged(id)) {
    box.append(el('div', { class: 'notice' },
      'Edited — this is what goes into the mod. "Reset loot & skills" puts it all back.'));
  }
  if (!e.loot.clean) {
    box.append(el('div', { class: 'notice' },
      'The original script has rows with real logic in them (conditions, repeats, quests). '
      + 'They are shown as they are and go into the mod unchanged.'));
  }
  if (e.vanillaEmpty && !isChanged(id)) {
    box.append(el('div', { class: 'notice' },
      'This enemy drops nothing in the game. Add rows and it will.'));
  }

  // Some Create events cannot be rebuilt by the launcher even untouched, so a
  // patch here would only break the mod build. Show the loot, forbid the edit.
  const locked = S.unpatchable.has(id);
  if (locked) {
    box.append(el('div', { class: 'notice locked' },
      'This enemy cannot be edited: ModShardLauncher cannot rebuild its '
      + 'event even unchanged — it declares functions of its own. The loot is '
      + 'shown for reference only.'));
  }

  const rows = el('div', { class: 'rows' + (locked ? ' locked' : '') });
  box.append(rows);
  if (!locked) {
    box.append(el('div', { class: 'addbar' },
      el('button', { class: 'btn primary', onclick: () => addRow(id, 'item') }, '+ Item'),
      el('button', { class: 'btn', onclick: () => addRow(id, 'weapon') }, '+ Equipment'),
      el('button', { class: 'btn', onclick: () => addRow(id, 'gold') }, '+ Coins')));
  }
  drawRows(id, rows);
  return box;
}

// Redraws the mob page on screen after a structural loot change.
function renderEnemy() {
  if (window.rerenderMob) window.rerenderMob();
}

/* ------------------------------------------------------------------ skills */

// The skills an enemy gets in its Create event. Same shape as the loot rows: the
// vanilla list until someone touches it, then a copy that belongs to the document.
function skillsOf(id) {
  const edited = enemiesDoc()[id];
  if (edited && edited.skills) return edited.skills;
  return baseSkills(id);
}

function draftSkills(id) {
  const entry = draft(id);
  if (!entry.skills) entry.skills = clone(baseSkills(id));
  return entry.skills;
}

// An entry nobody ended up editing — every section reverted — is not a change.
function pruneEmpty(id) {
  const entry = enemiesDoc()[id];
  if (entry && Object.keys(entry).length === 0) delete enemiesDoc()[id];
}

function skillInfo(entry) {
  const list = entry.kind === 'passive' ? S.skills.passive : S.skills.active;
  return list.find((x) => x.id === entry.id)
      || { id: entry.id, name: { en: entry.id, ru: entry.id }, icon: null };
}

function drawSkills(id, container, locked) {
  const e = S.byId.get(id);
  container.replaceChildren();

  // Declared inside a condition, so which of them the enemy actually gets depends
  // on that condition. Rewriting the list would throw the condition away.
  const frozen = locked || !e.skills.editable;
  if (!e.skills.editable) {
    container.append(el('div', { class: 'notice locked' },
      'This enemy’s skills cannot be edited: ' + e.skills.why
      + '. Shown for reference only.'));
  }

  const skills = skillsOf(id);
  const redraw = () => { save(); drawSkills(id, container, locked); };

  if (!skills.length) {
    container.append(el('div', { class: 'empty-state', text: 'No skills.' }));
  }

  const chips = el('div', { class: 'chips' + (frozen ? ' locked' : '') });
  skills.forEach((entry, i) => {
    const info = skillInfo(entry);
    chips.append(el('span', { class: 'chip skill ' + entry.kind, title: entry.id },
      iconNode(info.icon, info.name.en),
      el('span', { class: 'chip-name', text: info.name.en }),
      el('button', {
        class: 'chip-x', title: 'Remove skill',
        onclick: () => { draftSkills(id).splice(i, 1); redraw(); },
      }, '✕')));
  });
  container.append(chips);

  if (frozen) return;

  container.append(el('div', { class: 'addbar' },
    el('button', {
      class: 'btn primary',
      onclick: () => openSkillPicker('active', (picked) => {
        draftSkills(id).push({ kind: 'active', id: picked, set: 0 });
        redraw();
      }),
    }, '+ Active'),
    el('button', {
      class: 'btn',
      onclick: () => openSkillPicker('passive', (picked) => {
        draftSkills(id).push({ kind: 'passive', id: picked, set: 0 });
        redraw();
      }),
    }, '+ Passive')));
}

function addRow(id, kind) {
  draftRows(id).push(newRow(kind));
  save();
  renderEnemy(id);
}

function drawRows(id, container) {
  const rows = rowsOf(id);
  container.replaceChildren();

  if (!rows.length) {
    container.append(el('div', { class: 'empty-state', text: 'No rows yet — add them with the buttons below.' }));
    return;
  }

  // A structural change (adding, removing, reordering) redraws the whole list;
  // typing in a number field does not, so the caret stays where it was.
  const redraw = () => { save(); drawRows(id, container); };
  const touch = () => save();

  // Every edit goes through draft(id) first. Writing to rowsOf(id) directly would
  // land on the shared vanilla data for an enemy nobody has touched yet — changing
  // what the editor thinks vanilla is, and leaving the enemy marked unchanged.
  const mut = () => draftRows(id);

  rows.forEach((row, index) => {
    container.append(renderRow(id, row, index, rows.length, mut, redraw, touch));
  });
}

function renderRow(id, row, index, total, mut, redraw, touch) {
  const main = el('div', { class: 'row-main' });

  const side = el('div', { class: 'row-side' },
    el('button', {
      class: 'btn ghost small', title: 'Duplicate row',
      onclick: () => { mut().splice(index + 1, 0, clone(row)); redraw(); },
    }, '⧉'),
    el('button', {
      class: 'btn ghost small', title: 'Up', disabled: index === 0,
      onclick: () => { const r = mut(); r.splice(index - 1, 0, r.splice(index, 1)[0]); redraw(); },
    }, '↑'),
    el('button', {
      class: 'btn ghost small', title: 'Down', disabled: index === total - 1,
      onclick: () => { const r = mut(); r.splice(index + 1, 0, r.splice(index, 1)[0]); redraw(); },
    }, '↓'),
    el('button', {
      class: 'btn ghost small danger', title: 'Remove row',
      onclick: () => { mut().splice(index, 1); redraw(); },
    }, '✕'));

  const own = () => mut()[index];

  if (row.kind === 'raw') {
    main.append(
      el('div', {}, el('span', { class: 'row-kind raw', text: 'custom logic' })),
      el('pre', { class: 'rawcode', text: row.gml }),
      el('div', { class: 'hint', text: 'The editor does not parse this construct and carries it into the mod verbatim.' }));
    return el('div', { class: 'row raw' }, main, side);
  }

  const label = { item: 'item', weapon: 'equipment', gold: 'coins' }[row.kind] || row.kind;
  main.append(el('div', {}, el('span', { class: 'row-kind ' + row.kind, text: label })));

  if (row.kind === 'item') main.append(itemControls(id, row, index, redraw, touch, own));
  if (row.kind === 'weapon') main.append(weaponControls(id, row, index, redraw, touch, own));
  if (row.kind === 'gold') main.append(goldControls(row, touch, own));

  main.append(chanceControls(row, redraw, touch, own));

  return el('div', { class: 'row' }, main, side);
}

/* ---- per-kind controls ---- */

function itemControls(id, row, index, redraw, touch, own) {
  const box = el('div', { class: 'row-block' });

  if (row.special === 'scroll') {
    box.append(el('div', { class: 'chips' },
      el('span', { class: 'chip' }, el('span', { class: 'noimg', text: '✎' }), el('span', { class: 'chip-name', text: 'Random scroll' }))));
  } else {
    const chips = el('div', { class: 'chips' });
    row.items.forEach((objId, i) => {
      chips.append(el('span', { class: 'chip', title: objId },
        iconNode(itemIcon(objId), itemName(objId)),
        el('span', { class: 'chip-name', text: itemName(objId) }),
        el('button', {
          class: 'chip-x', title: 'Remove from row',
          onclick: () => { own().items.splice(i, 1); redraw(); },
        }, '✕')));
    });
    chips.append(el('button', {
      class: 'chip add',
      onclick: () => openPicker((picked) => {
        const r = own();
        if (!r.items.includes(picked)) r.items.push(picked);
        redraw();
      }),
    }, row.items.length ? '+ another option' : '+ pick item'));
    box.append(chips);

    if (row.items.length > 1) {
      box.append(el('div', { class: 'hint', text: 'Exactly one of these drops, picked at random.' }));
    }
  }

  const fields = el('div', { class: 'fields' },
    field('count', numberPair(row, 'countMin', 'countMax', touch, own, 1)));

  if (showPurseField(row)) {
    fields.append(field('coins inside', numberPair(row, 'goldMin', 'goldMax', touch, own, 0)));
  }
  box.append(fields);

  if (row.goldMin > 0 || row.goldMax > 0) {
    box.append(el('div', { class: 'hint', text: 'A purse item: the coins sit inside it.' }));
  }
  return box;
}

function weaponControls(id, row, index, redraw, touch, own) {
  const box = el('div', { class: 'row-block' });

  const mode = el('select', {
    onchange: (ev) => { own().weaponMode = ev.target.value; redraw(); },
  },
    el('option', { value: 'random', selected: row.weaponMode === 'random' }, 'random by tier'),
    el('option', { value: 'named', selected: row.weaponMode === 'named' }, 'specific item'));

  const quality = el('select', {
    onchange: (ev) => { own().quality = Number(ev.target.value); touch(); },
  },
    el('option', { value: 0, selected: !row.quality }, 'as in game'),
    QUALITY_CHOICES.concat(
      // ...plus whatever the row already carries, even if it is no longer offered.
      QUALITY_CHOICES.includes(row.quality) || !row.quality ? [] : [row.quality],
    ).map((q) => el('option', { value: q, selected: row.quality === q }, QUALITY[q])));

  const durability = field('durability', numberPair(row, 'durMin', 'durMax', touch, own, 0));

  if (row.weaponMode === 'named') {
    box.append(el('div', { class: 'fields' },
      field('mode', mode),
      field('item', el('input', {
        type: 'text', list: 'namedItems', value: row.weaponName, style: 'min-width:260px',
        onchange: (ev) => { own().weaponName = ev.target.value; touch(); },
      }))));

    if (row.weaponTypes.length) {
      box.append(el('div', { class: 'hint', text: 'Other options: ' + row.weaponTypes.join(', ') }));
    }
    box.append(el('div', { class: 'fields' }, field('quality', quality), durability));
  } else {
    box.append(el('div', { class: 'fields' }, field('mode', mode)));

    box.append(chipPicker(row.weaponTypes, S.equipment.slots.map((x) => x.id), '+ type…',
                          (list) => { own().weaponTypes = list; }, redraw,
                          S.equipment.slots));
    if (row.weaponTypes.length > 1) {
      box.append(el('div', { class: 'hint', text: 'The type is picked at random from those listed.' }));
    }

    box.append(el('div', { class: 'fields' },
      field('tier', numberPair(row, 'tierMin', 'tierMax', touch, own, 1)),
      field('quality', quality),
      durability));

    box.append(el('div', { class: 'fields' },
      field('material', chipPicker(row.materials, S.equipment.materials || [], '+ any',
                                    (list) => { own().materials = list; }, redraw)),
      field('tags', chipPicker(row.tags, S.equipment.tags || [], '+ any',
                                (list) => { own().tags = list; }, redraw))));

    if (row.tags.length) {
      box.append(el('div', { class: 'hint',
        text: 'Tags are a whitelist: an item qualifies only if every tag it carries is listed here.' }));
    }
  }

  if (!row.durMin && !row.durMax) {
    box.append(el('div', { class: 'hint', text: 'Durability 0–0 — leave it to the game.' }));
  }
  return box;
}

// scr_weapon_generation names these itself: Common, Uncommon, Rare, Epic, Curse,
// Unique, Treasure. There is no "legendary" tier in the game.
//
// Only three are offered. Rare and Epic are unreachable in scr_weapon_generation,
// and Unique and Treasure are not roll qualities at all but specific items, which
// belong in the item field instead. All seven stay in the map: a document saved
// earlier may still carry one, and it should read as itself rather than blank.
const QUALITY = {
  1: 'Common', 2: 'Uncommon', 3: 'Rare', 4: 'Epic',
  5: 'Curse', 6: 'Unique', 7: 'Treasure',
};

const QUALITY_CHOICES = [1, 2, 5];

// A list of values chosen from a fixed vocabulary: weapon slots, materials, tags.
// Empty means no restriction, which is what the game's "all" does.
function chipPicker(current, vocabulary, addLabel, commit, redraw, counted) {
  const box = el('span', { class: 'chips' });

  current.forEach((value, i) => {
    box.append(el('span', { class: 'chip' },
      el('span', { class: 'chip-name', text: value }),
      el('button', {
        class: 'chip-x', title: 'Remove',
        onclick: () => { commit(current.filter((_, j) => j !== i)); redraw(); },
      }, '✕')));
  });

  const remaining = vocabulary.filter((v) => !current.includes(v));
  if (remaining.length) {
    box.append(el('select', {
      onchange: (ev) => {
        if (!ev.target.value) return;
        commit([...current, ev.target.value]);
        redraw();
      },
    }, el('option', { value: '' }, addLabel),
       remaining.map((v) => {
         const n = counted && counted.find((c) => c.id === v);
         return el('option', { value: v }, n ? `${v} (${n.count})` : v);
       })));
  }
  return box;
}

function goldControls(row, touch, own) {
  return el('div', { class: 'fields' },
    field('coins', numberPair(row, 'goldLooseMin', 'goldLooseMax', touch, own, 0)));
}

// Поля, которые имеют смысл не в каждой строке.
//
// o_loot_moneybag — единственный кошель в игре: монеты лежат внутри предмета, а не
// рядом. У всего остального "coins inside" — мёртвое поле.
const PURSE = 'o_loot_moneybag';
const hasPurse = (row) => (row.items || []).some((id) => id === PURSE);

// Множитель по прочности брони и условие "только с перком Ремонт снаряжения" — это
// механика починки: игра роняет обломки с брони противника тем чаще, чем целее была
// броня. Для монет, снаряжения и обычных предметов оба поля ничего не значат.
const isRepairRow = (row) => row.kind === 'item'
  && (row.items || []).some((id) => String(id).includes('_fragment_'));

// Скрываем только то, что стоит по умолчанию. Если в строке уже лежит непустое
// значение — показываем, иначе оно осталось бы включённым и невидимым, а в мод
// ушло бы молча.
const showRepairFields = (row) => isRepairRow(row)
  || row.chanceMode === 'armor' || !!row.condition;

const showPurseField = (row) => hasPurse(row) || row.goldMin > 0 || row.goldMax > 0;

function chanceControls(row, redraw, touch, own) {
  const chance = el('input', {
    type: 'number', min: 0, max: 100, step: 0.5, value: round(row.chance),
    onchange: (ev) => { own().chance = clampNum(ev.target.value, 0, 100); touch(); },
  });

  const fields = el('div', { class: 'fields' },
    field('chance', chance, el('span', { class: 'unit', text: '%' })));

  if (showRepairFields(row)) {
    fields.append(
      el('label', { class: 'check' },
        el('input', {
          type: 'checkbox', checked: row.chanceMode === 'armor',
          onchange: (ev) => { own().chanceMode = ev.target.checked ? 'armor' : 'flat'; redraw(); },
        }), '× armour durability'),
      field('condition', el('select', {
        onchange: (ev) => { own().condition = ev.target.value; touch(); },
      },
        el('option', { value: '', selected: !row.condition }, 'always'),
        el('option', { value: 'self_repair', selected: row.condition === 'self_repair' },
          'only with the Equipment Repair perk'))));
  }

  if (row.chanceMode === 'armor') {
    fields.append(el('span', { class: 'hint', text: 'Result = chance × the armour durability the enemy has left.' }));
  }
  return fields;
}

/* ---- small field helpers ---- */

function field(label, ...controls) {
  return el('span', { class: 'field' }, el('label', { text: label }), ...controls);
}

function numberPair(row, minKey, maxKey, touch, own, floor) {
  const min = el('input', {
    type: 'number', min: floor, step: 1, value: row[minKey],
    onchange: (ev) => {
      const r = own();
      r[minKey] = clampNum(ev.target.value, floor, 1e6);
      if (r[maxKey] < r[minKey]) { r[maxKey] = r[minKey]; max.value = r[maxKey]; }
      touch();
    },
  });
  const max = el('input', {
    type: 'number', min: floor, step: 1, value: row[maxKey],
    onchange: (ev) => {
      const r = own();
      r[maxKey] = clampNum(ev.target.value, floor, 1e6);
      if (r[maxKey] < r[minKey]) { r[minKey] = r[maxKey]; min.value = r[minKey]; }
      touch();
    },
  });
  return el('span', { class: 'field' }, min, el('span', { class: 'dash', text: '–' }), max);
}

const clampNum = (v, lo, hi) => Math.min(hi, Math.max(lo, Number(v) || 0));
const round = (v) => Math.round(v * 100) / 100;

/* ------------------------------------------------------------------ picker */

let pickerHandler = null;
let pickerCat = '';
// The same dialog serves items and skills; only the vocabulary differs.
let pickerKind = 'item';

// The game's own item categories, which are English and terse.
const CAT_LABEL = {
  food: 'Food', fruit: 'Fruit', dish: 'Dishes', pastry: 'Pastry', berry: 'Berries',
  beverage: 'Beverages', alcohol: 'Alcohol', drug: 'Drugs', medicine: 'Medicine',
  valuable: 'Valuables', gem: 'Gems', treasure: 'Treasure', currency: 'Currency',
  book: 'Books', scroll: 'Scrolls', recipe: 'Recipes', schematic: 'Schematics',
  ingredient: 'Ingredients', herb: 'Herbs', material: 'Materials', resource: 'Resources',
  mushroom: 'Mushrooms', ammo: 'Ammo', bag: 'Bags', backpack: 'Backpacks',
  tool: 'Tools', upgrade: 'Upgrades', trophy: 'Trophies', junk: 'Junk',
  decoration: 'Decorations', commodity: 'Commodities', additive: 'Additives',
  quest: 'Quest', flag: 'Flags', other: 'Other',
};

const catLabel = (c) => CAT_LABEL[c] || c;

function openPicker(onPick) {
  pickerKind = 'item';
  openPickerWith(onPick, 'Find an item…');
}

// kind: "active" | "passive"
function openSkillPicker(kind, onPick) {
  pickerKind = kind;
  openPickerWith(onPick, kind === 'passive' ? 'Find a passive…' : 'Find a skill…');
}

function openPickerWith(onPick, placeholder) {
  pickerHandler = onPick;
  pickerCat = '';
  $('#pickerSearch').value = '';
  $('#pickerSearch').placeholder = placeholder;
  drawPickerCats();
  drawPicker();
  $('#picker').hidden = false;
  $('#pickerSearch').focus();
}

// What the dialog is currently offering, and how each entry is grouped.
function pickerSource() {
  // Both skill kinds group by branch. Passives used to be one lump because the
  // extractor gave them all the same branch; now they carry the tree's own, so the
  // filter chips work the same on either side.
  if (pickerKind === 'active') return { all: S.skills.active, group: (x) => x.branch || 'other' };
  if (pickerKind === 'passive') return { all: S.skills.passive, group: (x) => x.branch || 'other' };
  return { all: S.items, group: (x) => x.cat || 'other', label: catLabel };
}

function closePicker() {
  $('#picker').hidden = true;
  pickerHandler = null;
}

function drawPickerCats() {
  const src = pickerSource();
  const counts = new Map();
  for (const x of src.all) {
    const c = src.group(x);
    counts.set(c, (counts.get(c) || 0) + 1);
  }
  const cats = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const label = src.label || ((c) => c);

  // replaceChildren is the DOM's own, not el() — it stringifies an array instead
  // of flattening it, so the buttons have to be spread.
  $('#pickerCats').replaceChildren(
    el('button', {
      class: 'cat' + (pickerCat === '' ? ' on' : ''),
      onclick: () => { pickerCat = ''; drawPickerCats(); drawPicker(); },
    }, `all (${src.all.length})`),
    ...cats.map(([c, n]) => el('button', {
      class: 'cat' + (pickerCat === c ? ' on' : ''),
      onclick: () => { pickerCat = c; drawPickerCats(); drawPicker(); },
    }, `${label(c)} (${n})`)));
}

function drawPicker() {
  const needle = $('#pickerSearch').value.trim().toLowerCase();
  const grid = $('#pickerGrid');

  const src = pickerSource();
  const list = src.all.filter((x) => {
    if (pickerCat && src.group(x) !== pickerCat) return false;
    if (!needle) return true;
    return (x.name.en + ' ' + x.name.ru + ' ' + x.id).toLowerCase().includes(needle);
  });

  // Rendering 600+ tiles on every keystroke is wasteful and feels sluggish.
  const shown = list.slice(0, 400);

  grid.replaceChildren(...shown.map((x) => el('button', {
    class: 'pick', title: x.id,
    onclick: () => { if (pickerHandler) pickerHandler(x.id); closePicker(); },
  },
    iconNode(x.icon, x.name.en),
    el('span', { class: 'pick-text' },
      el('div', { class: 'pick-name', text: x.name.en }),
      el('div', { class: 'pick-sub', text: pickerSubtitle(x) })))));

  $('#pickerCount').textContent = shown.length < list.length
    ? `showing the first ${shown.length} of ${list.length} — narrow the search`
    : `${list.length} items`;
}

const pickerSubtitle = (x) => pickerKind === 'item'
  ? [x.subcat || x.cat, x.price ? x.price + '⛃' : ''].filter(Boolean).join(' · ')
  : (x.branch || '');

$('#pickerSearch').addEventListener('input', drawPicker);

/* ----------------------------------------------------------------- presets */

function openPresets(id) {
  const body = $('#presetBody');
  $('#presetTitle').textContent = 'Loot presets';

  // Shown first thing, before anything below can bail out. This used to sit at the
  // very bottom, past an early return taken when there were no presets yet — so on
  // the one state everybody starts in, the button did nothing at all.
  $('#presetModal').hidden = false;

  const rows = rowsOf(id);
  body.replaceChildren();

  body.append(el('div', { class: 'preset' },
    el('input', {
      type: 'text', id: 'presetName', class: 'preset-name',
      placeholder: 'Name for the new preset', value: '',
    }),
    el('button', {
      class: 'btn primary',
      onclick: () => {
        const name = $('#presetName').value.trim();
        if (!name) { toast('Enter a name'); return; }
        const existing = S.presets.findIndex((p) => p.name === name);
        const preset = { name, rows: clone(rows) };
        if (existing >= 0) S.presets[existing] = preset; else S.presets.push(preset);
        savePresets();
        openPresets(id);
        toast('Preset saved');
      },
    }, 'Save current')));

  if (!S.presets.length) {
    body.append(el('div', { class: 'empty-state',
      text: 'No presets yet. Save this enemy’s loot and you can '
          + 'apply it to any other enemy.' }));
  }

  for (const preset of S.presets) {
    body.append(el('div', { class: 'preset' },
      el('div', { class: 'preset-name' },
        el('div', { text: preset.name }),
        el('div', { class: 'preset-sub', text: preset.rows.length + ' rows' })),
      el('button', {
        class: 'btn small',
        onclick: () => {
          draft(id).rows = clone(preset.rows);
          save();
          $('#presetModal').hidden = true;
          renderEnemy(id);
          toast('Preset applied');
        },
      }, 'Replace'),
      el('button', {
        class: 'btn small',
        onclick: () => {
          draftRows(id).push(...clone(preset.rows));
          save();
          $('#presetModal').hidden = true;
          renderEnemy(id);
          toast('Preset added to the current loot');
        },
      }, 'Add'),
      el('button', {
        class: 'btn small danger',
        onclick: () => {
          if (!confirm(`Delete the preset "${preset.name}"?`)) return;
          S.presets = S.presets.filter((p) => p !== preset);
          savePresets();
          openPresets(id);
        },
      }, '✕')));
  }
}

/* -------------------------------------------------------------------- boot */

for (const modal of document.querySelectorAll('.modal')) {
  modal.addEventListener('click', (e) => {
    if (e.target === modal || e.target.hasAttribute('data-close')) {
      modal.hidden = true;
      if (modal.id === 'picker') pickerHandler = null;
    }
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  for (const modal of document.querySelectorAll('.modal')) modal.hidden = true;
  pickerHandler = null;
});

// Reveals the file that goes into the mod: output/balance_overrides.gml.
$('#revealBtn').addEventListener('click', async () => {
  await flush();
  await fetch('/api/reveal', { method: 'POST' });
});

async function boot() {
  const view = $('#view');
  view.append(el('div', { class: 'empty-state', text: 'Loading game data…' }));

  const get = async (path) => (await fetch(path, { cache: 'no-store' })).json();

  try {
    const [enemies, items, equipment, meta, , presets, blocked, skills] = await Promise.all([
      get('data/enemies.json'), get('data/items.json'), get('data/equipment.json'),
      get('data/meta.json'), balanceLoad(), get('/api/presets'),
      // Written by `compilecheck --all`; absent until someone runs it.
      get('data/unpatchable.json').catch(() => ({ unpatchable: [] })),
      get('data/skills.json').catch(() => ({ active: [], passive: [] })),
    ]);

    S.enemies = enemies.enemies || [];
    S.items = items.items || [];
    S.equipment = equipment || { slots: [], named: [] };
    S.meta = meta || {};
    S.doc = B.doc;

    // A loot file from before the merge: its enemies are the editor's latest loot
    // work, so they replace what the balance file carries, and the old file is retired.
    const legacy = await get('/api/legacy-loot').catch(() => null);
    if (legacy && legacy.enemies && typeof legacy.enemies === 'object') {
      B.doc.enemies = legacy.enemies;
      balanceSave();
      await balanceFlush();
      await fetch('/api/legacy-loot/retire', { method: 'POST' });
      toast('Loot moved from loot_overrides.gml into balance_overrides.gml');
    }
    S.presets = (presets && presets.presets) || [];
    for (const b of (blocked && blocked.unpatchable) || []) S.unpatchable.set(b.id, b.why);
    S.skills = skills && skills.active ? skills : { active: [], passive: [] };
    S.skills.active.sort((a, b) => a.name.en.localeCompare(b.name.en, 'en'));
    S.skills.passive.sort((a, b) => a.name.en.localeCompare(b.name.en, 'en'));

    for (const e of S.enemies) {
      S.byId.set(e.id, e);
      bump(nameCount, e.name.en);
      const key = e.name.en + '|' + e.weapon;
      bump(nameWeaponCount, key);
      if (!sameNameIds.has(key)) sameNameIds.set(key, []);
      sameNameIds.get(key).push(e.id);
    }
    for (const it of S.items) S.itemById.set(it.id, it);
    // The extractor emits them in object-name order, which reads as no order at all.
    S.items.sort((a, b) => a.name.en.localeCompare(b.name.en, 'en'));

    // Edits for enemies this build of the game does not have. Deleting them would
    // be silent data loss — someone's afternoon gone because the wrong game file
    // was read — so they stay in the document and get said out loud instead. The
    // mod refuses to build on them, which is the right place to notice.
    S.orphans = [...new Set([...Object.keys(B.doc.enemies), ...Object.keys(B.doc.dungeon_crawl.enemies)])].filter((id) => !S.byId.has(id));

    // The game's equipment table is marked up with heading rows like "// CLEAVERS".
    // They have no business in a field suggestion: none of them can be picked, and
    // they crowd the list with 66 entries out of 860.
    document.body.append(el('datalist', { id: 'namedItems' },
      (S.equipment.named || [])
        .filter((n) => !String(n).trim().startsWith('//'))
        .map((n) => el('option', { value: n }))));

    markSaving('ready');
    route();
  } catch (err) {
    view.replaceChildren(el('div', { class: 'empty-state' },
      el('p', { text: 'Could not load the game data.' }),
      el('p', { class: 'hint', text: String(err) }),
      el('p', { class: 'hint', text: 'Check that app/data is not empty — "Обновить данные из игры.bat" fills it.' })));
  }
}

// After every script of the page has run: boot reads the balance document through
// balance.js, which comes after this file.
window.addEventListener('DOMContentLoaded', boot);
