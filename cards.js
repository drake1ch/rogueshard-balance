'use strict';

/* Mobs, weapons and armour, shown the way the game shows them.
 *
 * A roster of pictures per tab, and a page per row with a card styled after the game's
 * own windows: the enemy window for mobs, the item tooltip for weapons and armour. The
 * names, descriptions and formatting rules come from the game (data/game_text.json):
 * which characteristic prints with "%", which one is bad when positive, the order of
 * the tooltip's groups. Every value on a card is a cell of the game's table and edits
 * go through balance.js, so the file the mod reads is the same as from the table view.
 *
 * A mob's page also carries its skills (in the card, as in the game) and its loot
 * (app.js), both kept per enemy object. Several objects can share one row of stats —
 * five horses, the chapel bandits — so the page lets you pick which one.
 */

const CARD_SPECS = {
  mobs: { route: 'mobs', name: 'table_mobs_stats', title: 'Mobs', noun: 'mob' },
  weapons: { route: 'weapons', name: 'table_weapons', title: 'Weapons', noun: 'weapon' },
  armor: { route: 'armor', name: 'table_armor', title: 'Armor', noun: 'armor piece' },
};

const C = { gt: null, layout: null, loading: null, lang: 'ru', view: {}, mobObj: {}, adding: null };
try { C.lang = localStorage.getItem('bal.lang') || 'ru'; } catch { /* default */ }

