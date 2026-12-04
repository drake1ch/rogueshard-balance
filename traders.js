'use strict';

/* Traders: what each one sells, buys, pays and charges, for the normal game and for the
 * Dungeons mode.
 *
 * data/traders.json is the game as it ships (tools/LootEditor, Traders.cs): every trader's
 * Create read into settings, money, stock size, buying and the stock it sets at creation, and
 * its user event 9 (Other_19, run whenever the trade window opens) read into a list of stock
 * statements. The file's `traders` section holds the normal game's differences from that,
 * `dungeon_crawl.traders` the mode's differences from the normal game (with the mod's edits).
 * The shapes are the mod's (Balance/TraderGml.cs), which turns them into GML.
 *
 * A trader's page works on its effective model - { settings, gold, stock_size, buying,
 * create_stock, stock } - and every change is written back as the difference from the base:
 * the game for "Normal", the normal game for "Dungeons". */

const T = { data: null, byId: new Map(), inv: new Set(), loading: null, view: { q: '', town: '', changed: false } };

const tl = (ru, en) => (typeof C !== 'undefined' && C.lang === 'ru' ? ru : en);

function tradersLoad() {
  if (T.loading) return T.loading;
  T.loading = (async () => {
    const d = await (await fetch('data/traders.json', { cache: 'no-store' })).json();
    T.data = d;
    for (const t of d.traders) T.byId.set(t.id, t);
    for (const n of d.inv) T.inv.add(n);
  })();
  return T.loading;
}

/* ------------------------------------------------------------------ model */

const isDcMode = () => B.mode === 'dc';
const overridesOf = (dc) => (dc ? B.doc.dungeon_crawl.traders : B.doc.traders);

// Keys sorted, so two models compare by content.
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') return '{' + Object.keys(v).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  return JSON.stringify(v === undefined ? null : v);
}
const same = (a, b) => canon(a) === canon(b);

function vanillaOf(t) {
  const c = t.create || {};
  return {
    settings: clone(c.settings || {}),
    gold: c.gold ? clone(c.gold) : null,
    stock_size: c.stock_size ? clone(c.stock_size) : null,
    buying: c.buying ? clone(c.buying) : null,
    create_stock: c.stock ? clone(c.stock) : null,
    stock: t.stock ? clone(t.stock) : null,
  };
}

function applyOverride(base, o) {
  const m = clone(base);
  if (!o) return m;
  const c = o.create || {};
  Object.assign(m.settings, clone(c.settings || {}));
  if (c.gold) m.gold = clone(c.gold);
  if (c.stock_size) m.stock_size = clone(c.stock_size);
  if (c.buying) m.buying = clone(c.buying);
  if (c.stock) m.create_stock = clone(c.stock);
  if (o.stock) m.stock = clone(o.stock);
  return m;
}

const normalOf = (t) => applyOverride(vanillaOf(t), B.doc.traders[t.id]);
const baseOf = (t) => (isDcMode() ? normalOf(t) : vanillaOf(t));
const effectiveOf = (t) => (isDcMode() ? applyOverride(normalOf(t), B.doc.dungeon_crawl.traders[t.id]) : normalOf(t));

// What a setting is in the base: the trader's own line, else its parents'.
function baseSetting(t, base, key) {
  if (Object.prototype.hasOwnProperty.call(base.settings, key)) return base.settings[key];
  return (t.inherited || {})[key];
}

// Writes the model back as the difference from the base.
function commitTrader(t, m) {
  const base = baseOf(t);
  const o = {};
  const create = {};
  const settings = {};
  for (const [k, v] of Object.entries(m.settings)) if (!same(v, baseSetting(t, base, k))) settings[k] = v;
  if (Object.keys(settings).length) create.settings = settings;
  if (!same(m.gold, base.gold) && m.gold) create.gold = m.gold;
  if (!same(m.stock_size, base.stock_size) && m.stock_size) create.stock_size = m.stock_size;
  if (!same(m.buying, base.buying) && m.buying) create.buying = m.buying;
  if (!same(m.create_stock, base.create_stock) && m.create_stock) create.stock = m.create_stock;
  if (Object.keys(create).length) o.create = create;
  if (!same(m.stock, base.stock) && m.stock) o.stock = m.stock;

  const section = overridesOf(isDcMode());
  if (Object.keys(o).length) section[t.id] = o;
  else delete section[t.id];
  balanceSave();
}

const isTraderChanged = (id, dc) => Object.prototype.hasOwnProperty.call(overridesOf(dc), id);

// Settings added from the "+ Setting" list in this session, per trader and mode. A setting
// added at its inherited value (Treatise_BP 0.15 from o_npc) is no edit yet, so the save
// drops it, and without this the row vanished before a value could be typed into it.
const addedSettings = new Map();
const addedKey = (id) => id + (isDcMode() ? '|dc' : '');
function keepAddedSettings(t, m, base) {
  const keys = addedSettings.get(addedKey(t.id));
  if (!keys) return;
  for (const key of keys) {
    if (key in m.settings) continue;
    const b = baseSetting(t, base, key);
    m.settings[key] = b !== undefined && !(b && typeof b === 'object' && !Array.isArray(b)) ? clone(b) : 0;
  }
}

/* ------------------------------------------------------------------ names */

