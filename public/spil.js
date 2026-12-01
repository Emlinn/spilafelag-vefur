// Spilin: collection (binders + tags), wishlist with club matches, and the club binder.
// SÝNISHORN: everything runs on made-up data in memory; nothing is saved yet.

import { CARDS } from './spil-synishorn.js';
import { parseList, mergeRows } from './spil-listi.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const R = (k) => $(`[data-r="${k}"]`);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const byName = Object.fromEntries(CARDS.map((c) => [c.name, c]));
const card = (n) => byName[n];
const shortName = (n) => n.split(',')[0];

// Prices: Cardmarket's euro price from Scryfall, in krónur at the ECB rate (/api/gengi).
// Under 1.000 kr. rounded to tens, above that to fifties: these are guides, not quotes.
let RATE = null; // { eur_isk, date }
const eurOf = (k, foil = false) => Number(foil ? (k.eurFoil ?? k.eur) : (k.eur ?? k.eurFoil)) || 0;
const kr = (eur) => {
  if (!RATE || !eur) return '';
  const n = eur * RATE.eur_isk;
  const r = Math.max(10, n < 1000 ? Math.round(n / 10) * 10 : Math.round(n / 50) * 50);
  return `${String(r).replace(/\B(?=(\d{3})+(?!\d))/g, '.')} kr.`;
};
const priceOf = (name, foil = false) => kr(eurOf(card(name), foil));

/* ── sample data ──────────────────────────────────────────────────── */

const ME = 'Emil';
let nextId = 1;
const binders = [
  { id: 'skipti', name: 'Skiptimappa', kind: 'trade', visible: true },
  { id: 'geymsla', name: 'Geymsla', kind: 'box', visible: false },
  { id: 'atraxa', name: 'Atraxa — superfriends', kind: 'deck', visible: true },
  { id: 'krenko', name: 'Krenko goblínar', kind: 'deck', visible: false },
];
const TAGS = ['Commander staple', 'Dýrt', 'Fyrir byrjendur', 'Selst ekki'];
const cp = (name, binder, qty = 1, extra = {}) => ({ id: nextId++, name, binder, qty, foil: false, cond: 'NM', tags: [], ...extra });
const copies = [
  cp('Cyclonic Rift', 'skipti'), cp('Smothering Tithe', 'skipti', 1, { foil: true, tags: ['Dýrt'] }),
  cp('Dockside Extortionist', 'skipti', 1, { tags: ['Dýrt'] }), cp('Esper Sentinel', 'skipti', 2),
  cp("Teferi's Protection", 'skipti'), cp('Skullclamp', 'skipti', 1, { cond: 'LP' }), cp('Lightning Bolt', 'skipti', 4, { tags: ['Fyrir byrjendur'] }),
  cp('Sol Ring', 'geymsla', 3, { tags: ['Commander staple'] }), cp('Arcane Signet', 'geymsla', 4, { tags: ['Commander staple'] }),
  cp('Command Tower', 'geymsla', 3, { tags: ['Commander staple'] }), cp('Counterspell', 'geymsla', 2, { tags: ['Fyrir byrjendur'] }),
  cp('Llanowar Elves', 'geymsla', 4, { tags: ['Fyrir byrjendur'] }), cp('Birds of Paradise', 'geymsla', 1, { cond: 'MP' }),
  cp("Atraxa, Praetors' Voice", 'atraxa', 1, { foil: true, tags: ['Selst ekki'] }), cp('Doubling Season', 'atraxa', 1, { tags: ['Dýrt'] }),
  cp('Rhystic Study', 'atraxa', 1, { tags: ['Commander staple'] }), cp('Swords to Plowshares', 'atraxa'), cp('Sol Ring', 'atraxa'),
  cp('Arcane Signet', 'atraxa'), cp('Command Tower', 'atraxa'), cp('Anguished Unmaking', 'atraxa'), cp('The Great Henge', 'atraxa', 1, { tags: ['Dýrt'] }),
  cp('Krenko, Mob Boss', 'krenko', 1, { tags: ['Selst ekki'] }), cp('Goblin Matron', 'krenko'), cp('Skullclamp', 'krenko'),
  cp('Deflecting Swat', 'krenko'), cp('Sol Ring', 'krenko'),
];
const club = [
  { name: 'Haukur', c: '#e7c86a', showsAll: true,
    trade: [['Demonic Tutor', 1], ['Thoughtseize', 2], ['Swords to Plowshares', 3]],
    other: [['Sheoldred, the Apocalypse', 1, 'Edgar Markov'], ['Jeweled Lotus', 1, 'Edgar Markov']],
    wants: ['Cyclonic Rift', 'Sol Ring', 'Esper Sentinel'] },
  { name: 'Katla', c: '#9fd8f0', showsAll: false,
    trade: [['Fierce Guardianship', 1], ['Birds of Paradise', 2], ['Ragavan, Nimble Pilferer', 1]],
    other: [], wants: ['Smothering Tithe', 'Lightning Bolt'] },
  { name: 'Jón Örn', c: '#d6aaf0', showsAll: true,
    trade: [['Mana Crypt', 1], ['Deflecting Swat', 1], ['Counterspell', 3]],
    other: [['The Great Henge', 1, 'Geymsla'], ['Doubling Season', 1, 'Chulane']], wants: ['Dockside Extortionist'] },
  { name: 'Sigga', c: '#8fe0a8', showsAll: false,
    trade: [['Jeweled Lotus', 1], ['Sheoldred, the Apocalypse', 1], ['Llanowar Elves', 4]],
    other: [], wants: [] },
];
const wishlist = [
  { name: 'Demonic Tutor', qty: 1, high: true }, { name: 'Ragavan, Nimble Pilferer', qty: 1, high: true },
  { name: 'Mana Crypt', qty: 1, high: true }, { name: 'Sheoldred, the Apocalypse', qty: 1, high: false },
  { name: 'Fierce Guardianship', qty: 1, high: false }, { name: 'Doubling Season', qty: 1, high: false, note: 'Í Krenko-stokkinn? Nei, í næsta.' },
  { name: 'Thoughtseize', qty: 2, high: false }, { name: 'Craterhoof Behemoth', qty: 1, high: false },
];
const interestIn = [
  { who: 'Haukur', name: 'Cyclonic Rift', when: 'í gær' },
  { who: 'Katla', name: 'Smothering Tithe', when: 'fyrir 3 dögum' },
];
const sent = new Set(); // `${owner}|${card}` I've said I'm interested in

