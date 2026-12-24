import { KINDS, RBI, OMBUDSMAN, addDays, todayIST, rupees, nice, problemWith, assess, bankLetter, ombudsmanText, mailLink, calendarLink } from './rules.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const today = todayIST();
const STATUS = { wait: 'Within time', complain: 'Tell the bank', bank_has_it: 'Waiting for bank', ombudsman: 'Go to RBI', check_fine: 'Check the fine', closed: 'Closed' };
const STEP = { wait: 0, complain: 1, bank_has_it: 2, ombudsman: 3 };

el('kinds').append(...Object.entries(KINDS).map(([key, k]) => make('label', {}, make('input', { type: 'radio', name: 'kind', value: key }), make('span', { textContent: k.label }))));
el('table').append(...Object.values(KINDS).map((k) => make('tr', {}, make('td', { textContent: k.label }), make('td', { textContent: k.days === 1 ? '1 day' : `${k.days} days` }), make('td', { textContent: '₹100 a day' }))));
el('rbi').href = RBI;
el('mcp').textContent = location.origin + '/mcp';

/* ----- the case on screen, and the saved ones ----- */
const form = el('form');
let extra = {}; // id, complained, returned: things the form does not show
let example = false;
let cases = [];
try { const kept = JSON.parse(localStorage.getItem('cases')); if (Array.isArray(kept)) cases = kept.filter((c) => !problemWith(c)); } catch {}

const read = () => ({ ...Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])), ...extra });
function open(c) {
  for (const name of ['amount', 'date', 'bank', 'ref']) form.elements[name].value = c[name] ?? '';
  form.elements.kind.value = c.kind;
  extra = { id: c.id, complained: c.complained, returned: c.returned };
  draw();
}
function save(change = {}) {
  extra = { ...extra, ...change, id: extra.id ?? crypto.randomUUID() };
  example = false;
  const c = read();
  cases = [c, ...cases.filter((x) => x.id !== c.id)];
  store();
  draw();
}
function store() {
  try { localStorage.setItem('cases', JSON.stringify(cases)); } catch {}
  el('none').hidden = cases.length > 0;
  el('list').replaceChildren(...cases.map((c) => {
    const a = assess(c);
    return make('li', {},
      make('button', { type: 'button', className: 'case', onclick: () => { example = false; open(c); el('slip').scrollIntoView({ block: 'center' }); } },
        make('b', { textContent: rupees(c.amount) }), make('span', { textContent: `${KINDS[c.kind].label}, ${nice(c.date)}` }),
        make('em', { textContent: STATUS[a.stage] }), make('strong', { textContent: a.owed ? rupees(a.owed) : 'Nothing due' })),
      make('button', { type: 'button', className: 'plain', textContent: 'Delete', ariaLabel: `Delete the ${rupees(c.amount)} case`, onclick: () => { cases = cases.filter((x) => x.id !== c.id); if (extra.id === c.id) extra.id = undefined; store(); draw(); } }));
  }));
}

/* ----- the slip ----- */
let shown = 0, frame;
function count(to) {
  cancelAnimationFrame(frame);
  const from = shown, start = performance.now();
  shown = to;
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) { el('owed').textContent = rupees(to); return; }
  const tick = (now) => {
    const t = Math.min(1, (now - start) / 700);
    el('owed').textContent = rupees(t === 1 ? to : Math.round(from + (to - from) * (1 - (1 - t) ** 3)));
    if (t < 1) frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
}
const link = (text, href, className = 'button') => make('a', { className, href, textContent: text, ...(href.startsWith('http') && { target: '_blank', rel: 'noopener' }) });
const button = (text, onclick, className = 'button') => make('button', { type: 'button', className, textContent: text, onclick });
async function copy(node, text) {
  const label = node.textContent;
  try { await navigator.clipboard.writeText(text); node.textContent = 'Copied'; } catch { node.textContent = 'Could not copy'; }
  setTimeout(() => { node.textContent = label; }, 1800);
}

function draw() {
  const c = read(), problem = problemWith(c);
  el('tag').textContent = example ? 'Example' : extra.id ? 'Tracking' : 'Your payment';
  el('problem').hidden = !problem; el('problem').textContent = problem ?? '';
  el('sum').hidden = Boolean(problem);
  if (problem) return;
  const a = assess(c);
  el('who').textContent = { wait: 'Your bank must return', closed: 'Fine due' }[a.stage] ?? 'Your bank owes you';
  count(a.owed);
  const rows = [['Paid', nice(c.date)], ['Had to be back by', nice(a.due)]];
  if (c.returned) rows.push(['Came back', nice(c.returned)]); else rows.push(['Payment', rupees(c.amount)]);
  if (a.late) rows.push([`${a.late} ${a.late === 1 ? 'day' : 'days'} late × ₹100`, rupees(a.fine)]);
  el('lines').replaceChildren(...rows.map(([k, v]) => make('div', {}, make('dt', { textContent: k }), make('dd', { textContent: v }))));
  const at = STEP[a.stage];
  el('path').hidden = at === undefined;
  [...el('path').children].forEach((li, i) => { li.className = i < at ? 'done' : i === at ? 'now' : ''; });
  el('next').textContent = a.next;

  const rbi = a.stage === 'ombudsman', mail = a.late ? bankLetter(c) : null;
  const letter = rbi ? ombudsmanText(c) : mail?.body;
  el('letterBox').hidden = !letter;
  el('letter').value = letter ?? '';
  const remind = (date, title, className) => link('Remind me on ' + nice(date), calendarLink(date, title, a.next), className);
  const does = {
    wait: () => [remind(addDays(a.due, 1), `Vuelta: is ${rupees(c.amount)} back?`)],
    complain: () => [link('Email my bank', mailLink(mail)), button('I sent it', () => save({ complained: today }), 'button light')],
    bank_has_it: () => [remind(addDays(a.askRbiAfter, 1), 'Vuelta: has the bank paid?')],
    ombudsman: () => [link('File with RBI', OMBUDSMAN)],
    check_fine: () => [link('Ask bank for the fine', mailLink(mail ?? {}))],
    closed: () => [],
  }[a.stage]();
  if (letter) does.push(button('Copy letter', (e) => copy(e.target, letter), 'button light'));
  if (!extra.id) does.push(button('Track this case', () => save(), 'plain'));
  el('actions').replaceChildren(...does);
  el('back').hidden = Boolean(c.returned);
  Object.assign(el('back').elements.returned, { min: c.date, max: today });
}

form.oninput = () => { if (example) { example = false; extra = {}; } if (extra.id && !problemWith(read())) save(); else draw(); }; // a half-typed edit never overwrites a saved case
form.onsubmit = (e) => e.preventDefault();
el('back').onsubmit = (e) => { e.preventDefault(); const returned = e.target.elements.returned.value; if (returned && !problemWith({ ...read(), returned })) { save({ returned }); e.target.reset(); } };
el('copyMcp').onclick = (e) => copy(e.target, el('mcp').textContent);
form.elements.date.max = today;

/* ----- start: a case from an AI link, else the last saved one, else an example ----- */
function start() {
  const c = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (c.kind && !problemWith(c)) { example = false; const { id: _, ...clean } = c; open(clean); history.replaceState(null, '', location.pathname); }
  else if (cases.length) open(cases[0]);
  else { example = true; open({ kind: 'upi_person', amount: 800, date: addDays(today, -12) }); }
}
store();
start();
addEventListener('hashchange', () => { if (location.hash.includes('kind=')) start(); });