function cardsLoad() {
  if (C.loading) return C.loading;
  const optional = (path) => fetch(path, { cache: 'no-store' }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  C.loading = Promise.all([balanceLoad(), optional('data/game_text.json'), optional('data/gear_layout.json')])
    .then(([, gt, layout]) => { C.gt = normalizeGameText(gt); C.layout = layout && layout.groups ? layout : null; });
  return C.loading;
}

function normalizeGameText(gt) {
  gt = gt || {};
  for (const k of ['attr', 'equip', 'types', 'rarity', 'mobs', 'mobTypes', 'mobFactions', 'dangers', 'text', 'decimals']) gt[k] = gt[k] || {};
  gt.negative = new Set(gt.negative || []);
  gt.percent = new Set(gt.percent || []);
  gt.groups = gt.groups || [];
  return gt;
}

function withCards(render) {
  const view = $('#view');
  if (!C.gt) view.replaceChildren(el('div', { class: 'empty-state', text: 'Loading…' }));
  cardsLoad().then(render).catch((err) => {
    view.replaceChildren(el('div', { class: 'empty-state' },
      el('p', { text: 'Could not load the data.' }), el('p', { class: 'hint', text: String(err) })));
  });
}

/* ------------------------------------------------------------------ words */

const tr = (o, fallback) => (o && (o[C.lang] || o.en || o.ru)) || fallback || '';

// Words of this editor's own, for the few things the game has no text for.
const UI = {
  attack: { ru: 'Атака', en: 'Offense' },
  defense: { ru: 'Оборона', en: 'Defense' },
  damage: { ru: 'Урон', en: 'Damage' },
  effects: { ru: 'Шансы эффектов', en: 'Effect chances' },
  magic: { ru: 'Магия', en: 'Magic' },
  recovery: { ru: 'Восстановление', en: 'Recovery' },
  immunities: { ru: 'Иммунитеты', en: 'Immunities' },
  other: { ru: 'Прочее', en: 'Other' },
  protection: { ru: 'Защита', en: 'Protection' },
  tableFields: { ru: 'Поля таблицы, которых нет в окне игры', en: 'Table fields the game window does not show' },
  add: { ru: '+ Характеристика', en: '+ Characteristic' },
  removed: { ru: 'Удалено из игры', en: 'Removed from the game' },
  tier: { ru: 'Тир', en: 'Tier' },
};

// Columns that are a characteristic under another name.
const ALIAS = {
  Natural_Resistance: 'Nature_Resistance', Magical_Resistance: 'Magic_Resistance',
  Head_DEF: 'Head', Body_DEF: 'Body', Arms_DEF: 'Arms', Legs_DEF: 'Legs',
};

// Columns the game never names on screen. Translated only where the meaning is plain;
// the rest keep the column's own name.
const OWN = {
  'Total Damage': { ru: 'Общий урон', en: 'Total Damage' },
  Head_DEF: { ru: 'Голова', en: 'Head' }, Body_DEF: { ru: 'Торс', en: 'Torso' },
  Arms_DEF: { ru: 'Руки', en: 'Arms' }, Legs_DEF: { ru: 'Ноги', en: 'Legs' },
  Torso: { ru: 'Торс', en: 'Torso' }, Left_Leg: { ru: 'Левая нога', en: 'Left leg' }, Right_Leg: { ru: 'Правая нога', en: 'Right leg' },
  Left_Hand: { ru: 'Левая рука', en: 'Left arm' }, Right_Hand: { ru: 'Правая рука', en: 'Right arm' },
  Vitality: { ru: 'Телосложение', en: 'Vitality' },
  Tier: { ru: 'Тир', en: 'Tier' }, ID: { ru: 'Объект', en: 'Object' }, id: { ru: 'id', en: 'id' },
  type: { ru: 'Тип', en: 'Type' }, faction: { ru: 'Фракция', en: 'Faction' }, pattern: { ru: 'Поведение', en: 'Pattern' },
  category1: { ru: 'Категория', en: 'Category' }, category2: { ru: 'Категория 2', en: 'Category 2' },
  weapon: { ru: 'Оружие', en: 'Weapon' }, armor: { ru: 'Броня', en: 'Armor' }, size: { ru: 'Размер', en: 'Size' },
  matter: { ru: 'Материя', en: 'Matter' }, Morale: { ru: 'Мораль', en: 'Morale' },
  Bleeding_Immunity: { ru: 'Иммунитет к кровотечению', en: 'Bleeding immunity' },
  Move_Immunity: { ru: 'Иммунитет к перемещению', en: 'Move immunity' },
  Immob_Immunity: { ru: 'Иммунитет к обездвиживанию', en: 'Immobilization immunity' },
  Stagger_Immunity: { ru: 'Иммунитет к неустойчивости', en: 'Stagger immunity' },
  Control_Immunity: { ru: 'Иммунитет к контролю', en: 'Control immunity' },
  Effect_Immunity: { ru: 'Иммунитет к эффектам', en: 'Effect immunity' },
  canBlock: { ru: 'Может блокировать', en: 'Can block' }, canDisarm: { ru: 'Обезвреживает ловушки', en: 'Disarms traps' },
  canSwim: { ru: 'Умеет плавать', en: 'Can swim' }, night_vision: { ru: 'Ночное зрение', en: 'Night vision' },
  has_torch: { ru: 'С факелом', en: 'Has a torch' }, is_hostile: { ru: 'Враждебен', en: 'Hostile' },
  is_pyrophopic: { ru: 'Боится огня', en: 'Afraid of fire' },
  Trap_Awareness: { ru: 'Замечает ловушки', en: 'Trap awareness' }, Trap_Disarm_Chance: { ru: 'Шанс обезвредить ловушку', en: 'Trap disarm chance' },
  Slot: { ru: 'Слот', en: 'Slot' }, Subtype: { ru: 'Подтип', en: 'Subtype' }, rarity: { ru: 'Качество', en: 'Rarity' },
  Mat: { ru: 'Материал', en: 'Material' }, Price: { ru: 'Цена', en: 'Price' }, Markup: { ru: 'Наценка', en: 'Markup' },
  MaxDuration: { ru: 'Прочность', en: 'Durability' }, tags: { ru: 'Теги', en: 'Tags' }, class: { ru: 'Класс', en: 'Class' },
  fireproof: { ru: 'Не горит', en: 'Fireproof' }, altGrip: { ru: 'Другой хват', en: 'Alternate grip' },
};

function colLabel(col) {
  const a = C.gt.attr[col] || C.gt.attr[ALIAS[col]];
  if (OWN[col] && (col in ALIAS || !a)) return tr(OWN[col]);
  if (a && (a.ru || a.en)) return tr(a);
  return col.replace(/_/g, ' ');
}

function colDesc(col) {
  const a = C.gt.attr[col] || C.gt.attr[ALIAS[col]];
  return a ? (C.lang === 'ru' ? a.dru : a.den) || a.den || a.dru || '' : '';
}

const isPercent = (col) => C.gt.percent.has(col) || C.gt.percent.has(ALIAS[col]);
const isBadWhenPositive = (col) => C.gt.negative.has(col);
const numeric = (v) => String(v).trim() !== '' && isFinite(Number(v));

function formatValue(col, v, signed) {
  if (v === '' || v == null) return '';
  if (!numeric(v)) return String(v);
  const n = Number(v);
  return (signed && n > 0 ? '+' : '') + String(v).trim() + (isPercent(col) ? '%' : '');
}

function tone(col, v) {
  if (!numeric(v) || Number(v) === 0) return '';
  return (Number(v) > 0) !== isBadWhenPositive(col) ? 'good' : 'bad';
}

// The game's text markup: ~r~red~/~, ~lg~green~/~, # for a line break.
function richText(s) {
  const frag = document.createDocumentFragment();
  const parts = String(s || '').replace(/\/\*\w+\*\//g, '…').split(/(~[a-z]+~|~\/~|#)/);
  let cls = '';
  for (const p of parts) {
    if (!p) continue;
    if (p === '#') frag.append(el('br'));
    else if (p === '~/~') cls = '';
    else if (/^~[a-z]+~$/.test(p)) cls = 'tx-' + p.slice(1, -1);
    else frag.append(cls ? el('span', { class: cls, text: p }) : document.createTextNode(p));
  }
  return frag;
}

/* ------------------------------------------------------------------ names */

const isTableLabel = (key) => !key || key.startsWith('[') || key.startsWith('//');

function linkedEnemies(key) {
  return (typeof S !== 'undefined' ? S.enemies : []).filter((e) => e.key === key);
}

function mobName(key) {
  const g = C.gt.mobs[key];
  if (g && (g.ru || g.en)) return tr(g);
  const e = linkedEnemies(key)[0];
  return e ? tr(e.name, key) : key;
}

function mobDesc(key) {
  const g = C.gt.mobs[key];
  return g ? (C.lang === 'ru' ? g.dru : g.den) || '' : '';
}

function equipText(key) {
  return C.gt.equip[key] || C.gt.equip[key.replace(/^Open /, '')] || C.gt.equip[key.replace(/ Alt$/, '')] || null;
}

function equipName(key) {
  const g = equipText(key);
  return g && (g.ru || g.en) ? tr(g) : key;
}

const RARITY_NUMBER = { Common: '1', Enchanted: '2', Magical: '3', Legendary: '4', Cursed: '5', Unique: '6' };

// "обычная двуручная булава": the rarity agrees with the item's grammatical gender.
function itemSubtitle(name, key) {
  const slot = valueOf(name, key, 'Slot');
  const type = C.gt.types[slot];
  const typeText = tr(type, slot);
  const rarity = valueOf(name, key, 'rarity');
  const rar = C.gt.rarity[RARITY_NUMBER[rarity] || ''];
  if (!rar) return typeText;
  if (C.lang === 'ru') {
    const forms = (rar.ru || '').split('/').map((s) => s.trim());
    const pron = (equipText(key) || {}).pron || (type || {}).pron || 'He';
    const form = forms[{ He: 0, She: 1, It: 2, They: 3 }[pron] ?? 0] || forms[0];
    return form + ' ' + typeText;
  }
  return (rar.en || rarity.toLowerCase()) + ' ' + typeText;
}

/* ------------------------------------------------------------------ pictures */

function iconFor(name, key) {
  const ic = iconOf(name, key);
  if (ic && (ic.t || ic.i)) return ic;
  if (name === 'table_mobs_stats') {
    const e = linkedEnemies(key).find((x) => x.icon);
    if (e) return { i: e.icon };
  }
  return null;
}

// Every picture fills the same box: the roster is meant to read evenly.
function fittedImage(ic, bw, bh, useFull) {
  if (!ic) return el('span', { class: 'fit-empty', text: '?' });
  const src = useFull ? ic.i : ic.t || ic.i;
  const w = useFull ? ic.w : ic.t ? ic.tw : ic.w;
  const h = useFull ? ic.h : ic.t ? ic.th : ic.h;
  if (!w || !h) return el('img', { src, alt: '', class: 'fit-free', style: `width:${bw}px;height:${bh}px` });
  const s = Math.min(bw / w, bh / h);
  return el('img', { src, alt: '', loading: 'lazy', width: Math.round(w * s), height: Math.round(h * s), class: 'px' });
}

/* ------------------------------------------------------------------ rosters */

function cardView(route) {
  if (!C.view[route]) C.view[route] = { search: '', filter: 'all', category: '', subcategory: '', pattern: '' };
  return C.view[route];
}

function renderCardRoster(spec) {
  const name = spec.name;
  const v = cardView(spec.route);
  const view = $('#view');
  view.replaceChildren();

  const search = el('input', { type: 'search', placeholder: `Find a ${spec.noun}…`, value: v.search, autocomplete: 'off', spellcheck: 'false' });
  const filter = el('select', {},
    el('option', { value: 'all', text: 'All' }),
    el('option', { value: 'changed', text: 'Changed from the game' }),
    el('option', { value: 'removed', text: 'Removed' }));
  filter.value = v.filter;
  const count = el('span', { class: 'bal-count' });
  view.append(el('div', { class: 'bal-head' },
    el('h1', { text: spec.title }),
    sharedNote(name),
    el('div', { class: 'bal-tools' }, search, filter, count,
      el('a', { class: 'btn small ghost', href: '#/table/' + spec.route, title: 'Every row and column at once, with sorting and bulk edits' }, 'Table view'))));
  const filterBar = el('div', { class: 'roster-filters' });
  view.append(filterBar);
  const body = el('div');
  view.append(body);

  const keys = displayRows(name).filter((r) => r.key !== undefined).map((r) => r.key);
  // Weapons stand, as in the inventory; every picture fills the same box.
  const box = spec.route === 'weapons' ? [60, 150] : spec.route === 'armor' ? [92, 92] : [112, 112];

  // Category and subcategory (weapons, armour: the wiki's page and the designer's
  // section) or category and pattern (mobs), as drop-downs over the whole roster.
  const drawFilters = () => {
    const all = rosterShelves(spec, keys);
    const count = (s) => s.bands.reduce((n, b) => n + b.keys.length, 0);
    if (v.category && !all.some((s) => s.id === v.category)) { v.category = ''; v.subcategory = ''; }
    const cat = el('select', { onchange: (e) => { v.category = e.target.value; v.subcategory = ''; drawFilters(); draw(); } },
      el('option', { value: '', text: tr({ ru: 'Все категории', en: 'All categories' }) }));
    if (spec.route === 'mobs') {
      for (const s of all) cat.append(el('option', { value: s.id, text: `${s.title} (${count(s)})` }));
    } else {
      const groups = new Map();
      for (const s of all) {
        const g = s.group || s.sub || '';
        if (!groups.has(g)) groups.set(g, el('optgroup', { label: g || '—' }));
        groups.get(g).append(el('option', { value: s.id, text: `${s.title} (${count(s)})` }));
      }
      for (const og of groups.values()) cat.append(og);
    }
    cat.value = v.category || '';
    const parts = [cat];
    if (spec.route === 'mobs') {
      const counts = new Map();
      for (const k of keys) { const p = valueOf(name, k, 'pattern'); counts.set(p, (counts.get(p) || 0) + 1); }
      const pat = el('select', { onchange: (e) => { v.pattern = e.target.value; draw(); } },
        el('option', { value: '', text: tr({ ru: 'Все паттерны', en: 'All patterns' }) }),
        ...[...counts.entries()].sort((a, b) => b[1] - a[1])
          .map(([p, n]) => el('option', { value: p, text: `${patternLabel(p)} (${n})` })));
      pat.value = v.pattern || '';
      parts.push(pat);
    } else {
      const shelf = all.find((s) => s.id === v.category);
      const sub = el('select', { disabled: !shelf, onchange: (e) => { v.subcategory = e.target.value; draw(); } },
        el('option', { value: '', text: shelf ? tr({ ru: 'Все подкатегории', en: 'All subcategories' }) : tr({ ru: 'Подкатегория — сначала категория', en: 'Subcategory: pick a category first' }) }),
        ...(shelf ? shelf.bands.map((b) => el('option', { value: b.id, text: `${b.label} (${b.keys.length})` })) : []));
      if (shelf && v.subcategory && !shelf.bands.some((b) => b.id === v.subcategory)) v.subcategory = '';
      sub.value = v.subcategory || '';
      parts.push(sub);
    }
    if (v.category || v.subcategory || v.pattern) {
      parts.push(el('button', { class: 'btn small ghost', onclick: () => { v.category = ''; v.subcategory = ''; v.pattern = ''; drawFilters(); draw(); } },
        tr({ ru: 'Сбросить', en: 'Clear' })));
    }
    filterBar.replaceChildren(...parts);
  };

  const draw = () => {
    body.replaceChildren();
    const needle = v.search.trim().toLowerCase();
    const visible = new Map();
    for (const k of keys) {
      const removed = isRemoved(edoc(name), name, k);
      const changed = rowState(name, k).mod || (spec.route === 'mobs' && linkedEnemies(k).some((e) => isChanged(e.id)));
      if (v.filter === 'changed' && !changed) continue;
      if (v.filter === 'removed' && !removed) continue;
      if (v.pattern && valueOf(name, k, 'pattern') !== v.pattern) continue;
      const title = spec.route === 'mobs' ? mobName(k) : equipName(k);
      if (needle) {
        const hay = [k, title, valueOf(name, k, 'ID'), valueOf(name, k, 'id'), valueOf(name, k, 'pattern'),
          valueOf(name, k, 'faction'), valueOf(name, k, 'Slot')].join(' ').toLowerCase();
        if (!hay.includes(needle)) continue;
      }
      visible.set(k, { k, title, removed, changed });
    }
    let shownTotal = 0;
    for (const shelf of rosterShelves(spec, [...visible.keys()])) {
      if (v.category && shelf.id !== v.category) continue;
      const bands = shelf.bands.filter((b) => !v.subcategory || b.id === v.subcategory)
        .map((b) => ({ label: b.label, items: b.keys.map((k) => visible.get(k)).filter(Boolean) }))
        .filter((b) => b.items.length);
      if (!bands.length) continue;
      const total = bands.reduce((n, b) => n + b.items.length, 0);
      shownTotal += total;
      const section = el('section', { class: 'group' },
        el('div', { class: 'group-head' },
          el('h2', { text: shelf.title }),
          shelf.sub ? el('span', { class: 'group-sub', text: shelf.sub }) : null,
          el('span', { text: String(total) })));
      for (const band of bands) {
        section.append(el('div', { class: 'tier-head' },
          el('span', { class: 'tier-label', text: band.label }),
          el('span', { class: 'tier-count', text: band.items.length })));
        section.append(el('div', { class: 'roster roster-' + spec.route },
          band.items.map((it) => el('a', {
            class: 'card' + (it.changed ? ' changed' : '') + (it.removed ? ' removed' : ''),
            href: '#/t/' + spec.route + '/' + encodeURIComponent(it.k),
            title: it.k,
          },
            el('div', { class: 'card-fit', style: `height:${box[1]}px` },
              fittedImage(spec.route === 'weapons' ? upright(iconFor(name, it.k)) : iconFor(name, it.k), box[0], box[1])),
            el('div', { class: 'card-name', text: it.title }),
            ...cardMeta(spec, it.k),
            it.removed ? el('div', { class: 'card-removed', text: tr(UI.removed) }) : null))));
      }
      body.append(section);
    }
    count.textContent = `${shownTotal} ${spec.noun === 'mob' ? 'mobs' : 'items'}`;
    if (!shownTotal) body.append(el('div', { class: 'empty-state', text: 'Nothing found.' }));
  };
  search.addEventListener('input', () => { v.search = search.value; draw(); });
  filter.addEventListener('change', () => { v.filter = filter.value; draw(); });
  drawFilters();
  draw();
}

// The mob roster is shelved by faction. The game's own faction names are for the
// player's eyes and lump several together ("Тайные культы" for both the undead and the
// proselytes, "Дикая природа" for all three diets); these keep each value apart.
const FACTION = {
  Brigand: { ru: 'Бандиты', en: 'Bandits' },
  Undead: { ru: 'Андеды', en: 'Undead' },
  Vampire: { ru: 'Прозелиты', en: 'Proselytes' },
  GrandMagistrate: { ru: 'Великий Магистрат', en: 'Grand Magistrate' },
  RottenWillow: { ru: 'Гнилая ива', en: 'Rotten Willow' },
  herbivore: { ru: 'Травоядные', en: 'Herbivores' },
  carnivore: { ru: 'Хищники', en: 'Carnivores' },
  omnivore: { ru: 'Всеядные', en: 'Omnivores' },
  Hive: { ru: 'Улей', en: 'Hive' },
  Neutral: { ru: 'Нейтральные', en: 'Neutral' },
  Mercenary: { ru: 'Наёмники', en: 'Mercenaries' },
  NoFaction: { ru: 'Без фракции', en: 'No faction' },
  '': { ru: 'Не указана', en: 'Not set' },
};
const factionLabel = (f) => tr(FACTION[f] || C.gt.mobFactions[f], f);

const PATTERN = {
  Melee: { ru: 'Ближний бой', en: 'Melee' },
  Ranger: { ru: 'Стрелки', en: 'Rangers' },
  Mage: { ru: 'Маги', en: 'Mages' },
  '': { ru: 'Не указан', en: 'Not set' },
};
const patternLabel = (p) => tr(PATTERN[p], p);

const tierText = (n) => (n ? `${tr(UI.tier)} ${ROMAN[n] || n}` : '—');
const tierOf = (name, k) => Number(valueOf(name, k, 'Tier')) || 0;

// What the roster is made of: shelves (a heading each) cut into bands.
//   mobs                type -> tier
//   weapons, armour     the wiki's page -> the designer's section (gear_layout.json),
//                       or, without that file, slot -> tier
function rosterShelves(spec, keys) {
  const name = spec.name;
  const byTier = (list) => {
    const tiers = new Map();
    for (const k of list) {
      const n = tierOf(name, k);
      if (!tiers.has(n)) tiers.set(n, []);
      tiers.get(n).push(k);
    }
    return [...tiers.keys()].sort((a, b) => (a || 99) - (b || 99))
      .map((n) => ({ id: 'tier' + n, label: tierText(n), keys: tiers.get(n).sort((a, b) => cardTitle(spec, a).localeCompare(cardTitle(spec, b))) }));
  };
  const grouped = (keyOf, titleOf) => {
    const groups = new Map();
    for (const k of keys) {
      const g = keyOf(k);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(k);
    }
    return [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length)
      .map((g) => ({ id: g, title: titleOf(g), bands: byTier(groups.get(g)) }));
  };
  if (spec.route === 'mobs') return grouped((k) => valueOf(name, k, 'faction'), factionLabel);
  const slotShelves = (list) => {
    const groups = new Map();
    for (const k of list) {
      const g = valueOf(name, k, 'Slot') || '';
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push(k);
    }
    return [...groups.keys()].map((g) => {
      const s = tr(C.gt.types[g], g) || 'Other';
      return { id: g, title: s[0].toUpperCase() + s.slice(1), bands: byTier(groups.get(g)) };
    });
  };
  return C.layout ? gearShelves(spec, keys) : slotShelves(keys);
}

const cardTitle = (spec, k) => (spec.route === 'mobs' ? mobName(k) : equipName(k));

/* ---- the wiki's layout ---- */

const normName = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// The same placement as the wiki's build.py (place_by_sheet, page_items, by_tier):
// an item is found in the designer's sheet by its game English name, then by its row
// key, through the sheet's typos (aliases) and named variants (extra); a page takes the
// sheet's items of its tab in the sheet's order, then the items of its slot (and armour
// class) the sheet does not list, under the table's own "// HEADING". Within a section
// the order is by tier, the sheet's order kept among equals. Whatever lands on no page
// of the wiki is shown at the end by slot, so nothing goes missing here.
function gearShelves(spec, keys) {
  const L = C.layout;
  const kind = spec.route;
  const all = [];
  for (const [k2, table] of [['weapons', 'table_weapons'], ['armor', 'table_armor']]) {
    for (const r of displayRows(table)) if (r.key !== undefined) all.push({ kind: k2, table, key: r.key });
  }
  const byKey = new Map();
  const byEn = new Map();
  const byRaw = new Map();
  const push = (map, k, it) => { if (!k) return; if (!map.has(k)) map.set(k, []); map.get(k).push(it); };
  for (const it of all) {
    if (!byKey.has(it.key)) byKey.set(it.key, it);
    push(byEn, normName((equipText(it.key) || {}).en), it);
    push(byRaw, normName(it.key), it);
  }
  const placed = new Map();
  L.sheet.forEach(([tab, section, nm], n) => {
    let found;
    if (L.aliases[nm]) found = byKey.has(L.aliases[nm]) ? [byKey.get(L.aliases[nm])] : [];
    else found = byEn.get(normName(nm)) || byRaw.get(normName(nm)) || [];
    found = found.concat((L.extra[nm] || []).filter((k) => byKey.has(k)).map((k) => byKey.get(k)));
    for (const it of found) if (!placed.has(it.key)) placed.set(it.key, { tab, section, n });
  });

  const name = spec.name;
  const matches = (k, rule) => rule[0] === kind && valueOf(name, k, 'Slot') === rule[1]
    && (rule.length < 3 || valueOf(name, k, 'class') === rule[2]);
  const tabPages = new Map();
  for (const g of L.groups) for (const p of g.pages) tabPages.set(p.tab, (tabPages.get(p.tab) || 0) + 1);

  // The table's own "// HEADING" above each row, for items the sheet does not list.
  const heading = new Map();
  let sub = '';
  for (const r of displayRows(name)) {
    if (r.label !== undefined) {
      const l = r.label.trim();
      if (l.startsWith('[')) sub = '';
      else if (l.startsWith('//')) sub = l.replace(/^\/+/, '').trim();
      continue;
    }
    heading.set(r.key, sub);
  }
  const buildTitle = (raw) => (L.buildNames[raw] || raw).split(/\s+/)
    .map((w) => (w === '-' ? '—' : w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())).join(' ');
  const fallbackLabel = (k) => {
    const raw = heading.get(k) || '';
    if (!raw) return C.lang === 'ru' ? 'Прочее' : 'Other';
    const renamed = L.buildNames[raw] || raw;
    const title = buildTitle(raw);
    return C.lang === 'ru' ? (L.buildRu[renamed] || title) : title;
  };
  const sectionLabel = (section) => {
    const pair = L.sections[section];
    return pair ? (C.lang === 'ru' ? pair[1] : pair[0]) : section;
  };

  // Second rows of one item — the open visor ("Open Joust Bascinet") and the other
  // grip ("Guard Halberd Alt") — are one item on the wiki (model._drop_duplicate_forms).
  // Here they are rows of their own, editable, so each stands right after its item.
  const tableKeys = new Set(displayRows(name).filter((r) => r.key !== undefined).map((r) => r.key));
  const baseOf = (k) => {
    if (k.startsWith('Open ') && valueOf(name, k, 'Slot') === 'Head' && tableKeys.has(k.slice(5))) return k.slice(5);
    if (k.endsWith(' Alt') && tableKeys.has(k.slice(0, -4))) return k.slice(0, -4);
    return null;
  };
  const forms = new Map();
  for (const k of keys) {
    const base = baseOf(k);
    if (base) { if (!forms.has(base)) forms.set(base, []); forms.get(base).push(k); }
  }
  const second = new Set([...forms.values()].flat());
  keys = keys.filter((k) => !second.has(k) || !keys.includes(baseOf(k)));

  const wanted = new Set(keys);
  const shown = new Set();
  const shelves = [];
  for (const g of L.groups) {
    for (const p of g.pages) {
      if (p.rule[0] !== kind) continue;
      const shared = tabPages.get(p.tab) > 1;
      const sheetKeys = keys.filter((k) => {
        const w = placed.get(k);
        return w && w.tab === p.tab && (!shared || matches(k, p.rule));
      }).sort((a, b) => placed.get(a).n - placed.get(b).n);
      const rest = keys.filter((k) => !placed.has(k) && matches(k, p.rule));
      const bands = [];
      const bandOf = new Map();
      const add = (id, label, k) => {
        if (!bandOf.has(id)) { const b = { id, label, keys: [] }; bandOf.set(id, b); bands.push(b); }
        bandOf.get(id).keys.push(k);
        shown.add(k);
      };
      for (const k of sheetKeys) add('sheet:' + placed.get(k).section, sectionLabel(placed.get(k).section), k);
      for (const k of rest) add('table:' + (heading.get(k) || ''), fallbackLabel(k), k);
      for (const b of bands) {
        const order = new Map(b.keys.map((k, i) => [k, i]));
        b.keys.sort((a, c) => ((tierOf(name, a) || 99) - (tierOf(name, c) || 99)) || (order.get(a) - order.get(c)));
        b.keys = b.keys.flatMap((k) => [k, ...(forms.get(k) || []).filter((f) => second.has(f))]);
      }
      shelves.push({ id: p.en, title: C.lang === 'ru' ? p.ru : p.en, sub: C.lang === 'ru' ? g.ru : g.en, bands });
    }
  }
  const left = keys.filter((k) => wanted.has(k) && !shown.has(k));
  if (left.length) {
    const groups = new Map();
    for (const k of left) {
      const slot = valueOf(name, k, 'Slot') || '';
      if (!groups.has(slot)) groups.set(slot, []);
      groups.get(slot).push(k);
    }
    shelves.push({
      id: 'offwiki',
      group: C.lang === 'ru' ? 'Прочее' : 'Other',
      title: C.lang === 'ru' ? 'Не на вики' : 'Not on the wiki',
      sub: C.lang === 'ru' ? 'ни одна страница вики их не берёт' : 'no wiki page takes them',
      bands: [...groups.entries()].map(([slot, list]) => ({
        id: 'slot:' + slot,
        label: tr(C.gt.types[slot], slot) || '—',
        keys: list.sort((a, b) => (tierOf(name, a) || 99) - (tierOf(name, b) || 99)),
      })),
    });
  }
  return shelves;
}

// A weapon standing up, as in the inventory: the upright cut of a long weapon.
function upright(ic) {
  if (!ic || !ic.u) return ic;
  return { ...ic, t: ic.u, tw: ic.uw, th: ic.uh };
}

function cardMeta(spec, k) {
  const name = spec.name;
  if (spec.route === 'mobs') {
    return [el('div', { class: 'card-meta mono', text: valueOf(name, k, 'ID') || '' }),
      el('div', { class: 'card-meta', text: patternLabel(valueOf(name, k, 'pattern')) })];
  }
  return [el('div', { class: 'card-meta mono', text: valueOf(name, k, 'id') || '' }),
    el('div', { class: 'card-meta', text: tierText(tierOf(name, k)) })];
}

/* ------------------------------------------------------------------ editing */

// One characteristic as a line of the card: its name, its value, and the controls to
// change, reset or drop it. ctx: { name, key, redraw }.
function statLine(ctx, col, opts = {}) {
  const { name, key } = ctx;
  const v = valueOf(name, key, col);
  const van = vanillaValue(name, key, col);
  const changed = hasBase(name, key) && v !== van;
  const valueCls = 'gc-val' + (opts.colors ? ' ' + tone(col, v) : '');
  const value = el('span', { class: valueCls, title: 'Click to change' }, formatValue(col, v, opts.signed));
  const line = el('div', { class: 'gc-line' + (changed ? ' changed' : '') + (opts.cls ? ' ' + opts.cls : '') },
    el('span', { class: 'gc-label' }, opts.label || colLabel(col)),
    el('span', { class: 'gc-tools' },
      changed ? el('button', { class: 'gc-tool', title: `Back to the game's value: ${van === '' ? '(none)' : van}`, onclick: (e) => { e.stopPropagation(); resetCell(name, key, col); ctx.redraw(); } }, '↺') : null,
      v !== '' ? el('button', { class: 'gc-tool x', title: 'Remove this characteristic', onclick: (e) => { e.stopPropagation(); setValue(name, key, col, ''); ctx.redraw(); } }, '✕') : null),
    value);
  line.addEventListener('mouseenter', () => showTip(line, col, v, van, changed));
  line.addEventListener('mouseleave', hideTip);
  value.addEventListener('click', () => editLine(ctx, col, value));
  if (C.adding === col) requestAnimationFrame(() => editLine(ctx, col, value));
  return line;
}

function editLine(ctx, col, valueNode) {
  if (valueNode.querySelector('input')) return;
  hideTip();
  const before = valueOf(ctx.name, ctx.key, col);
  const suggestions = columnValues(ctx.name, col);
  const input = el('input', { type: 'text', value: before, class: 'gc-input', spellcheck: 'false', list: suggestions.length ? 'gc-suggest' : null });
  let dl = $('#gc-suggest');
  if (!dl) { dl = el('datalist', { id: 'gc-suggest' }); document.body.append(dl); }
  dl.replaceChildren(...suggestions.map((x) => el('option', { value: x })));
  valueNode.replaceChildren(input);
  input.focus();
  input.select();
  let done = false;
  const finish = (commit) => {
    if (done) return;
    done = true;
    C.adding = null;
    if (commit && input.value !== before) setValue(ctx.name, ctx.key, col, input.value.trim());
    ctx.redraw();
  };
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); finish(true); }
    else if (e.key === 'Escape') { e.preventDefault(); finish(false); }
  });
  input.addEventListener('blur', () => finish(true));
}