const TOWNS = {
  Osbrook: ['Осбрук', 'Osbrook'], Mannshire: ['Манншир', 'Mannshire'], Brynn: ['Бринн', 'Brynn'],
  Denbrie: ['Денбри', 'Denbrie'], RottenWillow: ['Гнилая ива', 'Rotten Willow'], Caravan: ['Караван', 'Caravan'],
  RoadsideInn: ['Придорожный трактир', 'Roadside inn'], Other: ['Прочие', 'Other'],
};
const townName = (k) => { const p = TOWNS[k] || [k, k]; return tl(p[0], p[1]); };

function traderName(t) {
  const n = tl(t.name.ru, t.name.en) || t.name.en || t.name.ru;
  return n || t.occupation || t.id;
}

// o_inv_salve -> the catalogue's o_loot_salve; an equipment name stays as it is.
function invEntry(id) {
  if (typeof id !== 'string' || !id.startsWith('o_inv_')) return null;
  return S.itemById.get('o_loot_' + id.slice(6)) || null;
}
function invName(id) {
  if (typeof id !== 'string') return '?';
  if (!id.startsWith('o_')) return id;
  const e = invEntry(id);
  if (e) return tl(e.name.ru, e.name.en) || e.name.en || id;
  // The mod's own items are not in the loot catalogue; the item table knows their names.
  const n = ((B.names || {}).table_items_stats || {})[id.slice(6)];
  return n ? (tl(n.ru, n.en) || n.en || id) : id;
}
const invIcon = (id) => { const e = invEntry(id); return e && e.icon ? e.icon : null; };

function itemChip(item, onRemove, onClick) {
  if (item && typeof item === 'object') {
    const box = el('span', { class: 'chip tr-oneof', title: tl('Один случайный из', 'One of, at random') },
      el('span', { class: 'tr-oneof-label', text: tl('один из', 'one of') }),
      ...(item.one_of || []).map((x) => iconNode(invIcon(x), invName(x))),
      el('span', { class: 'chip-name', text: (item.one_of || []).map(invName).join(' / ') }));
    if (onClick) box.addEventListener('click', onClick);
    if (onRemove) box.append(el('button', { class: 'chip-x', onclick: (ev) => { ev.stopPropagation(); onRemove(); } }, '✕'));
    return box;
  }
  const chip = el('span', { class: 'chip', title: item },
    iconNode(invIcon(item), invName(item)),
    el('span', { class: 'chip-name', text: invName(item) }));
  if (onClick) chip.addEventListener('click', onClick);
  if (onRemove) chip.append(el('button', { class: 'chip-x', onclick: (ev) => { ev.stopPropagation(); onRemove(); } }, '✕'));
  return chip;
}

// The item picker gives o_loot_*; a trader sells o_inv_*.
function pickInv(onPick) {
  openPicker((picked) => {
    const inv = picked.startsWith('o_loot_') ? 'o_inv_' + picked.slice(7) : picked;
    if (!T.inv.has(inv)) { toast(tl('В игре нет предмета ', 'The game has no inventory item ') + inv); return; }
    onPick(inv);
  });
}

function pickEquipment(onPick) {
  const name = prompt(tl('Снаряжение по названию из таблицы игры (например, Forging Hammer):',
    'Equipment by its name in the game table (e.g. Forging Hammer):'));
  if (name && name.trim()) onPick(name.trim());
}

/* ------------------------------------------------------------------ settings */

const SETTING_LABEL = {
  Selling_Prices: ['Наценка на свой товар (множитель)', 'Selling price factor'],
  Buying_Prices: ['Цена скупки (множитель)', 'Buying price factor'],
  Trade_Favorability_Base: ['Расположение в торговле', 'Trade favourability'],
  bonus_selling_price: ['Надбавка к цене продажи', 'Selling price bonus'],
  Restock_Time: ['Пополнение, раз в N часов (0 - вместе с поселением)', 'Restock every N hours (0: with the settlement)'],
  Restock_Type: ['Тип пополнения (Full - весь товар заново)', 'Restock type (Full: all new)'],
  Gold_Restock_Time: ['Пополнение денег, часов', 'Money restock, hours'],
  Global_Restock: ['Пополняется вместе с поселением', 'Restocks with the settlement'],
  change_stock: ['Меняет товар', 'Changes stock'],
  Equipment_Tier_Min: ['Тир снаряжения, от', 'Equipment tier, from'],
  Equipment_Tier_Max_Base: ['Тир снаряжения, до (без бонусов)', 'Equipment tier, up to (before bonuses)'],
  Equipment_Uncommon_Chance: ['Шанс необычного снаряжения, %', 'Uncommon equipment chance, %'],
  Equipment_Rare_Chance: ['Шанс редкого снаряжения, %', 'Rare equipment chance, %'],
  Durability_Range_Min: ['Прочность товара от, %', 'Stock durability from, %'],
  Durability_Range_Max: ['Прочность товара до, %', 'Stock durability up to, %'],
  Durability_Threshold: ['Скупает снаряжение с прочностью от, %', 'Buys equipment from durability, %'],
  Material_Spec: ['Материалы снаряжения (и чинит)', 'Equipment materials (also repairs)'],
  trade_tags: ['Теги товара (народности, редкость, magic)', 'Stock tags (peoples, rarity, magic)'],
  Buying_Tags: ['Скупает только с тегами', 'Buys only with tags'],
  Buying_Quality: ['Скупает только качества', 'Buys only quality'],
  Buying_Tier: ['Скупает тир от', 'Buys tier from'],
  can_repair: ['Чинит', 'Repairs'],
  Repair_Prices_Base: ['Цена починки (множитель)', 'Repair price factor'],
  Price_Fluctuations: ['Цены колеблются с поселением', 'Prices follow the settlement'],
  Trade_Hovers: ['Подсказки торговли', 'Trade hovers'],
  can_trade_array: ['Торгует: утро, день, вечер, ночь (1/0)', 'Trades: morning, day, evening, night (1/0)'],
};

