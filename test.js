// Run with: node test.js
const fs = require('fs');
const assert = require('assert');
const s = require('./search.js');
const index = s.buildIndex(s.parseCSV(fs.readFileSync(__dirname + '/companies.csv', 'utf8')));
let failed = 0;
const test = (label, fn) => {
  try { fn(); console.log('PASS', label); }
  catch (e) { failed++; console.log('FAIL', label, '-', e.message); }
};
const top = (q, mode) => s.search(index, q, mode)[0]?.company;

test('reads all 600 companies', () => assert.strictEqual(index.companies.length, 600));
test('exact name', () => assert.strictEqual(top('Zephyrus Logistics Private Limited').name, 'Zephyrus Logistics Private Limited'));
for (const q of ['zephyrus logistcis', 'zefyrus logistics', 'ZEPHYRUS LOGISTICS PVT. LTD.', 'zephyruslogistics', 'logistics zephyrus'])
  test(`finds Zephyrus Logistics from "${q}"`, () => assert.match(top(q).name, /^Zephyrus Logistics/));
test('old name', () => assert.strictEqual(top('everline foods', 'old').old_name.startsWith('Everline Foods'), true));
test('current-name mode ignores old names', () =>
  assert(s.search(index, 'everline', 'name').every(r => r.company.name.toLowerCase().includes('everline'))));
test('exact company number', () => assert.strictEqual(top('u91543wb1991ptc100411').name, 'Quillon Agro India Private Limited'));
test('number with one wrong digit', () => assert.strictEqual(top('U91543WB1991PTC100412').company_number, 'U91543WB1991PTC100411'));
test('similar names across states', () => {
  const others = s.similarCompanies(index, top('U63241UP2023PTC100000'));
  assert(others.some(c => c.state === 'West Bengal') && others.some(c => c.state === 'Karnataka'));
});
test('state and status filters', () => {
  const r = s.filterResults(s.search(index, 'manthan logistics'), 'Karnataka', 'Active');
  assert(r.length && r.every(x => x.company.state === 'Karnataka' && x.company.status === 'Active'));
});
test('nonsense returns nothing', () => assert.strictEqual(s.search(index, 'qqxxzz holdings').length, 0));

// Every company, with two letters swapped in the first word of its name.
let hit = 0;
for (const c of index.companies) {
  const w = s.words(c.name);
  w[0] = w[0].slice(0, 2) + w[0][3] + w[0][2] + w[0].slice(4);
  const best = s.search(index, w.join(' '))[0];
  if (best && s.words(best.company.name).join() === s.words(c.name).join()) hit++;
}
test(`typo sweep: right name ranked first for ${hit}/600`, () => assert(hit >= 570));

console.log(failed ? `${failed} test(s) failed` : 'All tests passed');
process.exitCode = failed ? 1 : 0;