// Words a text column already holds (types, factions, slots), offered while typing.
function columnValues(name, col) {
  const t = B.t[name];
  const i = t.colIndex.get(col);
  if (i === undefined) return [];
  const seen = new Set();
  for (const r of t.rows) {
    const x = r[i];
    if (x && !numeric(x) && !isTableLabel(r[0])) seen.add(x);
    if (seen.size > 60) break;
  }
  return [...seen].sort();
}

function showTip(anchor, col, v, van, changed) {
  hideTip();
  const desc = colDesc(col);
  const tip = el('div', { id: 'gc-tip', class: 'gc-tip' },
    el('div', { class: 'gc-tip-name', text: colLabel(col) }),
    el('div', { class: 'gc-tip-key', text: col }),
    desc ? el('div', { class: 'gc-tip-desc' }, richText(desc)) : null,
    el('div', { class: 'gc-tip-game' }, changed ? `In the game: ${van === '' ? '(none)' : van}` : 'Same as in the game'));
  document.body.append(tip);
  const r = anchor.getBoundingClientRect();
  const left = r.right + 12 + tip.offsetWidth < window.innerWidth ? r.right + 12 : Math.max(8, r.left - tip.offsetWidth - 12);
  tip.style.left = left + 'px';
  tip.style.top = Math.max(8, Math.min(window.innerHeight - tip.offsetHeight - 8, r.top - 6)) + 'px';
}