function settingLabel(key) {
  if (SETTING_LABEL[key]) return tl(SETTING_LABEL[key][0], SETTING_LABEL[key][1]);
  let m = key.match(/^(\w+?)_BP_Mod$/);
  if (m) return tl('Спрос на ' + m[1] + ', надбавка', m[1] + ' demand bonus');
  m = key.match(/^(\w+?)_BP$/);
  if (m) return tl('Спрос на ' + m[1] + ' (множитель цены скупки)', m[1] + ' demand (buying factor)');
  m = key.match(/^(\w+?)_SP_Mod$/);
  if (m) return tl('Наценка на ' + m[1], m[1] + ' price factor');
  return key;
}

const fmt = (v) => (v === undefined || v === null ? '-' : Array.isArray(v) ? v.join(', ')
  : typeof v === 'object' && 'add' in v ? (v.add >= 0 ? '+' : '') + v.add + tl(' к родителю', ' to the parent') : String(v));

// Reads what was typed as the same kind of value as the base.
function parseLike(text, like) {
  text = String(text).trim();
  if (Array.isArray(like)) {
    const parts = text.length ? text.split(',').map((s) => s.trim()).filter((s) => s.length) : [];
    return like.length && typeof like[0] === 'number' ? parts.map(Number) : parts;
  }
  if (typeof like === 'boolean') return text === 'true' || text === '1';
  if (typeof like === 'number' || (like && typeof like === 'object')) {
    const n = Number(text.replace(',', '.'));
    return Number.isFinite(n) ? n : like;
  }
  if (like === undefined && /^-?\d+(\.\d+)?$/.test(text)) return Number(text);
  return text;
}

function settingsSection(t, m, base, redraw) {
  const box = el('div', { class: 'tr-section' },
    el('h3', { class: 'section-head', text: tl('Торговля', 'Trading') }));
  const table = el('div', { class: 'tr-settings' });
  const keys = Object.keys(m.settings).sort((a, b) => settingLabel(a).localeCompare(settingLabel(b)));
  for (const key of keys) {
    const v = m.settings[key];
    const b = baseSetting(t, base, key);
    const changed = !same(v, b);
    const input = typeof v === 'boolean'
      ? el('input', { type: 'checkbox', checked: v, onchange: (ev) => { m.settings[key] = ev.target.checked; redraw(); } })
      : el('input', {
        type: 'text', class: 'tr-input', value: v && typeof v === 'object' && !Array.isArray(v) ? '' : fmt(v),
        placeholder: v && typeof v === 'object' && !Array.isArray(v) ? fmt(v) : '',
        onchange: (ev) => { m.settings[key] = parseLike(ev.target.value, b !== undefined ? b : v); redraw(); },
      });
    table.append(el('div', { class: 'tr-setting' + (changed ? ' changed' : '') },
      el('span', { class: 'tr-setting-text', title: key },
        el('span', { class: 'tr-setting-label' }, changed ? el('span', { class: 'dot' }) : null, settingLabel(key)),
        el('span', { class: 'mono hint', text: key })),
      input,
      el('span', { class: 'hint', text: tl('в игре: ', 'game: ') + fmt(b) }),
      el('button', {
        class: 'btn ghost small', title: tl('Как в игре', 'As in the game'), disabled: !changed,
        onclick: () => {
          if (b === undefined) delete m.settings[key]; else m.settings[key] = clone(b);
          redraw();
        },
      }, '↺')));
  }
  box.append(table);

  const all = (T.data.settings || []).filter((k) => !(k in m.settings));
  const add = el('select', {
    class: 'tr-add',
    onchange: (ev) => {
      const key = ev.target.value;
      if (!key) return;
      const ak = addedKey(t.id);
      if (!addedSettings.has(ak)) addedSettings.set(ak, new Set());
      addedSettings.get(ak).add(key);
      const b = baseSetting(t, base, key);
      m.settings[key] = b !== undefined && !(b && typeof b === 'object' && !Array.isArray(b)) ? clone(b) : 0;
      redraw();
    },
  }, el('option', { value: '', text: tl('+ Настройка…', '+ Setting…') }),
  ...all.sort((a, b) => settingLabel(a).localeCompare(settingLabel(b))).map((k) => el('option', { value: k, text: settingLabel(k) + '  (' + k + ')' })));
  box.append(el('div', { class: 'addbar' }, add));
  return box;
}

function pairInput(pair, onChange, step) {
  const a = el('input', { type: 'number', step: step || 1, value: pair[0], onchange: (ev) => { pair[0] = Number(ev.target.value) || 0; if (pair[1] < pair[0]) pair[1] = pair[0]; onChange(); } });
  const b = el('input', { type: 'number', step: step || 1, value: pair[1], onchange: (ev) => { pair[1] = Number(ev.target.value) || 0; if (pair[1] < pair[0]) pair[0] = pair[1]; onChange(); } });
  return el('span', { class: 'field' }, a, el('span', { class: 'dash', text: '-' }), b);
}

