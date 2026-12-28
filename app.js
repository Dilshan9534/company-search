// app.js: joins index.html to search.js (loads the CSV, handles input, shows results).
const $ = id => document.getElementById(id);
const esc = s => s.replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
let index, limit = 20;

const card = ({ company: c, score, field }, query) => {
  const similar = similarCompanies(index, c);
  const tag = !query ? '' : score === 1 ? 'Exact match' : score >= 0.88 ? 'Strong match' : 'Close spelling';
  return `<li>
    <h2>${esc(c.name)}</h2>
    <p class="meta"><span class="status ${c.status.split(' ')[0]}">${esc(c.status)}</span>
      <strong>${esc(c.state)}</strong> <span>${esc(c.company_number)}</span></p>
    ${c.old_name ? `<p>Formerly ${esc(c.old_name)}</p>` : ''}
    <p class="small">Incorporated ${new Date(c.incorporated).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })}.
      Paid-up capital ₹${Number(c.paid_up_capital_inr).toLocaleString('en-IN')}.</p>
    ${tag ? `<p class="small">${tag}${field === 'old' ? ' on old name' : ''}</p>` : ''}
    ${similar.length ? `<details><summary>${similar.length} other ${similar.length === 1 ? 'company has' : 'companies have'} a similar name</summary>
      ${similar.map(s => `<button data-number="${s.company_number}">${esc(s.name)}<small>${esc(s.state)}, ${esc(s.status)}, ${s.company_number}</small></button>`).join('')}</details>` : ''}
  </li>`;
};

function render() {
  const query = $('query').value.trim();
  const state = $('state').value, status = $('status').value;
  const tooShort = query && query.replace(/[^a-z0-9]/gi, '').length < 2;
  const all = !query ? index.companies.map(company => ({ company, score: 0 }))
    : tooShort ? [] : search(index, query, $('mode').value);
  const shown = filterResults(all, state, status);
  let message = `${shown.length} ${shown.length === 1 ? 'company' : 'companies'}`, empty = '';

  if (tooShort) { message = ''; empty = 'Type at least two letters or digits.'; }
  else if (!all.length) {
    message = '';
    empty = `<strong>No company matches “${esc(query)}”.</strong><br>Try fewer words, set “Search by” to “Any field”, or paste the company number.`;
  } else if (!shown.length) {
    message = '';
    empty = `<strong>Nothing matches with these filters.</strong><br>${all.length} ${all.length === 1 ? 'result is' : 'results are'} hidden by the state or status filter. <button id="clear">Clear filters</button>`;
  } else if (query && shown[0].score < 0.88) message = `No exact match. ${message} with a close spelling:`;

  $('message').textContent = message;
  $('empty').innerHTML = empty;
  $('results').innerHTML = shown.slice(0, limit).map(r => card(r, query)).join('');
  $('more').hidden = shown.length <= limit;
}

function start(text) {
  index = buildIndex(parseCSV(text));
  for (const key of ['state', 'status']) {
    $(key).length = 1;
    [...new Set(index.companies.map(c => c[key]))].sort().forEach(v => $(key).add(new Option(v, v)));
  }
  $('loader').hidden = true;
  render();
}

for (const id of ['query', 'mode', 'state', 'status'])
  $(id).addEventListener('input', () => { limit = 20; if (index) render(); });
$('more').addEventListener('click', () => { limit += 20; render(); });
document.addEventListener('click', e => {
  const number = e.target.closest('[data-number]')?.dataset.number;
  if (number) { $('query').value = number; $('mode').value = 'all'; }
  else if (e.target.id !== 'clear') return;
  $('state').value = $('status').value = '';
  render();
  scrollTo(0, 0);
});
$('file').addEventListener('change', async e => e.target.files[0] && start(await e.target.files[0].text()));

fetch('companies.csv')
  .then(r => { if (!r.ok) throw new Error(); return r.text(); })
  .then(start)
  .catch(() => { $('loader').hidden = false; });