function hideTip() {
  const t = $('#gc-tip');
  if (t) t.remove();
}

// The list of characteristics the row does not have yet, to pick one and give it a value.
function addMenu(ctx, anchor, sections) {
  closePopover();
  const { name, key } = ctx;
  const t = B.t[name];
  const cols = t.header.filter((c, i) => c && i > 0).concat(extraColumns(name));
  const empty = cols.filter((c) => valueOf(name, key, c) === '');
  const sectionOf = new Map();
  for (const s of sections) for (const c of s.cols) if (!sectionOf.has(c)) sectionOf.set(c, s.title);
  const search = el('input', { type: 'search', placeholder: 'Find…', class: 'bal-pop-input', spellcheck: 'false' });
  const list = el('div', { class: 'gc-addlist' });
  const draw = () => {
    const needle = search.value.trim().toLowerCase();
    list.replaceChildren();
    const groups = new Map();
    for (const c of empty) {
      const label = colLabel(c);
      if (needle && !(label + ' ' + c).toLowerCase().includes(needle)) continue;
      const g = sectionOf.get(c) || tr(UI.other);
      if (!groups.has(g)) groups.set(g, []);
      groups.get(g).push([c, label]);
    }
    for (const [g, items] of groups) {
      list.append(el('div', { class: 'gc-addgroup', text: g }));
      for (const [c, label] of items) {
        list.append(el('button', {
          class: 'gc-additem',
          onclick: () => { closePopover(); C.adding = c; ctx.redraw(); },
        }, el('span', { text: label }), el('span', { class: 'hint', text: c })));
      }
    }
    if (!list.children.length) list.append(el('div', { class: 'hint', text: 'Nothing left to add.' }));
  };
  search.addEventListener('input', draw);
  const pop = el('div', { id: 'bal-pop', class: 'bal-pop gc-addpop' },
    el('div', { class: 'bal-pop-title', text: 'Add a characteristic' }), search, list);
  document.body.append(pop);
  const r = anchor.getBoundingClientRect();
  pop.style.left = Math.min(window.innerWidth - pop.offsetWidth - 10, Math.max(10, r.left)) + 'px';
  pop.style.top = Math.min(window.innerHeight - pop.offsetHeight - 10, r.bottom + 4) + 'px';
  draw();
  search.focus();
}