function moneySection(m, base, redraw) {
  const box = el('div', { class: 'tr-section' },
    el('h3', { class: 'section-head', text: tl('Деньги и объём товара', 'Money and stock size') }));
  const row = (label, key, step, def) => {
    const v = m[key];
    const changed = !same(v, base[key]);
    return el('div', { class: 'tr-setting' + (changed ? ' changed' : '') },
      el('span', { class: 'tr-setting-label' }, changed ? el('span', { class: 'dot' }) : null, label),
      v ? pairInput(v, redraw, step)
        : el('button', { class: 'btn small', onclick: () => { m[key] = clone(def); redraw(); } }, tl('задать', 'set')),
      el('span', { class: 'hint', text: tl('в игре: ', 'game: ') + (base[key] ? base[key].join('-') : tl('от родителя', 'parent\'s')) }),
      el('button', { class: 'btn ghost small', disabled: !changed, onclick: () => { m[key] = clone(base[key]); redraw(); } }, '↺'));
  };
  box.append(row(tl('Деньги после пополнения, кроны', 'Money after restock, crowns'), 'gold', 10, [100, 200]),
    row(tl('Объём товара (множитель)', 'Stock size (factor)'), 'stock_size', 0.01, [1, 1]));
  return box;
}

function buyingSection(m, base, redraw) {
  const box = el('div', { class: 'tr-section' },
    el('h3', { class: 'section-head', text: tl('Скупает', 'Buys') }));
  const changed = !same(m.buying, base.buying);
  if (!m.buying) {
    box.append(el('div', { class: 'hint', text: tl('Своих правил скупки нет: как у родителя.', 'No buying rules of its own: the parent\'s.') }),
      el('button', { class: 'btn small', onclick: () => { m.buying = { categories: [], objects: [], materials: [], prices: [] }; redraw(); } },
        tl('Задать скупку', 'Set buying')));
    return box;
  }
  const b = m.buying;
  if (changed) box.append(el('div', { class: 'tr-changed-note' }, el('span', { class: 'dot' }), tl('изменено', 'changed'),
    el('button', { class: 'btn ghost small', onclick: () => { m.buying = clone(base.buying); redraw(); } }, tl('↺ как в игре', '↺ as in the game'))));

  const cats = el('div', { class: 'chips' });
  b.categories.forEach((c, i) => cats.append(el('span', { class: 'chip' }, el('span', { class: 'chip-name', text: c }),
    el('button', { class: 'chip-x', onclick: () => { b.categories.splice(i, 1); redraw(); } }, '✕'))));
  const catInput = el('input', { type: 'text', class: 'tr-input small', list: 'trBuyCats', placeholder: tl('+ категория', '+ category'),
    onchange: (ev) => { const v = ev.target.value.trim(); if (v && !b.categories.includes(v)) { b.categories.push(v); redraw(); } } });
  cats.append(catInput);
  box.append(el('div', { class: 'tr-sub', text: tl('Категории', 'Categories') }), cats);

  const objs = el('div', { class: 'chips' });
  b.objects.forEach((o, i) => objs.append(itemChip(o, () => { b.objects.splice(i, 1); redraw(); })));
  objs.append(el('button', { class: 'chip add', onclick: () => pickInv((id) => { b.objects.push(id); redraw(); }) }, tl('+ предмет', '+ item')));
  box.append(el('div', { class: 'tr-sub', text: tl('Отдельные предметы', 'Single items') }), objs);

  const prices = el('div', { class: 'tr-pairs' });
  b.prices.forEach((p, i) => prices.append(el('span', { class: 'tr-pair' },
    el('input', { type: 'text', class: 'tr-input small', value: p[0], list: 'trBuyCats', onchange: (ev) => { p[0] = ev.target.value.trim(); redraw(); } }),
    el('input', { type: 'number', value: p[1], onchange: (ev) => { p[1] = Number(ev.target.value) || 0; redraw(); } }),
    el('button', { class: 'btn ghost small danger', onclick: () => { b.prices.splice(i, 1); redraw(); } }, '✕'))));
  prices.append(el('button', { class: 'btn small', onclick: () => { b.prices.push(['weapon', 0]); redraw(); } }, '+'));
  box.append(el('div', { class: 'tr-sub', text: tl('Поправка цены скупки по категории, %', 'Buying price change per category, %') }), prices);

  const mats = el('div', { class: 'tr-pairs' });
  b.materials.forEach((p, i) => mats.append(el('span', { class: 'tr-pair' },
    el('input', { type: 'text', class: 'tr-input small', value: p[0], onchange: (ev) => { p[0] = ev.target.value.trim() || 'all'; redraw(); } }),
    el('input', { type: 'text', class: 'tr-input small', value: p[1], onchange: (ev) => { p[1] = ev.target.value.trim() || 'all'; redraw(); } }),
    el('button', { class: 'btn ghost small danger', onclick: () => { b.materials.splice(i, 1); redraw(); } }, '✕'))));
  mats.append(el('button', { class: 'btn small', onclick: () => { b.materials.push(['all', 'all']); redraw(); } }, '+'));
  box.append(el('div', { class: 'tr-sub', text: tl('Материалы (категория, материал)', 'Materials (category, material)') }), mats);
  return box;
}

/* ------------------------------------------------------------------ stock statements */

const STATEMENT_KINDS = () => [
  ['cat', tl('Категории товара', 'Stock categories')],
  ['obj', tl('Предметы', 'Items')],
  ['single', tl('Разовые товары', 'One-time goods')],
  ['tier', tl('Тир снаряжения', 'Equipment tier')],
  ['if', tl('Условие', 'Condition')],
  ['set', tl('Настройка', 'Setting')],
];