/* ── state ────────────────────────────────────────────────────────── */

const st = { tab: 'safn', binder: 'all', view: 'grid', q: '', tags: new Set(), sel: new Set(), cq: '', scope: 'trade', person: null };
const memberColor = (n) => club.find((m) => m.name === n)?.c ?? '#ccc';
const initials = (n) => n.split(' ').map((w) => w[0]).join('').slice(0, 2);
const av = (n) => `<span class="av" style="--c:${memberColor(n)}" aria-hidden="true">${esc(initials(n))}</span>`;
const binderOf = (id) => binders.find((b) => b.id === id);
const inTrade = (name) => copies.some((c) => c.name === name && c.binder === 'skipti');
const tradeQty = (name) => copies.filter((c) => c.name === name && c.binder === 'skipti').reduce((a, c) => a + c.qty, 0);
const ownedQty = (name) => copies.filter((c) => c.name === name).reduce((a, c) => a + c.qty, 0);
const wantedBy = (name) => club.filter((m) => m.wants.includes(name)).map((m) => m.name);
const owners = (name, scope = 'all') => club.flatMap((m) => [
  ...m.trade.filter(([n]) => n === name).map(([, q]) => ({ who: m.name, qty: q, trade: true })),
  ...(scope === 'all' && m.showsAll ? m.other.filter(([n]) => n === name).map(([, q, where]) => ({ who: m.name, qty: q, trade: false, where })) : []),
]);

function toast(msg) {
  const t = R('toast');
  t.textContent = msg; t.hidden = false;
  clearTimeout(toast.t); toast.t = setTimeout(() => { t.hidden = true; }, 3200);
}

/* ── tabs ─────────────────────────────────────────────────────────── */

function showTab() {
  const t = location.hash.slice(1);
  st.tab = ['safn', 'oskalisti', 'felagsmappa'].includes(t) ? t : 'safn';
  for (const p of $$('.sp-panel')) p.hidden = p.dataset.panel !== st.tab;
  for (const a of $$('.sp-tabs a')) a.setAttribute('aria-current', String(a.dataset.tab === st.tab));
  render();
}
addEventListener('hashchange', showTab);

/* ── collection ───────────────────────────────────────────────────── */

function renderBinders() {
  const count = (id) => copies.filter((c) => id === 'all' || c.binder === id).reduce((a, c) => a + c.qty, 0);
  const item = (id, name, note, dot) => `<li><button class="b" type="button" data-binder="${id}" aria-current="${st.binder === id}">
      <span>${esc(name)}</span><span class="n">${count(id)}</span>${note ? `<small><i class="dot ${dot}"></i>${note}</small>` : ''}</button></li>`;
  const decks = binders.filter((b) => b.kind === 'deck');
  R('binders').innerHTML = [
    item('all', 'Allt safnið', '', ''),
    '<li class="sep" role="presentation"></li>',
    ...binders.filter((b) => b.kind !== 'deck').map((b) => item(b.id, b.name, b.kind === 'trade' ? 'Til skipta · félagar sjá' : b.visible ? 'Félagar sjá' : 'Bara þú', b.kind === 'trade' ? 'trade' : b.visible ? 'on' : '')),
    decks.length ? '<li class="group" role="presentation">Stokkar</li>' : '',
    ...decks.map((b) => item(b.id, b.name, b.visible ? 'Félagar sjá' : 'Bara þú', b.visible ? 'on' : '')),
  ].join('');
}

function renderBinderHead() {
  const el = R('binder-head');
  if (st.binder === 'all') {
    const n = copies.reduce((a, c) => a + c.qty, 0);
    const eur = copies.reduce((a, c) => a + c.qty * eurOf(card(c.name), c.foil), 0);
    el.innerHTML = `<div><h2>Allt safnið</h2><p>${n} spil í ${binders.length} möppum${RATE ? ` · um ${kr(eur)} að markaðsvirði` : ''}</p></div>`;
    return;
  }
  const b = binderOf(st.binder);
  const asked = b.kind === 'trade' ? copies.filter((c) => c.binder === 'skipti' && wantedBy(c.name).length).length : 0;
  el.innerHTML = b.kind === 'trade'
    ? `<div><h2>${esc(b.name)}</h2><p>Það sem þú ert til í að skipta. Allir félagar sjá þessa möppu og hún birtist í Félagsmöppunni.${asked ? ` <b>${asked} spil hér eru á óskalista hjá félögum.</b>` : ''}</p></div>`
    : `<div><h2>${esc(b.name)}</h2><p>${b.kind === 'deck' ? 'Spilin í stokknum. Þau eru ekki til skipta nema þú færir þau í Skiptimöppuna.' : 'Spil sem þú átt en ert ekki að bjóða.'}</p></div>
       <label class="sp-switch"><input type="checkbox" data-a="toggle-visible" ${b.visible ? 'checked' : ''}> Félagar mega sjá möppuna</label>`;
}