/* ------------------------------------------------------------------ layouts */

const DAMAGE_TYPES = ['Slashing_Damage', 'Piercing_Damage', 'Blunt_Damage', 'Rending_Damage', 'Fire_Damage', 'Shock_Damage',
  'Poison_Damage', 'Caustic_Damage', 'Frost_Damage', 'Arcane_Damage', 'Unholy_Damage', 'Sacred_Damage', 'Psionic_Damage'];
const RESISTS = ['Slashing_Resistance', 'Piercing_Resistance', 'Blunt_Resistance', 'Rending_Resistance', 'Fire_Resistance',
  'Shock_Resistance', 'Poison_Resistance', 'Frost_Resistance', 'Caustic_Resistance', 'Arcane_Resistance', 'Unholy_Resistance',
  'Sacred_Resistance', 'Psionic_Resistance'];

// The enemy window. The game's own shows health, energy, abilities and resistances;
// everything else a mob has is laid out the same way around them.
function mobSections() {
  const a = (k) => C.gt.attr[k];
  return [
    { id: 'vitals', title: '', cols: ['HP', 'MP', 'XP'] },
    { id: 'protection', title: tr(a('DEF'), tr(UI.protection)), cols: ['Head_DEF', 'Body_DEF', 'Arms_DEF', 'Legs_DEF'] },
    { id: 'attributes', title: tr(C.gt.text.attributes, 'Attributes'), cols: ['STR', 'AGL', 'Vitality', 'PRC', 'WIL'] },
    { id: 'damage', title: tr(UI.damage), cols: ['Total Damage', ...DAMAGE_TYPES] },
    { id: 'attack', title: tr(UI.attack), cols: ['Hit_Chance', 'CRT', 'CRTD', 'CTA', 'FMB', 'Armor_Piercing', 'Bodypart_Damage', 'Bonus_Range', 'Lifesteal', 'Manasteal'] },
    { id: 'defense', title: tr(UI.defense), cols: ['EVS', 'PRR', 'Block_Power', 'Block_Recovery', 'Crit_Avoid', 'Avoiding_Chance', 'Damage_Returned', 'Damage_Received'] },
    { id: 'effects', title: tr(UI.effects), cols: ['Bleeding_Chance', 'Daze_Chance', 'Stun_Chance', 'Knockback_Chance', 'Immob_Chance', 'Stagger_Chance'] },
    { id: 'magic', title: tr(UI.magic), cols: ['Magic_Power', 'Miscast_Chance', 'Miracle_Chance', 'Miracle_Power', 'Pyromantic_Power', 'Geomantic_Power',
      'Venomantic_Power', 'Electromantic_Power', 'Cryomantic_Power', 'Arcanistic_Power', 'Astromantic_Power', 'Psimantic_Power'] },
    { id: 'recovery', title: tr(UI.recovery), cols: ['MP_Restoration', 'Health_Restoration', 'Healing_Received', 'Cooldown_Reduction'] },
    { id: 'abilities', title: tr(C.gt.text.abilities, 'Abilities'), cols: [] },
    { id: 'resists', title: tr(C.gt.text.resistances, 'Resistances'), cols: ['Fortitude', 'Physical_Resistance', 'Natural_Resistance', 'Magical_Resistance',
      'Stun_Resistance', 'Knockback_Resistance', 'Bleeding_Resistance', 'Pain_Resistance', ...RESISTS] },
    { id: 'immunities', title: tr(UI.immunities), cols: ['Bleeding_Immunity', 'Move_Immunity', 'Immob_Immunity', 'Stagger_Immunity', 'Control_Immunity', 'Effect_Immunity'] },
  ];
}

