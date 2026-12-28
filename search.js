// search.js: parses the CSV and ranks matches.
const SUFFIXES = new Set(['private', 'pvt', 'limited', 'ltd', 'llp', 'the']);

function parseCSV(text) {
  const rows = []; let row = [], cell = '', quoted = false;
  text = text.replace(/^\uFEFF/, '');
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = false;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  const head = rows.shift().map(h => h.trim());
  return rows.filter(r => r.length === head.length)
    .map(r => Object.fromEntries(head.map((h, i) => [h, r[i].trim()])));
}

// "The Bluepeak Infra Pvt. Ltd." -> ['bluepeak', 'infra']
function words(s) {
  return s.toLowerCase().replace(/&/g, ' and ').replace(/[^a-z0-9]+/g, ' ')
    .split(' ').filter(w => w && !SUFFIXES.has(w));
}
// Hash key for "similar name": also ignores the word "India".
const groupKey = s => words(s).filter(w => w !== 'india').join('');

function buildIndex(companies) {
  const byNumber = new Map(), byName = new Map();
  for (const c of companies) {
    byNumber.set(c.company_number, c);
    for (const n of [c.name, c.old_name]) {
      const key = groupKey(n);
      if (!key) continue;
      if (!byName.has(key)) byName.set(key, new Set());
      byName.get(key).add(c);
    }
  }
  return { companies, byNumber, byName };
}

function similarCompanies(index, company) {
  const found = new Set();
  for (const n of [company.name, company.old_name])
    for (const c of index.byName.get(groupKey(n)) || []) found.add(c);
  found.delete(company);
  return [...found];
}

// Fuzzy matching: Damerau-Levenshtein distance (a swapped pair counts as one typo).
function distance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}
const allowedTypos = len => len < 3 ? 0 : len < 5 ? 1 : len < 9 ? 2 : 3;

function wordScore(q, w) {
  if (q === w) return 1;
  if (q.length >= 2 && w.startsWith(q)) return 0.9;
  const typos = distance(q, w);
  return typos <= allowedTypos(q.length) ? 0.85 - typos / Math.max(q.length, w.length) / 2 : 0;
}

function scoreName(query, name) {
  const q = words(query), n = words(name);
  if (!q.length || !n.length) return 0;
  const qs = q.join(''), ns = n.join('');
  if (qs === ns) return 1;
  if (qs.length >= 3 && ns.includes(qs)) return 0.9 + 0.08 * qs.length / ns.length; // "blue peak"
  let total = 0;
  for (const word of q) {
    const best = Math.max(...n.map(w => wordScore(word, w)));
    if (!best) { // last chance: whole name typed without spaces, with a typo
      const typos = distance(qs, ns);
      return typos <= allowedTypos(qs.length) ? 0.8 - typos / ns.length : 0;
    }
    total += best;
  }
  return 0.88 * total / q.length + 0.08 * Math.min(q.length / n.length, 1);
}

function scoreNumber(query, number) {
  const q = query.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (q === number) return 1;
  if (q.length >= 4 && number.includes(q)) return 0.9;
  if (q.length >= 19 && distance(q, number) <= 2) return 0.7;
  return 0;
}

// Linear search: every company is checked once. mode: all | name | old | number
function search(index, query, mode = 'all') {
  const isNumber = /^\s*[UL]\s*\d/i.test(query) || /^\s*\d{4,}\s*$/.test(query);
  if (mode === 'all') mode = isNumber ? 'number' : 'names'; // names = current and old
  if (mode === 'number' && index.byNumber.has(query.trim().toUpperCase()))
    return [{ company: index.byNumber.get(query.trim().toUpperCase()), score: 1, field: 'number' }];

  const results = [];
  for (const company of index.companies) {
    let score = 0, field = mode;
    if (mode === 'number') score = scoreNumber(query, company.company_number);
    else {
      const current = mode === 'old' ? 0 : scoreName(query, company.name);
      const old = mode === 'name' ? 0 : scoreName(query, company.old_name);
      score = Math.max(current, old);
      field = old > current ? 'old' : 'name';
    }
    if (score > 0) results.push({ company, score, field });
  }
  // On a tie, a current name beats an old name.
  return results.sort((a, b) => b.score - a.score
    || (a.field === 'old') - (b.field === 'old')
    || (b.company.status === 'Active') - (a.company.status === 'Active')
    || a.company.name.localeCompare(b.company.name));
}

// Linear filter.
function filterResults(results, state, status) {
  return results.filter(r => (!state || r.company.state === state) && (!status || r.company.status === status));
}

if (typeof module !== 'undefined') {
  module.exports = { parseCSV, words, buildIndex, similarCompanies, distance, search, filterResults };
}