function renderTagbar() {
  const used = new Set(copies.filter((c) => st.binder === 'all' || c.binder === st.binder).flatMap((c) => c.tags));
  R('tagbar').innerHTML = TAGS.filter((t) => used.has(t) || st.tags.has(t)).map((t) =>
    `<button class="tag" type="button" data-tag="${esc(t)}" aria-pressed="${st.tags.has(t)}"># ${esc(t)}</button>`).join('');
}

function visibleCopies() {
  const q = st.q.trim().toLowerCase();
  return copies.filter((c) => (st.binder === 'all' || c.binder === st.binder)
    && (!q || c.name.toLowerCase().includes(q) || card(c.name).type.toLowerCase().includes(q))
    && [...st.tags].every((t) => c.tags.includes(t)));
}

// In "Allt safnið" a card shows once (all its copies together); inside a binder each stack shows on its own.
function collectionItems() {
  const list = visibleCopies();
  if (st.binder !== 'all') return list.map((c) => ({ ...c, ids: [c.id], where: '' }));
  const groups = new Map();
  for (const c of list) {
    const g = groups.get(c.name) ?? { name: c.name, qty: 0, foil: false, cond: 'NM', tags: [], ids: [], binderIds: [] };
    g.qty += c.qty; g.foil ||= c.foil; g.ids.push(c.id);
    if (!g.binderIds.includes(c.binder)) g.binderIds.push(c.binder);
    for (const t of c.tags) if (!g.tags.includes(t)) g.tags.push(t);
    groups.set(c.name, g);
  }
  return [...groups.values()].map((g) => ({ ...g, binder: g.binderIds.includes('skipti') ? 'skipti' : g.binderIds[0], where: g.binderIds.map((b) => binderOf(b).name).join(', ') }));
}

function renderCollection() {
  const list = collectionItems();
  const el = R('collection');
  el.classList.toggle('selecting', st.sel.size > 0);
  if (!list.length) {
    el.innerHTML = `<div class="sp-empty">${st.q || st.tags.size ? 'Ekkert spil passar við leitina.' : 'Mappan er tóm. Bættu við spilum eða færðu spil hingað úr annarri möppu.'}</div>`;
    return;
  }
  const badges = (c) => [
    c.qty > 1 ? `<span class="badge">×${c.qty}</span>` : '',
    c.foil ? '<span class="badge foil">Foil</span>' : '',
    c.binder === 'skipti' && wantedBy(c.name).length ? `<span class="badge want">Eftirsótt</span>` : '',
  ].join('');
  if (st.view === 'grid') {
    el.innerHTML = `<div class="sp-grid">${list.map((c) => {
      const k = card(c.name);
      return `<div class="sp-tile${picked(c) ? ' picked' : ''}">
        <input class="sel" type="checkbox" data-sel="${c.ids.join(',')}" ${picked(c) ? 'checked' : ''} aria-label="Velja ${esc(c.name)}">
        <button class="art" type="button" data-card="${esc(c.name)}" aria-label="${esc(c.name)}"><img src="${k.img}" alt="" loading="lazy"><span class="badges">${badges(c)}</span></button>
        <div class="meta"><span class="name">${esc(c.name)}</span>
          <p class="sub">${st.binder === 'all' ? esc(c.where) : `${esc(k.set)} · ${esc(k.num)}${c.cond !== 'NM' ? ` · ${c.cond}` : ''}`}</p>
          ${priceOf(c.name, c.foil) ? `<p class="sub price">${priceOf(c.name, c.foil)}${c.qty > 1 ? '/stk.' : ''}</p>` : ''}
          ${c.tags.length ? `<div class="tags">${c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div>` : ''}</div>
      </div>`;
    }).join('')}</div>`;
  } else {
    el.innerHTML = `<table class="m-table sp-table"><thead><tr><th></th><th>Spil</th><th class="hide-sm">Útgáfa</th><th>Fj.</th><th class="hide-sm">Mappa</th><th class="hide-sm">Merki</th><th class="num hide-sm">Verð stk.</th></tr></thead><tbody>${list.map((c) => {
      const k = card(c.name);
      return `<tr><td><input type="checkbox" data-sel="${c.ids.join(',')}" ${picked(c) ? 'checked' : ''} aria-label="Velja ${esc(c.name)}"></td>
        <td><button class="thumb" type="button" data-card="${esc(c.name)}"><img src="${k.small}" alt="" loading="lazy">${esc(c.name)}${c.foil ? ' <span class="badge foil">Foil</span>' : ''}</button></td>
        <td class="hide-sm">${esc(k.set)} · ${esc(k.num)}${st.binder === 'all' ? '' : `<small>${c.cond}</small>`}</td><td class="num">${c.qty}</td>
        <td class="hide-sm">${esc(c.where || binderOf(c.binder).name)}</td>
        <td class="hide-sm"><div class="tags">${c.tags.map((t) => `<span class="tag">${esc(t)}</span>`).join('')}</div></td>
        <td class="num hide-sm">${priceOf(c.name, c.foil) || '—'}</td></tr>`;
    }).join('')}</tbody></table>`;
  }
}

const picked = (item) => item.ids.every((id) => st.sel.has(id));

function renderSelbar() {
  R('selbar').hidden = st.sel.size === 0;
  R('selcount').textContent = `${st.sel.size} valin`;
}

/* ── card details ─────────────────────────────────────────────────── */

