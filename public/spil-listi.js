// Reading card lists: pasted text ("4 Lightning Bolt", "1 Sol Ring (TRC) 499 *F*")
// or CSV exports from Moxfield, ManaBox, Deckbox, TCGplayer and Archidekt.
// Pure functions, no page: the real version will do the same on the server.

/** @typedef {{ qty:number, name:string, set:string, num:string, foil:boolean, cond:string, trade:number, line:string }} Row */

const SECTION = /^(deck|decklist|main ?deck|mainboard|sideboard|maybeboard|commander|companion|tokens?|considering)\b:?\s*(\(\d+\))?$/i;

/** Text list: one card per line. Section headers, blank lines and // comments are skipped. */
export function parseLines(text) {
  const rows = [];
  for (const raw of text.split(/\r?\n/)) {
    let line = raw.trim();
    if (!line || line.startsWith('//') || line.startsWith('#') || SECTION.test(line)) continue;
    line = line.replace(/^SB:\s*/i, '');
    const foil = /\*[FE]\*/.test(line);
    let s = line.replace(/\s*\*[FE]\*\s*/g, ' ').replace(/\s*\[[^\]]*\]\s*$/, '').trim(); // drop Moxfield/Archidekt [category] tails
    let qty = 1;
    const q = s.match(/^(\d{1,4})\s*[xX×]?\s+(.*)$/);
    if (q) { qty = Number(q[1]); s = q[2]; }
    let set = '', num = '';
    // "(SET) 123", "(SET)", "[SET]" or "SET #123" after the name
    const sn = s.match(/^(.*?)\s+[([]([A-Za-z0-9]{2,6})[)\]](?:\s+([A-Za-z0-9★-]+))?\s*$/);
    if (sn) { s = sn[1]; set = sn[2]; num = sn[3] ?? ''; }
    if (s) rows.push({ qty: Math.max(1, qty), name: s.trim(), set: set.toLowerCase(), num, foil, cond: 'NM', trade: 0, line: raw.trim() });
  }
  return rows;
}

/** Minimal CSV reader: quotes, doubled quotes, commas or semicolons. */
export function readCsv(text) {
  const firstLine = text.split(/\r?\n/, 1)[0];
  const sep = (firstLine.match(/;/g) ?? []).length > (firstLine.match(/,/g) ?? []).length ? ';' : ',';
  const out = []; let row = []; let cell = ''; let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') q = false;
      else cell += c;
    } else if (c === '"') q = true;
    else if (c === sep) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.some((x) => x.trim() !== '')) out.push(row);
      row = [];
    } else cell += c;
  }
  row.push(cell);
  if (row.some((x) => x.trim() !== '')) out.push(row);
  return out;
}

const COLS = {
  name: ['name', 'card name', 'card', 'cardname', 'product name'],
  qty: ['count', 'quantity', 'qty', 'amount', 'total quantity', 'add to quantity'],
  trade: ['tradelist count', 'trade quantity', 'tradelist', 'trade count', 'for trade'],
  setCode: ['set code', 'edition code', 'set_code', 'setcode'],
  edition: ['edition', 'set', 'set name', 'expansion'],
  num: ['collector number', 'card number', 'collector #', 'number', 'collector_number', 'cn'],
  foil: ['foil', 'printing', 'finish', 'is foil'],
  cond: ['condition'],
};

// Checked in this order, so Deckbox's "Good (Lightly Played)" reads as LP, not by its first word.
const COND = [
  [/heav|poor|damag|\bdmg\b|\bhp\b/i, 'HP'],
  [/light|slight|excellent|\bex\b|\blp\b|\bsp\b/i, 'LP'],
  [/moderate|\bplayed\b|\bgood\b|\bgd\b|\bmp\b|\bpl\b/i, 'MP'],
];
const cond = (v) => COND.find(([re]) => re.test(String(v).replace(/_/g, ' ')))?.[1] ?? 'NM';

/** Does this look like a CSV export (a header row naming a card column)? */
export function looksLikeCsv(text) {
  const head = readCsv(text.split(/\r?\n/, 1)[0] ?? '')[0] ?? [];
  return head.length > 1 && head.some((h) => COLS.name.includes(h.trim().toLowerCase()));
}

export function parseCsv(text) {
  const [head, ...body] = readCsv(text.replace(/^﻿/, ''));
  const H = head.map((h) => h.trim().toLowerCase());
  const col = (k) => { for (const n of COLS[k]) { const i = H.indexOf(n); if (i >= 0) return i; } return -1; };
  const ix = Object.fromEntries(Object.keys(COLS).map((k) => [k, col(k)]));
  const rows = [];
  for (const r of body) {
    const get = (k) => (ix[k] >= 0 ? String(r[ix[k]] ?? '').trim() : '');
    const name = get('name');
    if (!name) continue;
    let set = get('setCode');
    const ed = get('edition');
    if (!set && /^[A-Za-z0-9]{2,6}$/.test(ed)) set = ed; // Moxfield puts the code in "Edition"; Deckbox puts the full set name there
    const foilV = get('foil').toLowerCase();
    const qty = Number.parseInt(get('qty') || '1', 10);
    rows.push({
      qty: Number.isFinite(qty) && qty > 0 ? qty : 1,
      name,
      set: set.toLowerCase(),
      setName: set ? '' : ed,
      num: get('num'),
      foil: ['foil', 'etched', 'true', 'yes', '1', 'y'].includes(foilV),
      cond: cond(get('cond')),
      trade: Math.max(0, Number.parseInt(get('trade') || '0', 10) || 0),
      line: r.join(', '),
    });
  }
  return rows;
}

export function parseList(text) {
  return looksLikeCsv(text) ? parseCsv(text) : parseLines(text);
}

/** Same card, same printing, same finish and condition → one row. */
export function mergeRows(rows) {
  const m = new Map();
  for (const r of rows) {
    const k = [r.name.toLowerCase(), r.set, r.num, r.foil, r.cond].join('|');
    const e = m.get(k);
    if (e) { e.qty += r.qty; e.trade += r.trade; } else m.set(k, { ...r });
  }
  return [...m.values()];
}