function newStatement(kind) {
  switch (kind) {
    case 'cat': return { t: 'cat', items: [], add: false };
    case 'obj': return { t: 'obj', items: [], add: true };
    case 'single': return { t: 'single', items: [] };
    case 'tier': return { t: 'tier', mode: 'current', min: 1, max: 2 };
    case 'if': return { t: 'if', c: { all: [{ k: 'rep', a: ['amity', 'respect'] }] }, then: [], else: [] };
    case 'set': return { t: 'set', v: 'Equipment_Tier_Min', x: 1 };
    default: return null;
  }
}

const REP_LABEL = { hatred: ['ненависть', 'hatred'], resentment: ['неприязнь', 'resentment'], indifference: ['безразличие', 'indifference'],
  benevolence: ['доброжелательность', 'benevolence'], amity: ['дружба', 'amity'], respect: ['уважение', 'respect'] };
const repName = (k) => { const p = REP_LABEL[k] || [k, k]; return tl(p[0], p[1]); };

const TERM_KINDS = () => ({
  rep: tl('репутация поселения', 'settlement reputation'),
  quest: tl('квест выполнен', 'quest complete'),
  upgrade: tl('улучшение каравана есть', 'caravan upgrade built'),
  perk: tl('перк поселения есть', 'settlement perk'),
  race: tl('раса персонажа', 'character race'),
  dialogue: tl('реплика сказана', 'dialogue done'),
  loyalty: tl('верность спутника от', 'follower loyalty from'),
  dc: tl('режим «Подземелья»', 'Dungeons mode'),
  raw: tl('код', 'code'),
});

function conditionEditor(st, redraw) {
  if (typeof st.c === 'string') st.c = { all: [{ k: 'raw', a: st.c }] };
  const terms = st.c.all;
  const box = el('div', { class: 'tr-cond' }, el('span', { class: 'tr-kw', text: tl('если', 'if') }));
  terms.forEach((term, i) => {
    if (i > 0) box.append(el('span', { class: 'tr-kw', text: tl('и', 'and') }));
    const t = el('span', { class: 'tr-term' + (term.not ? ' not' : '') });
    t.append(el('button', { class: 'btn ghost small', title: tl('НЕ', 'NOT'), onclick: () => { term.not = !term.not || undefined; if (!term.not) delete term.not; redraw(); } },
      term.not ? tl('не', 'not') : '¬'));
    t.append(el('span', { class: 'tr-term-kind', text: TERM_KINDS()[term.k] || term.k }));
    if (term.k === 'rep') {
      const set = new Set(Array.isArray(term.a) ? term.a : [term.a]);
      for (const k of T.data.repTiers) {
        t.append(el('label', { class: 'tr-rep' }, el('input', {
          type: 'checkbox', checked: set.has(k),
          onchange: (ev) => { if (ev.target.checked) set.add(k); else set.delete(k); term.a = T.data.repTiers.filter((x) => set.has(x)); redraw(); },
        }), repName(k)));
      }
    } else if (term.k === 'raw') {
      t.append(el('input', { type: 'text', class: 'tr-input mono wide', value: term.a, onchange: (ev) => { term.a = ev.target.value; redraw(); } }));
    } else if (term.k !== 'dc') {
      t.append(el('input', { type: term.k === 'loyalty' ? 'number' : 'text', class: 'tr-input', value: term.a,
        onchange: (ev) => { term.a = term.k === 'loyalty' ? Number(ev.target.value) || 0 : ev.target.value.trim(); redraw(); } }));
    }
    t.append(el('button', { class: 'chip-x', onclick: () => { terms.splice(i, 1); redraw(); } }, '✕'));
    box.append(t);
  });
  box.append(el('select', {
    class: 'tr-add small',
    onchange: (ev) => {
      const k = ev.target.value;
      if (!k) return;
      terms.push(k === 'rep' ? { k, a: ['amity', 'respect'] } : k === 'loyalty' ? { k, a: 50 } : k === 'dc' ? { k } : { k, a: '' });
      redraw();
    },
  }, el('option', { value: '', text: tl('+ и…', '+ and…') }), ...Object.entries(TERM_KINDS()).map(([k, v]) => el('option', { value: k, text: v }))));
  return box;
}

function countInputs(n, redraw) {
  return pairInput(n, redraw, 1);
}