function openCard(name) {
  const k = card(name);
  const mine = copies.filter((c) => c.name === name);
  const own = owners(name);
  const wb = wantedBy(name);
  const onWish = wishlist.some((w) => w.name === name);
  R('detail').innerHTML = `
    <button class="btn small ghost close" type="button" data-close aria-label="Loka">✕</button>
    <img class="big" src="${k.img}" alt="${esc(name)}">
    <div>
      <h2 id="kort-titill">${esc(name)}</h2>
      <p class="facts">${esc(k.type)} · ${esc(k.setName)} (${esc(k.set)} ${esc(k.num)})</p>
      ${RATE && (k.eur || k.eurFoil) ? `<p class="facts price">${[k.eur ? `um ${kr(eurOf(k))}` : '', k.eurFoil ? `foil um ${kr(eurOf(k, true))}` : ''].filter(Boolean).join(' · ')}</p>` : ''}
      ${mine.length ? `<h3>Eintökin þín</h3><ul class="sp-copies">${mine.map((c) => `
        <li><div class="line"><b>${c.qty} ×</b>${c.foil ? '<span class="badge foil">Foil</span>' : ''}<span class="tag">${c.cond}</span>
          <label class="sr-only" for="mv${c.id}">Mappa</label>
          <select id="mv${c.id}" data-move="${c.id}">${binders.map((b) => `<option value="${b.id}" ${b.id === c.binder ? 'selected' : ''}>${esc(b.name)}</option>`).join('')}</select>
          ${c.binder !== 'skipti' ? `<button class="btn tiny ghost" type="button" data-to-trade="${c.id}">Setja 1 í skipti</button>` : ''}</div>
          <div class="line">${c.tags.map((t) => `<button class="tag" type="button" data-untag="${c.id}|${esc(t)}" title="Fjarlægja merki">${esc(t)} <span class="x">✕</span></button>`).join('')}
          <button class="tag add" type="button" data-tagone="${c.id}">+ merki</button></div></li>`).join('')}</ul>`
        : `<h3>Þú átt ekki þetta spil</h3><button class="btn small ${onWish ? 'ghost' : ''}" type="button" data-wish="${esc(name)}" ${onWish ? 'disabled' : ''}>${onWish ? 'Á óskalistanum þínum' : 'Setja á óskalistann'}</button>`}
      ${wb.length ? `<h3>Á óskalista hjá</h3><p class="facts">${wb.map(esc).join(', ')}${inTrade(name) ? '' : ' · settu eintak í Skiptimöppuna ef þú vilt bjóða það'}</p>` : ''}
      ${own.length ? `<h3>Félagar sem eiga það</h3><ul class="who">${own.map((o) => whoLine(o, name)).join('')}</ul>` : ''}
    </div>`;
  $('#kort').showModal();
}

function whoLine(o, name) {
  const key = `${o.who}|${name}`;
  return `<li><span class="sp-owner">${av(o.who)} ${esc(o.who)} · ${o.qty} ${o.trade ? 'til skipta' : `<span class="muted">í ${esc(o.where)}, ekki til skipta</span>`}</span>
    <button class="btn tiny ${sent.has(key) ? 'sent' : o.trade ? '' : 'ghost'}" type="button" data-interest="${esc(key)}">${sent.has(key) ? 'Áhugi sendur ✓' : o.trade ? 'Ég hef áhuga' : 'Spyrja'}</button></li>`;
}

/* ── pickers: move, tag, new binder ───────────────────────────────── */

function picker(html) { R('picker').innerHTML = html; $('#velja').showModal(); }

function pickMove(ids) {
  picker(`<h2 id="velja-titill">Færa ${ids.length} spil í…</h2><ul class="sp-pick-list">${binders.map((b) =>
    `<li><button type="button" data-moveto="${b.id}"><span>${esc(b.name)}</span><small>${b.kind === 'trade' ? 'til skipta' : ''}</small></button></li>`).join('')}</ul>
    <div class="form-foot"><button class="btn small ghost" type="button" data-close>Hætta við</button></div>`);
  pickMove.ids = ids;
}