// Shown in the page header rather than as lines.
const MOB_HEADER_COLS = ['Tier', 'ID', 'type', 'faction', 'pattern'];

// The item tooltip: damage on top, then the game's own groups in the game's order.
function itemSections(name) {
  const groups = C.gt.groups.map((g) => ({ id: g.name, title: '', cols: g.keys }));
  const damage = groups.find((g) => g.id === 'damage');
  return { damage: damage ? damage.cols : ['DEF', ...DAMAGE_TYPES], groups: groups.filter((g) => g.id !== 'damage') };
}

const ITEM_CARD_COLS = ['Price', 'MaxDuration'];

/* ------------------------------------------------------------------ pages */

function renderCardPage(spec, key) {
  const name = spec.name;
  if (!hasBase(name, key) && !addedRow(edoc(name), name, key)) {
    $('#view').replaceChildren(el('div', { class: 'empty-state', text: 'No such row: ' + key }));
    return;
  }
  const keepScroll = window.scrollY;
  const ctx = { name, key, spec, redraw: () => { hideTip(); renderCardPage(spec, key); } };
  window.rerenderMob = spec.route === 'mobs' ? ctx.redraw : null;
  const view = $('#view');
  view.replaceChildren();
  const removed = isRemoved(edoc(name), name, key);
  const title = spec.route === 'mobs' ? mobName(key) : equipName(key);

  // ---- header: picture, names, actions
  const ic = iconFor(name, key);
  const head = el('div', { class: 'cp-head' },
    el('a', { class: 'btn ghost', href: '#/t/' + spec.route }, '← ' + spec.title),
    el('div', { class: 'cp-pic' }, spec.route === 'weapons' ? fittedImage(upright(ic), 90, 200) : fittedImage(ic, 150, 150)),
    el('div', { class: 'cp-names' },
      el('h1', { text: title }),
      el('div', { class: 'hint mono', text: key + (spec.route === 'mobs' ? ' · ' + valueOf(name, key, 'ID') : ' · ' + valueOf(name, key, 'id')) }),
      sharedNote(name)),
    el('div', { class: 'cp-actions' },
      el('button', { class: 'btn small', onclick: (e) => addMenu(ctx, e.currentTarget, allSections(spec)) }, tr(UI.add)),
      el('button', { class: 'btn small', onclick: () => duplicateRow(spec, key, () => {}) }, 'Duplicate'),
      removed
        ? el('button', { class: 'btn small', onclick: () => { restoreRow(name, key); ctx.redraw(); } }, 'Restore')
        : el('button', { class: 'btn small danger', onclick: () => confirmDelete(spec, key, ctx) }, 'Delete'),
      hasBase(name, key) && rowState(name, key).mod
        ? el('button', { class: 'btn small ghost', onclick: () => { if (confirm('Put every characteristic of this row back to the game\'s values?')) { resetRow(name, key); ctx.redraw(); } } }, 'Reset to the game')
        : null,
      el('a', { class: 'btn small ghost', href: '#/table/' + spec.route + '/' + encodeURIComponent(key) }, 'In the table')));
  view.append(head);
  if (removed) {
    view.append(el('div', { class: 'notice' }, spec.route === 'mobs'
      ? 'This mob is removed from the game\'s table. If the game still creates it anywhere, it will show a "can\'t find mob stats" message and take the stats of the table\'s first row. "Restore" brings the row back.'
      : 'This item is removed from the game\'s table. "Restore" brings it back.'));
  }

  const layout = el('div', { class: 'cp-layout cp-' + spec.route });
  view.append(layout);
  const left = el('div', { class: 'cp-left' });
  layout.append(left);

  if (spec.route === 'mobs') {
    left.append(mobCard(ctx));
    left.append(tableFields(ctx, spec));
    const right = el('div', { class: 'cp-right' });
    layout.append(right);
    right.append(mobLoot(ctx));
  } else {
    left.append(itemCard(ctx));
    layout.append(el('div', { class: 'cp-right' }, tableFields(ctx, spec)));
  }
  window.scrollTo(0, keepScroll);
}