function statementView(st, list, index, redraw, parentId) {
  const side = el('div', { class: 'row-side' },
    el('button', { class: 'btn ghost small', disabled: index === 0, onclick: () => { list.splice(index - 1, 0, list.splice(index, 1)[0]); redraw(); } }, '↑'),
    el('button', { class: 'btn ghost small', disabled: index === list.length - 1, onclick: () => { list.splice(index + 1, 0, list.splice(index, 1)[0]); redraw(); } }, '↓'),
    el('button', { class: 'btn ghost small danger', onclick: () => { list.splice(index, 1); redraw(); } }, '✕'));
  const main = el('div', { class: 'row-main' });
  const head = (cls, text) => el('div', {}, el('span', { class: 'row-kind ' + cls, text }));

  switch (st.t) {
    case 'inherited':
      main.append(el('div', { class: 'hint' }, tl('Сначала - товар родителя ', 'First, the parent\'s stock '), el('span', { class: 'mono', text: parentId || '' })));
      break;

    case 'cat': {
      main.append(head('item', tl('категории', 'categories')),
        el('label', { class: 'tr-mode' }, el('input', { type: 'checkbox', checked: !!st.add, onchange: (ev) => { st.add = ev.target.checked; redraw(); } }),
          tl(' дописать к списку (иначе список начинается заново)', ' add to the list (else the list starts over)')));
      const rows = el('div', { class: 'tr-items' });
      st.items.forEach((it, i) => rows.append(el('div', { class: 'tr-item' },
        el('input', { type: 'text', class: 'tr-input', value: it.c, list: 'trSellCats', onchange: (ev) => { it.c = ev.target.value.trim(); redraw(); } }),
        countInputs(it.n, redraw),
        el('button', { class: 'btn ghost small danger', onclick: () => { st.items.splice(i, 1); redraw(); } }, '✕'))));
      rows.append(el('button', { class: 'btn small', onclick: () => { st.items.push({ c: 'weapon', n: [1, 1] }); redraw(); } }, tl('+ категория', '+ category')));
      main.append(rows, el('div', { class: 'hint', text: tl('Число - сколько вещей категории в товаре (для снаряжения - по типу).', 'Count: how many of the category go into the stock.') }));
      break;
    }

    case 'obj': {
      const persist = st.list === 'persist';
      main.append(head('item', persist ? tl('всегда в продаже', 'always in stock') : tl('предметы', 'items')));
      if (!persist) {
        main.append(el('label', { class: 'tr-mode' }, el('input', { type: 'checkbox', checked: !!st.add, onchange: (ev) => { st.add = ev.target.checked; redraw(); } }),
          tl(' дописать к списку (иначе список начинается заново)', ' add to the list (else the list starts over)')));
      }
      const rows = el('div', { class: 'tr-items' });
      st.items.forEach((it, i) => rows.append(el('div', { class: 'tr-item' },
        itemChip(it.i, null, () => {
          if (typeof it.i === 'object') return;
          pickInv((id) => { it.i = id; redraw(); });
        }),
        countInputs(it.n, redraw),
        typeof it.i === 'object'
          ? el('button', { class: 'btn ghost small', title: tl('добавить вариант', 'add an option'), onclick: () => pickInv((id) => { it.i.one_of.push(id); redraw(); }) }, '+')
          : el('button', { class: 'btn ghost small', title: tl('сделать «один из»', 'make "one of"'), onclick: () => { it.i = { one_of: [it.i] }; redraw(); } }, '⧉'),
        el('button', { class: 'btn ghost small danger', onclick: () => { st.items.splice(i, 1); redraw(); } }, '✕'))));
      rows.append(el('span', {},
        el('button', { class: 'btn small', onclick: () => pickInv((id) => { st.items.push({ i: id, n: [1, 1] }); redraw(); }) }, tl('+ предмет', '+ item')),
        el('button', { class: 'btn small', onclick: () => pickEquipment((name) => { st.items.push({ i: name, n: [1, 1] }); redraw(); }) }, tl('+ снаряжение по названию', '+ equipment by name'))));
      main.append(rows);
      break;
    }

    case 'single': {
      main.append(head('weapon', tl('разовые товары', 'one-time goods')),
        el('div', { class: 'hint', text: tl('По одному, пока не куплены: купленный больше не появится.', 'One each until bought; once bought, gone for good.') }));
      const chips = el('div', { class: 'chips' });
      st.items.forEach((it, i) => chips.append(itemChip(it, () => { st.items.splice(i, 1); redraw(); })));
      chips.append(el('button', { class: 'chip add', onclick: () => pickInv((id) => { st.items.push(id); redraw(); }) }, tl('+ предмет', '+ item')));
      main.append(chips);
      break;
    }

    case 'tier': {
      main.append(head('gold', tl('тир снаряжения', 'equipment tier')));
      const mode = el('select', { onchange: (ev) => {
        if (ev.target.value === 'current') { list[index] = { t: 'tier', mode: 'current', min: 1, max: 2 }; }
        else { const by = {}; for (const k of T.data.repTiers) by[k] = 1; list[index] = { t: 'tier', mode: 'rep', by, min_only: false }; }
        redraw();
      } },
      el('option', { value: 'current', text: tl('один, текущий (база + бонусы поселения), в пределах', 'one, the current (base + settlement bonuses), within'), selected: st.mode === 'current' }),
      el('option', { value: 'rep', text: tl('по репутации поселения', 'by settlement reputation'), selected: st.mode === 'rep' }));
      main.append(mode);
      if (st.mode === 'current') {
        main.append(pairInput([st.min, st.max], () => {}, 1));
        const inputs = main.querySelectorAll('input[type=number]');
        inputs[0].onchange = (ev) => { st.min = Number(ev.target.value) || 1; redraw(); };
        inputs[1].onchange = (ev) => { st.max = Number(ev.target.value) || 1; redraw(); };
      } else {
        const grid = el('div', { class: 'tr-rep-grid' });
        for (const k of T.data.repTiers) {
          grid.append(el('span', { class: 'tr-rep-cell' }, el('span', { text: repName(k) }),
            el('input', { type: 'number', min: 1, max: 5, value: st.by[k] ?? '', placeholder: '-',
              onchange: (ev) => { const v = ev.target.value === '' ? undefined : Number(ev.target.value); if (v === undefined) delete st.by[k]; else st.by[k] = v; redraw(); } })));
        }
        main.append(grid, el('label', { class: 'tr-mode' }, el('input', { type: 'checkbox', checked: !!st.min_only, onchange: (ev) => { st.min_only = ev.target.checked; redraw(); } }),
          tl(' только нижняя граница (тир «от»)', ' lower bound only (tier "from")')));
      }
      break;
    }

    case 'set': {
      main.append(head('gold', tl('настройка', 'setting')), el('span', { class: 'tr-set' },
        el('select', { onchange: (ev) => { st.v = ev.target.value; redraw(); } },
          ...['Equipment_Tier_Min', 'Equipment_Tier_Max', ...T.data.settings.filter((k) => k !== 'Equipment_Tier_Min')]
            .map((k) => el('option', { value: k, text: settingLabel(k) + ' (' + k + ')', selected: k === st.v }))),
        el('span', { text: ' = ' }),
        el('input', { type: 'text', class: 'tr-input', value: fmt(st.x), onchange: (ev) => { st.x = parseLike(ev.target.value, st.x); redraw(); } })));
      break;
    }

    case 'if': {
      main.append(conditionEditor(st, redraw));
      main.append(el('div', { class: 'tr-branch' }, statementList(st.then, redraw, parentId)));
      if (!st.else) st.else = [];
      if (st.else.length) {
        main.append(el('div', { class: 'tr-kw', text: tl('иначе', 'else') }), el('div', { class: 'tr-branch' }, statementList(st.else, redraw, parentId)));
      } else {
        main.append(el('select', {
          class: 'tr-add small',
          onchange: (ev) => { const s = newStatement(ev.target.value); if (s) { st.else.push(s); redraw(); } },
        }, el('option', { value: '', text: tl('+ иначе…', '+ else…') }), ...STATEMENT_KINDS().map(([k, v]) => el('option', { value: k, text: v }))));
      }
      return el('div', { class: 'row tr-if' }, main, side);
    }

    case 'raw':
    default:
      main.append(head('raw', tl('код', 'custom logic')), el('pre', { class: 'rawcode', text: st.code || JSON.stringify(st) }),
        el('div', { class: 'hint', text: tl('Редактор это не разбирает и переносит в мод как есть. Можно удалить.', 'Not parsed: carried into the mod as it is. Can be removed.') }));
      return el('div', { class: 'row raw' }, main, side);
  }
  return el('div', { class: 'row' }, main, side);
}