function pickTag(ids) {
  picker(`<h2 id="velja-titill">Merkja ${ids.length} spil</h2><ul class="sp-pick-list">${TAGS.map((t) => {
    const all = ids.every((id) => copies.find((c) => c.id === id).tags.includes(t));
    return `<li><button type="button" data-toggletag="${esc(t)}" aria-pressed="${all}"><span># ${esc(t)}</span><small>${all ? 'á öllum' : ''}</small></button></li>`;
  }).join('')}</ul>
    <div class="field"><label for="nytt-merki">Nýtt merki</label><input id="nytt-merki" type="text" placeholder="t.d. Fyrir Krenko"></div>
    <div class="form-foot"><button class="btn small ghost" type="button" data-close>Loka</button><button class="btn small" type="button" data-newtag>Bæta við merki</button></div>`);
  pickTag.ids = ids;
}

function pickNewBinder() {
  picker(`<h2 id="velja-titill">Ný mappa</h2>
    <div class="field"><label for="ny-mappa">Nafn</label><input id="ny-mappa" type="text" placeholder="t.d. Kenrith eða Pokémon-kassi"></div>
    <label class="sp-check"><input type="checkbox" id="ny-stokkur"> Þetta er stokkur</label>
    <label class="sp-switch"><input type="checkbox" id="ny-synileg"> Félagar mega sjá möppuna</label>
    <div class="form-foot"><button class="btn small ghost" type="button" data-close>Hætta við</button><button class="btn small" type="button" data-makebinder>Búa til</button></div>`);
}

/* ── wishlist ─────────────────────────────────────────────────────── */

function renderWishlist() {
  R('wishlist').innerHTML = wishlist.map((w, i) => {
    const k = card(w.name);
    const tr = owners(w.name, 'trade');
    const other = owners(w.name).filter((o) => !o.trade);
    const lines = [...tr, ...other];
    return `<li>
      <button class="thumb" type="button" data-card="${esc(w.name)}" aria-label="${esc(w.name)}"><img src="${k.small}" alt="" loading="lazy"></button>
      <div class="info"><h3>${esc(w.name)}${w.qty > 1 ? ` <span class="faint">×${w.qty}</span>` : ''}</h3>
        <p>Hvaða útgáfa sem er${priceOf(w.name) ? ` · um ${priceOf(w.name)}` : ''}${w.note ? ` · ${esc(w.note)}` : ''}</p>
        <div class="who">${lines.length ? `<ul>${lines.map((o) => whoLine(o, w.name)).join('')}</ul>` : '<span class="muted">Enginn í félaginu á þetta til skipta enn. Þú sérð það hér um leið og einhver setur það í skiptimöppuna sína.</span>'}</div>
      </div>
      <div class="side"><button class="prio ${w.high ? 'high' : ''}" type="button" data-prio="${i}" title="Breyta forgangi">${w.high ? '★ Mikilvægt' : 'Venjulegt'}</button>
        <button class="link-btn" type="button" data-unwish="${i}">Taka af listanum</button></div>
    </li>`;
  }).join('') || '<li class="sp-empty">Óskalistinn er tómur.</li>';

  R('interest').innerHTML = interestIn.map((n) => `<li>${av(n.who)}<span><b>${esc(n.who)}</b> hefur áhuga á <button class="link-btn" style="color:var(--fg)" type="button" data-card="${esc(n.name)}">${esc(n.name)}</button><small>${esc(n.when)} · úr Skiptimöppunni þinni</small></span></li>`).join('')
    || '<li class="sp-empty-li">Enginn ennþá.</li>';

  const wanted = club.flatMap((m) => m.wants.map((name) => ({ who: m.name, name }))).filter((x) => ownedQty(x.name));
  R('wanted').innerHTML = wanted.map((x) => {
    const t = tradeQty(x.name);
    const spare = ownedQty(x.name) - t;
    return `<li>${av(x.who)}<span><b>${esc(x.who)}</b> leitar að <button class="link-btn" style="color:var(--fg)" type="button" data-card="${esc(x.name)}">${esc(x.name)}</button>
      <small>${t ? `Þú átt ${t} í Skiptimöppunni, ${esc(x.who)} sér það.` : `Þú átt ${spare} en ekkert í Skiptimöppunni.`}</small>
      ${t ? '' : `<button class="btn tiny ghost" type="button" data-offer="${esc(x.name)}" style="margin-top:6px">Setja 1 í skipti</button>`}</span></li>`;
  }).join('') || '<li class="sp-empty-li">Enginn leitar að neinu sem þú átt.</li>';

  const n = wishlist.filter((w) => owners(w.name, 'trade').length).length;
  $('[data-c="matches"]').textContent = n || '';
}

/* ── club binder ──────────────────────────────────────────────────── */

function renderClub() {
  R('people').innerHTML = club.map((m) => `<button class="sp-person" type="button" data-person="${esc(m.name)}" aria-pressed="${st.person === m.name}">
    ${av(m.name)}<span>${esc(m.name)}</span><small>${m.trade.reduce((a, [, q]) => a + q, 0)} til skipta${m.showsAll ? ' · sýnir safnið' : ''}</small></button>`).join('');
  const q = st.cq.trim().toLowerCase();
  const rows = club.filter((m) => !st.person || m.name === st.person).flatMap((m) => [
    ...m.trade.map(([n, qty]) => ({ who: m.name, name: n, qty, trade: true })),
    ...(st.scope === 'all' && m.showsAll ? m.other.map(([n, qty, where]) => ({ who: m.name, name: n, qty, trade: false, where })) : []),
  ]).filter((r) => !q || r.name.toLowerCase().includes(q));
  const wish = new Set(wishlist.map((w) => w.name));
  R('club').innerHTML = rows.length ? `<div class="sp-grid">${rows.map((r) => {
    const k = card(r.name);
    return `<div class="sp-tile"><button class="art" type="button" data-card="${esc(r.name)}" aria-label="${esc(r.name)}"><img src="${k.img}" alt="" loading="lazy">
      <span class="badges">${r.qty > 1 ? `<span class="badge">×${r.qty}</span>` : ''}${wish.has(r.name) ? '<span class="badge mine">Á óskalistanum þínum</span>' : ''}</span></button>
      <div class="meta"><span class="name">${esc(r.name)}</span><span class="sp-owner">${av(r.who)} ${esc(r.who)}${r.trade ? '' : ` · <span class="sub">í ${esc(r.where)}</span>`}</span>${priceOf(r.name) ? `<p class="sub price">${priceOf(r.name)}</p>` : ''}</div></div>`;
  }).join('')}</div>` : `<div class="sp-empty">Ekkert fannst${q ? ` fyrir „${esc(st.cq)}“` : ''}. ${st.scope === 'trade' ? 'Prófaðu „Öll sýnd söfn“.' : ''}</div>`;
}

/* ── add dialog ───────────────────────────────────────────────────── */

let addPick = null;
function fillBinderSelects() {
  for (const s of $$('[data-r="binder-select"]')) s.innerHTML = binders.map((b) => `<option value="${b.id}" ${b.id === (st.binder === 'all' ? 'geymsla' : st.binder) ? 'selected' : ''}>${esc(b.name)}</option>`).join('');
}
function renderSuggest() {
  const q = $('[data-f="addq"]').value.trim().toLowerCase();
  R('suggest').innerHTML = q.length < 2 ? '' : CARDS.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6).map((c) =>
    `<li><button type="button" data-pick="${esc(c.name)}"><img src="${c.small}" alt=""><span>${esc(c.name)} <small>${esc(c.set)} · ${esc(c.num)}</small></span></button></li>`).join('');
}

/* ── render all ───────────────────────────────────────────────────── */

function render() {
  if (st.tab === 'safn') { renderBinders(); renderBinderHead(); renderTagbar(); renderCollection(); renderSelbar(); }
  else R('selbar').hidden = true;
  renderWishlist(); // keeps the tab's match count fresh
  if (st.tab === 'felagsmappa') renderClub();
}

/* ── events ───────────────────────────────────────────────────────── */

document.addEventListener('input', (e) => {
  const f = e.target.dataset.f;
  if (f === 'q') { st.q = e.target.value; renderCollection(); }
  if (f === 'cq') { st.cq = e.target.value; renderClub(); }
  if (f === 'addq') renderSuggest();
});

document.addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.sel) { for (const id of t.dataset.sel.split(',').map(Number)) t.checked ? st.sel.add(id) : st.sel.delete(id); renderCollection(); renderSelbar(); }
  if (t.dataset.a === 'toggle-visible') { binderOf(st.binder).visible = t.checked; renderBinders(); toast(t.checked ? 'Félagar sjá nú þessa möppu.' : 'Mappan er nú bara fyrir þig.'); }
  if (t.dataset.move) {
    const c = copies.find((x) => x.id === Number(t.dataset.move)); c.binder = t.value;
    toast(`${c.name} fært í möppuna ${binderOf(t.value).name}.`); render(); openCard(c.name);
  }
});

document.addEventListener('click', (e) => {
  const t = e.target.closest('button, a');
  if (!t) return;
  const d = t.dataset;

  if (d.close !== undefined) { t.closest('dialog').close(); return; }
  if (d.binder) { st.binder = d.binder; st.sel.clear(); st.tags.clear(); render(); return; }
  if (d.view) { st.view = d.view; $$('[data-view]').forEach((b) => b.setAttribute('aria-pressed', String(b === t))); renderCollection(); return; }
  if (d.scope) { st.scope = d.scope; $$('[data-scope]').forEach((b) => b.setAttribute('aria-pressed', String(b === t))); renderClub(); return; }
  if (d.person) { st.person = st.person === d.person ? null : d.person; renderClub(); return; }
  if (d.tag) { st.tags.has(d.tag) ? st.tags.delete(d.tag) : st.tags.add(d.tag); renderTagbar(); renderCollection(); return; }
  if (d.card) { openCard(d.card); return; }

  if (d.interest) {
    const [who, name] = d.interest.split('|');
    if (sent.has(d.interest)) sent.delete(d.interest);
    else { sent.add(d.interest); toast(`${who} sér að þú hafir áhuga á ${shortName(name)}. Ræðið það á næsta spilakvöldi.`); }
    render(); if ($('#kort').open) openCard(name);
    return;
  }
  if (d.toTrade) {
    const c = copies.find((x) => x.id === Number(d.toTrade));
    moveOne(c); toast(`1 × ${c.name} komið í Skiptimöppuna.`); render(); openCard(c.name); return;
  }
  if (d.offer) { const c = copies.find((x) => x.name === d.offer && x.binder !== 'skipti'); moveOne(c); toast(`1 × ${c.name} komið í Skiptimöppuna.`); render(); return; }
  if (d.untag) { const [id, tag] = d.untag.split('|'); const c = copies.find((x) => x.id === Number(id)); c.tags = c.tags.filter((x) => x !== tag); render(); openCard(c.name); return; }
  if (d.tagone) { $('#kort').close(); pickTag([Number(d.tagone)]); return; }
  if (d.wish) { wishlist.unshift({ name: d.wish, qty: 1, high: false }); toast(`${d.wish} komið á óskalistann.`); render(); openCard(d.wish); return; }
  if (d.prio) { const w = wishlist[Number(d.prio)]; w.high = !w.high; renderWishlist(); return; }
  if (d.unwish) { const [w] = wishlist.splice(Number(d.unwish), 1); toast(`${w.name} tekið af óskalistanum.`); renderWishlist(); return; }

  if (d.moveto) {
    for (const id of pickMove.ids) copies.find((c) => c.id === id).binder = d.moveto;
    toast(`${pickMove.ids.length} spil færð í möppuna ${binderOf(d.moveto).name}.`);
    st.sel.clear(); $('#velja').close(); render(); return;
  }
  if (d.toggletag) {
    const on = t.getAttribute('aria-pressed') !== 'true';
    for (const id of pickTag.ids) { const c = copies.find((x) => x.id === id); c.tags = c.tags.filter((x) => x !== d.toggletag); if (on) c.tags.push(d.toggletag); }
    pickTag(pickTag.ids); render(); return;
  }
  if (d.newtag !== undefined) {
    const v = $('#nytt-merki').value.trim(); if (!v) return;
    if (!TAGS.includes(v)) TAGS.push(v);
    for (const id of pickTag.ids) { const c = copies.find((x) => x.id === id); if (!c.tags.includes(v)) c.tags.push(v); }
    pickTag(pickTag.ids); render(); return;
  }
  if (d.makebinder !== undefined) {
    const name = $('#ny-mappa').value.trim(); if (!name) return;
    const b = { id: `b${nextId++}`, name, kind: $('#ny-stokkur').checked ? 'deck' : 'box', visible: $('#ny-synileg').checked };
    binders.push(b); st.binder = b.id; $('#velja').close(); fillBinderSelects(); render(); return;
  }
  if (d.pick) {
    addPick = card(d.pick);
    R('suggest').innerHTML = ''; $('[data-f="addq"]').value = addPick.name;
    R('picked').innerHTML = `<img src="${addPick.small}" alt=""><div><b>${esc(addPick.name)}</b><p class="sub" style="margin:0">${esc(addPick.setName)} · ${esc(addPick.num)}<br><button class="link-btn" type="button" data-a="printings">Velja aðra útgáfu…</button></p></div>`;
    R('picked').hidden = false; return;
  }

  switch (d.a) {
    case 'add': openAdd(false); break;
    case 'wish-add': openAdd(true); break;
    case 'printings': toast('Í alvöru útgáfunni velurðu hér úr öllum útgáfum spilsins.'); break;
    case 'import': openImport(false); break;
    case 'wish-import': openImport(true); break;
    case 'add-to-import': { const wish = addWish; $('#baeta').close(); openImport(wish); break; }
    case 'imp-back': R('imp-review').hidden = true; R('imp-form').hidden = false; break;
    case 'imp-save': saveImport(); break;
    case 'new-binder': pickNewBinder(); break;
    case 'sel-move': pickMove([...st.sel]); break;
    case 'sel-tag': pickTag([...st.sel]); break;
    case 'sel-clear': st.sel.clear(); renderCollection(); renderSelbar(); break;
  }
});

function moveOne(c) {
  if (c.qty > 1) { c.qty--; const t = copies.find((x) => x.name === c.name && x.binder === 'skipti' && x.foil === c.foil && x.cond === c.cond); t ? t.qty++ : copies.push({ ...c, id: nextId++, qty: 1, binder: 'skipti', tags: [...c.tags] }); }
  else c.binder = 'skipti';
}

// One dialog for both: adding to your collection, or to the wishlist (then only the card and how many).
let addWish = false;
function openAdd(wish) {
  addWish = wish; addPick = null;
  R('add-form').reset(); R('picked').hidden = true; R('suggest').innerHTML = '';
  $('#baeta-titill').textContent = wish ? 'Bæta á óskalistann' : 'Bæta við spilum';
  for (const id of ['baeta-astand', 'baeta-mappa', 'baeta-foil']) $(`#${id}`).closest('.field, .sp-check').hidden = wish;
  fillBinderSelects(); $('#baeta').showModal();
}