function allSections(spec) {
  if (spec.route === 'mobs') return mobSections();
  const s = itemSections(spec.name);
  return [{ title: tr(UI.damage), cols: s.damage }, ...s.groups.map((g) => ({ title: g.id.replace(/_/g, ' '), cols: g.cols }))];
}

function confirmDelete(spec, key, ctx) {
  const name = spec.name;
  let msg = `Remove "${key}" from the game's table?`;
  if (spec.route === 'mobs') {
    const obj = valueOf(name, key, 'ID');
    const where = [];
    const sp = B.t.table_dungeons_spawn;
    if (sp && obj) {
      const cols = sp.header.filter((c, i) => c && i > 0);
      for (const r of sp.rows) {
        if (isTableLabel(r[0])) continue;
        for (const c of cols) {
          const cell = valueOf('table_dungeons_spawn', r[0], c);
          if (cell.split(/\s*,\s*/).includes(obj)) { where.push(`group ${r[0]} (${c})`); break; }
        }
      }
    }
    msg += '\n\nIf the game still creates this enemy, it shows a "can\'t find mob stats" message and gives it the first row\'s stats.';
    msg += where.length
      ? `\n\n${obj} is still in these spawn groups:\n  ${where.slice(0, 15).join('\n  ')}${where.length > 15 ? '\n  …' : ''}\nRemove it from them too.`
      : `\n\n${obj} is not in any spawn group. Quests, events and room presets can still create it.`;
  }
  if (!confirm(msg)) return;
  deleteRow(name, key);
  ctx.redraw();
}

/* ---- the mob card ---- */

function mobCard(ctx) {
  const { name, key } = ctx;
  const type = valueOf(name, key, 'type');
  const faction = valueOf(name, key, 'faction');
  const tier = Number(valueOf(name, key, 'Tier')) || 0;
  const card = el('div', { class: 'gc gc-mob' });
  card.append(
    el('div', { class: 'gc-title', text: mobName(key) }),
    el('div', { class: 'gc-sub', text: [tr(C.gt.mobTypes[type], type), tr(C.gt.mobFactions[faction], faction)].filter(Boolean).join(' · ') }),
    el('div', { class: 'gc-sub2' },
      headerField(ctx, 'Tier', tier ? `${tr(UI.tier)} ${ROMAN[tier] || tier}` : '—'),
      ' · ', headerField(ctx, 'pattern', valueOf(name, key, 'pattern') || '—'),
      ' · ', headerField(ctx, 'type', type || '—'),
      ' · ', headerField(ctx, 'faction', faction || '—')));

  for (const s of mobSections()) {
    if (s.id === 'abilities') { card.append(abilitiesSection(ctx, s.title)); continue; }
    const node = statSection(ctx, s);
    if (node) card.append(node);
  }
  // Characteristics of the game the layout above does not place.
  const placed = new Set([...mobSections().flatMap((s) => s.cols), ...MOB_HEADER_COLS, ...MOB_FIELD_COLS]);
  const rest = B.t[name].header.filter((c, i) => c && i > 0 && !placed.has(c) && C.gt.attr[c]);
  const restNode = statSection(ctx, { title: tr(UI.other), cols: rest });
  if (restNode) card.append(restNode);

  const desc = mobDesc(key);
  if (desc) card.append(el('div', { class: 'gc-desc' }, richText(desc)));
  card.append(el('button', { class: 'gc-add', onclick: (e) => addMenu(ctx, e.currentTarget, mobSections()) }, tr(UI.add)));
  return card;
}

// Tier, pattern, type and faction live in the card's header; a click edits them there.
function headerField(ctx, col, text) {
  const span = el('span', { class: 'gc-hfield', title: `${colLabel(col)} (${col}) — click to change` }, text);
  span.addEventListener('click', () => editLine(ctx, col, span));
  return span;
}

function statSection(ctx, s, opts = {}) {
  const { name, key } = ctx;
  const cols = s.cols.filter((c) => valueOf(name, key, c) !== '' || C.adding === c);
  if (!cols.length) return null;
  return el('div', { class: 'gc-sec' },
    s.title ? el('div', { class: 'gc-sec-title', text: s.title }) : null,
    ...cols.map((c) => statLine(ctx, c, opts)));
}

function abilitiesSection(ctx, title) {
  const sec = el('div', { class: 'gc-sec' }, el('div', { class: 'gc-sec-title', text: title }));
  const enemies = linkedEnemies(ctx.key);
  if (!enemies.length) {
    sec.append(el('div', { class: 'gc-note', text: 'No enemy object uses this row, so there are no skills to show.' }));
    return sec;
  }
  const id = selectedObject(ctx.key);
  const e = S.byId.get(id);
  const frozen = S.unpatchable.has(id) || !e.skills.editable;
  const strip = el('div', { class: 'gc-skills' });
  const redraw = () => { save(); ctx.redraw(); };
  skillsOf(id).forEach((entry, i) => {
    const info = skillInfo(entry);
    const name = tr(info.name, entry.id);
    strip.append(el('span', { class: 'gc-skill ' + entry.kind, title: `${name}${entry.kind === 'passive' ? ' (passive)' : ''}\n${entry.id}` },
      info.icon ? el('img', { src: info.icon, alt: '' }) : el('span', { class: 'noimg', text: '?' }),
      frozen ? null : el('button', { class: 'gc-skill-x', title: 'Remove', onclick: () => { draftSkills(id).splice(i, 1); redraw(); } }, '✕')));
  });
  if (!frozen) {
    strip.append(
      el('button', { class: 'gc-skill add', title: 'Add an active skill', onclick: () => openSkillPicker('active', (p) => { draftSkills(id).push({ kind: 'active', id: p, set: 0 }); redraw(); }) }, '+'),
      el('button', { class: 'gc-skill add passive', title: 'Add a passive', onclick: () => openSkillPicker('passive', (p) => { draftSkills(id).push({ kind: 'passive', id: p, set: 0 }); redraw(); }) }, '+'));
  }
  sec.append(strip);
  if (!e.skills.editable) sec.append(el('div', { class: 'gc-note', text: 'Skills are declared inside a condition here and cannot be edited: ' + e.skills.why }));
  else if (S.unpatchable.has(id)) sec.append(el('div', { class: 'gc-note', text: 'This enemy\'s event cannot be rebuilt by the launcher; shown for reference.' }));
  if (enemies.length > 1) sec.append(el('div', { class: 'gc-note', text: 'Skills of ' + id + ' — pick another object in the loot panel.' }));
  return sec;
}