function statementList(list, redraw, parentId) {
  const box = el('div', { class: 'rows' });
  list.forEach((st, i) => box.append(statementView(st, list, i, redraw, parentId)));
  box.append(el('div', { class: 'addbar' }, el('select', {
    class: 'tr-add',
    onchange: (ev) => { const s = newStatement(ev.target.value); if (s) { list.push(s); redraw(); } },
  }, el('option', { value: '', text: tl('+ Добавить…', '+ Add…') }), ...STATEMENT_KINDS().map(([k, v]) => el('option', { value: k, text: v })))));
  return box;
}

function stockSection(title, hint, m, base, key, t, redraw) {
  const box = el('div', { class: 'tr-section' }, el('h3', { class: 'section-head', text: title }));
  if (hint) box.append(el('div', { class: 'hint', text: hint }));
  const changed = !same(m[key], base[key]);
  if (changed) box.append(el('div', { class: 'tr-changed-note' }, el('span', { class: 'dot' }), tl('изменено', 'changed'),
    el('button', { class: 'btn ghost small', onclick: () => { m[key] = clone(base[key]); redraw(); } }, tl('↺ как в игре', '↺ as in the game'))));
  if (!m[key]) {
    box.append(el('button', { class: 'btn small', onclick: () => { m[key] = key === 'stock' ? [{ t: 'inherited' }] : []; redraw(); } },
      tl('Задать свой товар', 'Give it a stock of its own')));
    return box;
  }
  box.append(statementList(m[key], redraw, t.parent));
  return box;
}

/* ------------------------------------------------------------------ pages */

function modeBanner() {
  return isDcMode()
    ? el('div', { class: 'notice tr-dc' }, tl(
      'Режим «Подземелья»: правки пишутся в его раздел (dungeon_crawl). «Как в игре» здесь - обычная игра с правками мода. В режиме есть только Бринн.',
      'Dungeons mode: edits go to its own section (dungeon_crawl). "As in the game" here is the normal game with the mod\'s edits. The mode has Brynn only.'))
    : null;
}

function datalists() {
  const out = [];
  if (!document.getElementById('trSellCats')) out.push(el('datalist', { id: 'trSellCats' }, ...(T.data.sellCategories || []).map((c) => el('option', { value: c }))));
  if (!document.getElementById('trBuyCats')) out.push(el('datalist', { id: 'trBuyCats' }, ...(T.data.buyCategories || []).map((c) => el('option', { value: c }))));
  return out;
}