R('add-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!addPick) { $('[data-f="addq"]').focus(); return; }
  const qty = Math.max(1, Number($('#baeta-fjoldi').value) || 1);
  if (addWish) {
    if (!wishlist.some((w) => w.name === addPick.name)) wishlist.unshift({ name: addPick.name, qty, high: false });
    toast(`${addPick.name} komið á óskalistann.`); $('#baeta').close(); render(); return;
  }
  const binder = $('#baeta-mappa').value;
  copies.push({ id: nextId++, name: addPick.name, binder, qty, foil: $('#baeta-foil').checked, cond: $('#baeta-astand').value, tags: [] });
  toast(`${qty} × ${addPick.name} komið í möppuna ${binderOf(binder).name}.`);
  $('#baeta').close(); render();
});
/* ── import a list ────────────────────────────────────────────────── */
// The mockup asks Scryfall straight from the browser. The real version will look
// cards up on the server, in a local copy of Scryfall's card list.

const imp = { wish: false, found: [], missing: [] };

function openImport(wish) {
  imp.wish = wish;
  R('imp-form').hidden = false; R('imp-review').hidden = true; R('imp-error').hidden = true;
  $('#flytja-titill').textContent = wish ? 'Óskalisti: flytja inn lista' : 'Flytja inn lista';
  R('imp-lede').textContent = wish
    ? 'Mörg spil í einu á óskalistann. Límdu inn lista, eina línu á spil, eða settu inn CSV-skrá, t.d. „wishlist“ úr Moxfield eða Deckbox.'
    : 'Mörg spil í einu. Límdu inn lista, eina línu á spil, eða settu inn CSV-skrá úr Moxfield, ManaBox, Deckbox eða TCGplayer.';
  R('imp-binder-field').hidden = wish;
  fillBinderSelects();
  $('#flytja').showModal();
  $('#flytja-texti').focus();
}