function selectedObject(key) {
  const enemies = linkedEnemies(key);
  const chosen = C.mobObj[key];
  return enemies.some((e) => e.id === chosen) ? chosen : (enemies[0] || {}).id;
}

function mobLoot(ctx) {
  const enemies = linkedEnemies(ctx.key);
  const box = el('div', { class: 'cp-loot' });
  if (!enemies.length) {
    box.append(el('div', { class: 'notice' }, 'No enemy object takes its stats from this row, so it has no loot to edit.'));
    return box;
  }
  const id = selectedObject(ctx.key);
  if (enemies.length > 1) {
    box.append(el('div', { class: 'cp-objects' },
      el('span', { class: 'hint', text: `${enemies.length} objects use this row:` }),
      ...enemies.map((e) => el('button', {
        class: 'bal-group' + (e.id === id ? ' on' : ''),
        onclick: () => { C.mobObj[ctx.key] = e.id; ctx.redraw(); },
      }, e.id, isChanged(e.id) ? el('span', { class: 'dot' }) : null))));
  }
  box.append(lootPanel(id));
  return box;
}

/* ---- the item card ---- */

function itemCard(ctx) {
  const { name, key } = ctx;
  const card = el('div', { class: 'gc gc-item' });
  card.append(
    el('div', { class: 'gc-title', text: equipName(key) }),
    el('div', { class: 'gc-sub' }, headerField(ctx, 'rarity', itemSubtitle(name, key))));

  const s = itemSections(name);
  const dmg = s.damage.filter((c) => valueOf(name, key, c) !== '' || C.adding === c);
  if (dmg.length) {
    card.append(el('div', { class: 'gc-sec gc-damage' },
      ...dmg.map((c) => statLine(ctx, c, { cls: 'big', label: colLabel(c) }))));
  }
  const placed = new Set([...s.damage, ...ITEM_CARD_COLS]);
  for (const g of s.groups) {
    for (const c of g.cols) placed.add(c);
    const node = statSection(ctx, { title: '', cols: g.cols }, { signed: true, colors: true });
    if (node) card.append(node);
  }
  // A characteristic the game formats but no tooltip group lists.
  const rest = B.t[name].header.filter((c, i) => c && i > 0 && !placed.has(c) && C.gt.attr[c]);
  const restNode = statSection(ctx, { title: '', cols: rest }, { signed: true, colors: true });
  if (restNode) card.append(restNode);

  const dur = valueOf(name, key, 'MaxDuration');
  card.append(el('div', { class: 'gc-sec gc-dur' },
    statLine(ctx, 'MaxDuration', { label: tr(C.gt.text.durability, 'Durability') + ':', cls: 'dur' })));
  if (dur) card.querySelector('.gc-dur .gc-val').textContent = `${dur}/${dur}`;

  const g = equipText(key);
  const desc = g ? (C.lang === 'ru' ? g.dru : g.den) : '';
  if (desc) card.append(el('div', { class: 'gc-desc' }, richText(desc)));
  card.append(el('div', { class: 'gc-price' }, statLine(ctx, 'Price', { label: '⛃', cls: 'price' })));
  card.append(el('button', { class: 'gc-add', onclick: (e) => addMenu(ctx, e.currentTarget, allSections(ctx.spec)) }, tr(UI.add)));
  return card;
}

/* ---- the fields the game window does not show ---- */

const MOB_FIELD_COLS = ['category1', 'category2', 'weapon', 'armor', 'size', 'matter', 'VIS', 'IP', 'Morale', 'Threat_Time',
  'STR k', 'AGL k', 'Vitality k', 'PRC k', 'WIL k', 'Checksum', 'Head', 'Torso', 'Left_Leg', 'Right_Leg', 'Left_Hand', 'Right_Hand',
  'canBlock', 'Trap_Awareness', 'Trap_Disarm_Chance', 'canDisarm', 'noTP', 'night_vision', 'is_pyrophopic', 'has_torch', 'canSwim',
  'Swimming_Cost', 'is_hostile', 'achievement', 'trophy'];

function tableFields(ctx, spec) {
  const { name, key } = ctx;
  const t = B.t[name];
  let cols;
  if (spec.route === 'mobs') {
    const placed = new Set([...mobSections().flatMap((s) => s.cols), ...MOB_HEADER_COLS]);
    cols = t.header.filter((c, i) => c && i > 0 && !placed.has(c) && !C.gt.attr[c]);
    for (const c of MOB_FIELD_COLS) if (!cols.includes(c) && t.colIndex.has(c)) cols.push(c);
  } else {
    const s = itemSections(name);
    const placed = new Set([...s.damage, ...s.groups.flatMap((g) => g.cols), 'Price', 'MaxDuration']);
    cols = t.header.filter((c, i) => c && i > 0 && !placed.has(c));
  }
  if (spec.route !== 'mobs') {
    const s = itemSections(name);
    const placed = new Set([...s.damage, ...s.groups.flatMap((g) => g.cols), 'Price', 'MaxDuration']);
    cols = cols.concat(extraColumns(name).filter((c) => !cols.includes(c) && !placed.has(c)));
  } else {
    const placed = new Set(mobSections().flatMap((s) => s.cols));
    cols = cols.concat(extraColumns(name).filter((c) => !cols.includes(c) && !placed.has(c)));
  }
  const filled = cols.filter((c) => valueOf(name, key, c) !== '' || C.adding === c).length;
  const box = el('details', { class: 'cp-fields' });
  try { box.open = localStorage.getItem('bal.fieldsOpen') !== '0'; } catch { box.open = true; }
  box.addEventListener('toggle', () => { try { localStorage.setItem('bal.fieldsOpen', box.open ? '1' : '0'); } catch { /* fine */ } });
  box.append(el('summary', {}, tr(UI.tableFields), el('span', { class: 'hint', text: ` ${filled}/${cols.length}` })));
  const list = el('div', { class: 'cp-fieldlist' });
  const shown = C.showEmptyFields ? cols : cols.filter((c) => valueOf(name, key, c) !== '' || C.adding === c);
  for (const c of shown) list.append(statLine(ctx, c, { label: el('span', {}, colLabel(c), c !== colLabel(c) ? el('span', { class: 'hint mono', text: ' ' + c }) : null) }));
  if (cols.length > filled) {
    list.append(el('button', { class: 'linkish cp-empties', onclick: () => { C.showEmptyFields = !C.showEmptyFields; ctx.redraw(); } },
      C.showEmptyFields ? 'Hide empty fields' : `Show empty fields (${cols.length - filled})`));
  }
  box.append(list);
  return box;
}

/* ------------------------------------------------------------------ language */

function setLang(lang) {
  C.lang = lang;
  try { localStorage.setItem('bal.lang', lang); } catch { /* fine */ }
  for (const b of document.querySelectorAll('#langSwitch button')) b.classList.toggle('on', b.dataset.lang === lang);
  if (typeof route === 'function') route();
}

for (const b of document.querySelectorAll('#langSwitch button')) {
  b.classList.toggle('on', b.dataset.lang === C.lang);
  b.addEventListener('click', () => setLang(b.dataset.lang));
}