function renderTraderList() {
  tradersLoad().then(() => {
    const view = $('#view');
    if (!T.view.town && isDcMode()) T.view.town = 'Brynn';
    const towns = [...new Set(T.data.traders.map((t) => t.town))].sort((a, b) => townName(a).localeCompare(townName(b)));
    const q = T.view.q.toLowerCase();
    const shown = T.data.traders.filter((t) => {
      if (T.view.town && t.town !== T.view.town) return false;
      if (T.view.changed && !isTraderChanged(t.id, isDcMode())) return false;
      if (!q) return true;
      return [t.id, t.name.ru, t.name.en, t.occupation, t.town].some((s) => (s || '').toLowerCase().includes(q));
    });

    const head = el('div', { class: 'bal-head' },
      el('h1', { text: tl('Торговцы', 'Traders') }),
      el('span', { class: 'bal-count', text: shown.length + ' / ' + T.data.traders.length }),
      el('div', { class: 'bal-tools' },
        el('input', { type: 'search', value: T.view.q, placeholder: tl('Имя, объект, профессия…', 'Name, object, occupation…'),
          oninput: (ev) => { T.view.q = ev.target.value; renderTraderList(); } }),
        el('select', { onchange: (ev) => { T.view.town = ev.target.value; renderTraderList(); } },
          el('option', { value: '', text: tl('Все поселения', 'All towns'), selected: !T.view.town }),
          ...towns.map((k) => el('option', { value: k, text: townName(k), selected: k === T.view.town }))),
        el('label', {}, el('input', { type: 'checkbox', checked: T.view.changed, onchange: (ev) => { T.view.changed = ev.target.checked; renderTraderList(); } }),
          tl(' только изменённые', ' changed only'))));

    const groups = new Map();
    for (const t of shown) {
      if (!groups.has(t.town)) groups.set(t.town, []);
      groups.get(t.town).push(t);
    }
    const body = el('div', { class: 'tr-groups' });
    for (const town of [...groups.keys()].sort((a, b) => townName(a).localeCompare(townName(b)))) {
      const grid = el('div', { class: 'tr-grid' });
      // Traders with stock of their own first, then the townsfolk who only buy or carry a coin.
      const rank = (x) => (x.stock || (x.create && x.create.stock) ? 0 : 1);
      for (const t of groups.get(town).sort((a, b) => rank(a) - rank(b) || traderName(a).localeCompare(traderName(b)))) {
        const changed = isTraderChanged(t.id, isDcMode());
        grid.append(el('a', { class: 'tr-tile' + (changed ? ' changed' : ''), href: '#/traders/' + encodeURIComponent(t.id) },
          el('div', { class: 'tr-pic' }, iconNode(t.icon, traderName(t))),
          el('div', { class: 'tr-tile-name' }, changed ? el('span', { class: 'dot' }) : null, traderName(t)),
          el('div', { class: 'hint mono', text: t.id }),
          t.occupation ? el('div', { class: 'hint', text: t.occupation }) : null));
      }
      body.append(el('h2', { class: 'section-head', text: townName(town) + ' · ' + groups.get(town).length }), grid);
    }
    view.replaceChildren(head, modeBanner() || '', body);
  });
}

function renderTrader(id) {
  tradersLoad().then(() => {
    const t = T.byId.get(id);
    const view = $('#view');
    if (!t) { view.replaceChildren(el('div', { class: 'empty-state', text: tl('Нет такого торговца: ', 'No such trader: ') + id })); return; }

    const m = effectiveOf(t);
    const base = baseOf(t);
    keepAddedSettings(t, m, base);
    const redraw = () => { commitTrader(t, m); renderTrader(id); };

    const dc = isDcMode();
    const changed = isTraderChanged(t.id, dc);
    const head = el('div', { class: 'tr-head' },
      el('a', { class: 'btn ghost small', href: '#/traders' }, tl('← Торговцы', '← Traders')),
      el('div', { class: 'tr-pic big' }, iconNode(t.icon, traderName(t))),
      el('div', {},
        el('h1', { text: traderName(t) }),
        el('div', { class: 'hint' }, el('span', { class: 'mono', text: t.id }), ' · ', townName(t.town),
          t.parent ? ' · ' + tl('родитель ', 'parent ') : '', t.parent ? el('span', { class: 'mono', text: t.parent }) : null,
          t.occupation ? ' · ' + t.occupation : '')),
      el('div', { class: 'hero-actions' },
        el('button', {
          class: 'btn small danger', disabled: !changed,
          onclick: () => {
            if (!confirm(dc ? tl('Вернуть торговца в режиме к обычной игре?', 'Reset this trader in the mode to the normal game?')
              : tl('Вернуть торговца к игре? Все правки (и правки мода) пропадут.', 'Reset this trader to the game? Every edit, the mod\'s too, is lost.'))) return;
            delete overridesOf(dc)[t.id];
            balanceSave();
            renderTrader(id);
          },
        }, dc ? tl('Как в обычной игре', 'As in the normal game') : tl('Как в игре', 'Reset to the game'))));

    const left = el('div', { class: 'tr-col' },
      settingsSection(t, m, base, redraw), moneySection(m, base, redraw), buyingSection(m, base, redraw));
    const right = el('div', { class: 'tr-col' },
      stockSection(tl('Товар при каждом пополнении', 'Stock, at every restock'),
        tl('Событие пополнения торговца (Other_19): игра набирает товар из этих списков, когда открывается торговля после срока пополнения.',
          'The trader\'s user event 9: the restock draws from these lists when trading opens after the restock time.'),
        m, base, 'stock', t, redraw));
    if (m.create_stock || base.create_stock) {
      right.append(stockSection(tl('Товар, заданный при создании', 'Stock set at creation'),
        tl('Списки из Create: у торговцев без своего события пополнения это весь их товар.', 'Lists from Create: for traders without a restock event of their own, this is all their stock.'),
        m, base, 'create_stock', t, redraw));
    }
    view.replaceChildren(...datalists(), head, modeBanner() || '', el('div', { class: 'tr-page' }, left, right));
  });
}