$('#flytja-skra').addEventListener('change', async (e) => {
  const f = e.target.files?.[0];
  if (!f) return;
  if (f.size > 5_000_000) { impError('Skráin er of stór (hámark 5 MB).'); return; }
  $('#flytja-texti').value = await f.text();
});

function impError(msg) { const a = R('imp-error'); a.textContent = msg; a.hidden = !msg; }

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const toCard = (c) => {
  const iu = c.image_uris ?? c.card_faces?.[0]?.image_uris ?? {};
  return { id: c.id, oracle: c.oracle_id, name: c.name, set: c.set.toUpperCase(), setName: c.set_name, num: c.collector_number,
    type: c.type_line ?? c.card_faces?.[0]?.type_line ?? '', rarity: c.rarity, img: iu.normal, small: iu.small, art: iu.art_crop, eur: c.prices?.eur, eurFoil: c.prices?.eur_foil, usd: c.prices?.usd };
};
let setCodes = null; // Deckbox names the set ("Commander 2021"); Scryfall wants its code
async function setCodeFor(name) {
  if (!name) return '';
  if (!setCodes) {
    try { const r = await (await fetch('https://api.scryfall.com/sets')).json(); setCodes = new Map(r.data.map((s) => [s.name.toLowerCase(), s.code])); }
    catch { setCodes = new Map(); }
  }
  return setCodes.get(name.toLowerCase()) ?? '';
}

R('imp-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  impError('');
  const rows = mergeRows(parseList($('#flytja-texti').value));
  if (!rows.length) { impError('Enginn spil fundust í listanum. Ein lína á spil, t.d. „4 Lightning Bolt“.'); return; }
  if (rows.length > 1500) { impError(`Listinn er með ${rows.length} mismunandi spil. Hámarkið í sýnishorninu er 1500.`); return; }
  for (const r of rows) if (!r.set && r.setName) r.set = await setCodeFor(r.setName);

  const go = R('imp-go'); go.disabled = true;
  const found = []; const missing = [];
  try {
    // Scryfall's /cards/collection takes 75 cards per request, at most 2 requests a second.
    for (let i = 0; i < rows.length; i += 75) {
      go.textContent = `Les… ${Math.min(i + 75, rows.length)}/${rows.length}`;
      const chunk = rows.slice(i, i + 75);
      const ids = chunk.map((r) => (r.set && r.num ? { set: r.set, collector_number: r.num } : r.set ? { name: r.name, set: r.set } : { name: r.name.split(' // ')[0] }));
      const res = await fetch('https://api.scryfall.com/cards/collection', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ identifiers: ids }) });
      if (!res.ok) throw new Error(String(res.status));
      const { data } = await res.json();
      for (const r of chunk) {
        const n = r.name.toLowerCase();
        const nameOk = (c) => c.name.toLowerCase() === n || c.name.toLowerCase().split(' // ')[0] === n.split(' // ')[0];
        const hit = data.find((c) => r.set && r.num && c.set === r.set && c.collector_number.toLowerCase() === r.num.toLowerCase())
          ?? data.find((c) => nameOk(c) && (!r.set || c.set === r.set));
        hit ? found.push({ ...r, card: toCard(hit) }) : missing.push(r);
      }
      if (i + 75 < rows.length) await sleep(550);
    }
  } catch {
    impError('Ekki náðist samband við Scryfall. Reyndu aftur eftir smá stund.');
    return;
  } finally { go.disabled = false; go.textContent = 'Lesa listann'; }

  imp.found = found; imp.missing = missing;
  showReview();
});

function showReview() {
  const { found, missing, wish } = imp;
  const binder = $('#flytja-mappa').value;
  const total = found.reduce((a, r) => a + r.qty, 0);
  const value = kr(found.reduce((a, r) => a + r.qty * eurOf(r.card, r.foil), 0));
  const toTrade = wish ? 0 : found.reduce((a, r) => a + Math.min(r.trade, r.qty), 0);
  R('imp-summary').innerHTML = `${total} spil fundust${found.length !== total ? ` (${found.length} mismunandi)` : ''}${value ? `, um ${value} að verðmæti` : ''}${missing.length ? `, <b>${missing.length} fundust ekki</b>` : ''}.`
    + (wish ? ' Þau fara á óskalistann.' : ` Þau fara í möppuna <b>${esc(binderOf(binder).name)}</b>${toTrade && binder !== 'skipti' ? `, nema ${toTrade} sem eru merkt til skipta og fara í Skiptimöppuna` : ''}.`);
  R('imp-miss').hidden = !missing.length;
  R('imp-miss').innerHTML = missing.length ? `<p>Þessi fundust ekki. Lagaðu nafnið í listanum (Til baka) eða slepptu þeim:</p><ul>${missing.map((r) => `<li><code>${esc(r.line)}</code></li>`).join('')}</ul>` : '';
  R('imp-table').innerHTML = found.length ? `<table class="m-table"><thead><tr><th class="num">Fj.</th><th>Spil</th><th class="hide-sm">Útgáfa</th>${wish ? '' : '<th></th>'}</tr></thead><tbody>${found.map((r) => `
    <tr><td class="num">${r.qty}</td>
      <td><span class="thumb"><img src="${r.card.small}" alt="" loading="lazy">${esc(r.card.name)}</span></td>
      <td class="hide-sm">${esc(r.card.set)} · ${esc(r.card.num)}${r.foil ? ' <span class="badge foil">Foil</span>' : ''}${r.cond !== 'NM' ? ` <span class="tag">${r.cond}</span>` : ''}</td>
      ${wish ? '' : `<td>${r.trade ? `<span class="badge want">${Math.min(r.trade, r.qty)} til skipta</span>` : ''}</td>`}</tr>`).join('')}</tbody></table>` : '';
  const btn = R('imp-save');
  btn.textContent = wish ? `Setja ${found.length} á óskalistann` : `Bæta ${total} spilum við`;
  btn.disabled = !found.length;
  R('imp-form').hidden = true; R('imp-review').hidden = false;
}

function saveImport() {
  const binder = $('#flytja-mappa').value;
  let n = 0;
  for (const r of imp.found) {
    if (!byName[r.card.name]) byName[r.card.name] = r.card; // the mockup keys cards by name
    if (imp.wish) {
      if (!wishlist.some((w) => w.name === r.card.name)) { wishlist.unshift({ name: r.card.name, qty: r.qty, high: false }); n++; }
      continue;
    }
    const t = Math.min(r.trade, r.qty);
    for (const [b, q] of [['skipti', t], [binder, r.qty - t]]) {
      if (!q) continue;
      const same = copies.find((c) => c.name === r.card.name && c.binder === b && c.foil === r.foil && c.cond === r.cond);
      same ? (same.qty += q) : copies.push({ id: nextId++, name: r.card.name, binder: b, qty: q, foil: r.foil, cond: r.cond, tags: [] });
      n += q;
    }
  }
  $('#flytja').close();
  toast(imp.wish ? `${n} spil komin á óskalistann.` : `${n} spil komin í safnið.`);
  render();
}
for (const dlg of $$('dialog')) dlg.addEventListener('click', (e) => { if (e.target === dlg) dlg.close(); }); // click outside closes

document.getElementById('utskraning')?.addEventListener('click', async () => {
  await fetch('api/utskraning', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: '{}' });
  location.href = './';
});

fetch('api/gengi').then((r) => (r.ok ? r.json() : null)).then((g) => {
  if (!g?.eur_isk) return;
  RATE = g;
  const [y, m, d] = (g.date || '').split('-').map(Number);
  R('price-note').textContent = `Verð er meðalverð á Cardmarket (í gegnum Scryfall), umreiknað í krónur á gengi Seðlabanka Evrópu${d ? ` ${d}.${m}.${y}` : ''}: 1 € = ${String(g.eur_isk).replace('.', ',')} kr. Það er til viðmiðunar, ekki tilboð.`;
  R('price-note').hidden = false;
  render();
}).catch(() => {});

showTab();
