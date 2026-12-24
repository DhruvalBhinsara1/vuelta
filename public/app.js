import { KINDS, RBI, OMBUDSMAN, SCHEME, RBI_ASKS, addDays, todayIST, rupees, nice, problemWith, assess, bankLetter, ombudsmanText, mailLink, calendarLink } from './rules.js';

const el = (id) => document.getElementById(id);
const make = (tag, props = {}, ...children) => { const node = Object.assign(document.createElement(tag), props); node.append(...children); return node; };
const EXTRA = ['complained', 'complaintNo', 'replied', 'returned', 'finePaid'];
// Words, colour and how many of the 4 steps are behind us.
const STATUS = {
  wait: ['Bank still has time', 'waiting', 1], complain: ['Write to your bank', 'act', 2], bank_has_it: ['Waiting for bank’s reply', 'waiting', 3],
  ombudsman: ['Complain to RBI', 'act', 4], rbi_late: ['RBI’s time is over', 'act', 4], check_fine: ['Money back, fine pending', 'back', 3], closed: ['Settled', 'back', 4],
};
const STEP = { wait: 0, complain: 1, bank_has_it: 2, ombudsman: 3, rbi_late: 3 };

el('rbi').href = RBI; el('scheme').href = SCHEME;
el('asks').append(...RBI_ASKS.map((x) => make('li', { textContent: x })));

/* ----- small movements: only where something changes, never for people who asked for less motion ----- */
const EASE = 'cubic-bezier(.23, 1, .32, 1)';
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const move = (node, from, duration = 240, delay = 0) => { if (!calm.matches) node?.animate([from, { opacity: 1, transform: 'none' }], { duration, delay, easing: EASE, fill: 'backwards' }); };
// One black pill that slides to the chosen button.
function glide(box) {
  const pill = make('i', { className: 'pill' });
  box.prepend(pill);
  const go = () => {
    const to = box.querySelector(':checked + span')?.parentElement;
    if (!to?.offsetWidth) { pill.classList.remove('on'); return; }
    // half a pixel inside the button's own border, so rounding never shows
    const first = !pill.classList.contains('on');
    pill.classList.toggle('jump', first); // the first one appears in place instead of flying in from the corner
    Object.assign(pill.style, { width: to.offsetWidth - 1 + 'px', height: to.offsetHeight - 1 + 'px', transform: `translate(${to.offsetLeft + .5}px, ${to.offsetTop + .5}px)` });
    if (first) { pill.offsetWidth; pill.classList.remove('jump'); }
    pill.classList.add('on');
  };
  box.addEventListener('change', go);
  new ResizeObserver(go).observe(box);
  document.fonts.ready.then(go);
  return go;
}
const glideKinds = glide(el('kinds'));
glide(document.querySelector('.apps'));

/* ----- the case on screen, and the saved ones ----- */
const form = el('form');
let extra = {}; // id, complained, returned: things the form does not show
let example = false, fromAi = false;
let cases = [];
try { const kept = JSON.parse(localStorage.getItem('cases')); if (Array.isArray(kept)) cases = kept.filter((c) => !problemWith(c)); } catch {}

const read = () => ({ ...Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, v.trim()])), ...extra });
function open(c) {
  for (const name of ['amount', 'date', 'bank', 'ref']) form.elements[name].value = c[name] ?? '';
  form.elements.kind.value = c.kind;
  extra = Object.fromEntries(['id', ...EXTRA].map((f) => [f, c[f]]));
  draw();
}
function clear() {
  form.reset();
  extra = {}; example = fromAi = false;
  draw();
}
function save(change = {}) {
  extra = { ...extra, ...change, id: extra.id ?? crypto.randomUUID() };
  example = false;
  const c = read();
  cases = [c, ...cases.filter((x) => x.id !== c.id)];
  tell(c.id, { save: { ...Object.fromEntries(EXTRA.map((f) => [f, ''])), ...JSON.parse(JSON.stringify(c)) } });
  store();
  draw();
}
function progress(a) {
  const [words, mood, steps] = STATUS[a.stage];
  const until = a.stage === 'bank_has_it' ? ` by ${nice(a.askRbiAfter)}` : a.stage === 'ombudsman' ? ` by ${nice(a.fileBy)}` : a.stage === 'wait' ? (a.left ? `, until ${nice(a.due)}` : ' until tonight') : '';
  const bars = make('i', {}, ...[1, 2, 3, 4].map((n) => make('u', { className: n <= steps ? 'on' : '' })));
  bars.setAttribute('aria-hidden', 'true');
  return make('em', { className: mood }, words + until, bars);
}
let rows; // what the list looked like before, to see what is new or changed
const PAGE = 5;
let showing = PAGE;
const ghost = el('list').firstElementChild; // grey stand-in while cases are on their way
function store() {
  try { localStorage.setItem('cases', JSON.stringify(cases)); } catch {}
  const waiting = Boolean(key) && !heard && !cases.length; // connected, but the server has not answered yet
  el('none').hidden = waiting || cases.length > 0;
  el('list').setAttribute('aria-busy', waiting);
  el('more').hidden = cases.length <= showing;
  el('more').textContent = `Show more (${Math.min(showing, cases.length)} of ${cases.length})`;
  if (rows && el('badge').textContent !== String(cases.length)) move(el('badge'), { transform: 'scale(1.5)' }, 300);
  el('badge').hidden = !cases.length; el('badge').textContent = cases.length;
  el('total').hidden = !cases.length;
  const sum = (what) => cases.reduce((n, c) => n + assess(c)[what], 0);
  el('total').textContent = [sum('owed') || !sum('got') ? `${rupees(sum('owed'))} to get back` : '', sum('got') ? `${rupees(sum('got'))} recovered` : ''].filter(Boolean).join(', ');
  const tops = new Map([...el('list').children].map((li) => [li.dataset.id, li.offsetTop]));
  el('list').replaceChildren(...waiting ? [ghost] : cases.slice(0, showing).map((c) => {
    const a = assess(c);
    const li = make('li', {},
      make('button', { type: 'button', className: 'case', onclick: () => { example = fromAi = false; open(c); el('slip').scrollIntoView({ block: 'center' }); } },
        make('b', { textContent: rupees(c.amount) }), make('span', { textContent: `${KINDS[c.kind].label}, ${nice(c.date)}` }),
        progress(a), make('strong', { textContent: rupees(a.owed || a.got) }, make('small', { textContent: !a.owed ? 'recovered' : c.returned ? 'fine due' : 'due' }))),
      make('button', { type: 'button', className: 'plain', textContent: 'Delete', ariaLabel: `Delete the ${rupees(c.amount)} case`, onclick: () => { cases = cases.filter((x) => x.id !== c.id); tell(c.id, { remove: c.id }); store(); if (extra.id === c.id) clear(); else draw(); } }));
    li.dataset.id = c.id;
    return li;
  }));
  const before = rows;
  rows = new Map(cases.map((c) => [c.id, assess(c).stage]));
  if (before && !waiting) for (const li of el('list').children) {
    const { id } = li.dataset, by = tops.get(id) - li.offsetTop;
    if (!tops.has(id)) move(li, { opacity: 0, transform: 'translateY(-10px)' });
    else if (by) move(li, { transform: `translateY(${by}px)` }, 280);
    if (before.get(id) !== rows.get(id)) li.querySelectorAll('.on').forEach((u, i) => move(u, { transform: 'scaleX(0)' }, 260, 80 + i * 70));
  }
}

/* ----- the slip ----- */
let shown = 0, frame, stage;
function count(to) {
  cancelAnimationFrame(frame);
  const from = shown, start = performance.now();
  shown = to;
  if (calm.matches) { el('owed').textContent = rupees(to); return; }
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
  if (node.dataset.busy) return; // a second press would remember "Copied" as the label
  const label = node.textContent;
  node.dataset.busy = 1; node.style.minWidth = node.offsetWidth + 'px'; // the button keeps its size
  let ok = true;
  try { await navigator.clipboard.writeText(text); } catch { ok = false; }
  const say = (words, tick) => { node.textContent = words; node.classList.toggle('copied', tick); };
  say(ok ? 'Copied' : 'Could not copy', ok);
  setTimeout(() => { say(label, false); node.style.minWidth = ''; delete node.dataset.busy; }, 1800);
}

// On a phone the bill is below the form, so a button at the bottom says it is ready and leads there.
let below = false, peekText = '';
const peek = () => { el('peek').hidden = !below || !peekText; el('peek').textContent = peekText; };
new IntersectionObserver(([slip]) => { below = !slip.isIntersecting && slip.boundingClientRect.top > 0; peek(); }, { rootMargin: '0px 0px -160px' }).observe(el('slip'));

function draw() {
  const c = read(), problem = problemWith(c);
  glideKinds();
  el('tag').textContent = example ? 'Example' : fromAi ? 'From your AI app' : extra.id ? 'Tracking' : 'Your payment';
  el('tag').classList.toggle('ai', fromAi);
  // Until all three answers are in, the bill stays blank and ticks them off.
  const answers = [c.kind, c.amount, c.date], waiting = answers.some((x) => !x);
  el('blank').hidden = !waiting;
  [...el('todo').children].forEach((li, i) => { li.className = answers[i] ? 'done' : ''; });
  el('mine').hidden = !cases.length;
  el('mine').firstElementChild.textContent = `See my ${cases.length === 1 ? 'saved case' : cases.length + ' saved cases'}`;
  el('problem').hidden = !problem || waiting; el('problem').textContent = problem ?? '';
  el('sum').hidden = Boolean(problem);
  if (problem) { stage = null; peekText = ''; peek(); return; }
  const a = assess(c);
  peekText = a.stage === 'wait' ? 'Not late yet. See the last day' : a.stage === 'closed' ? 'See the result' : `You’re owed ${rupees(a.owed)}. See what to do`;
  peek();
  el('who').textContent = { wait: 'Your bank must return, no fine yet', closed: 'You got back' }[a.stage] ?? 'Your bank owes you';
  count(a.owed || a.got);
  const rows = [['Paid', nice(c.date)], [a.stage === 'wait' ? 'Bank’s last day' : 'Had to be back by', a.stage === 'wait' && !a.left ? 'Today' : nice(a.due)]];
  if (c.returned) rows.push(['Came back', nice(c.returned)]); else rows.push(['Payment', rupees(c.amount)]);
  if (a.late) rows.push([`${a.late} ${a.late === 1 ? 'day' : 'days'} late × ₹100`, rupees(a.fine)]);
  if (a.stage === 'ombudsman') rows.push(['Last day to file with RBI', nice(a.fileBy)]);
  if (c.finePaid) rows.push(['Fine received', nice(c.finePaid)]);
  el('lines').replaceChildren(...rows.map(([k, v]) => make('div', {}, make('dt', { textContent: k }), make('dd', { textContent: v }))));
  el('path').classList.toggle('calm', a.stage === 'wait' || a.stage === 'bank_has_it');
  const at = STEP[a.stage];
  el('path').hidden = at === undefined;
  [...el('path').children].forEach((li, i) => { li.className = i < at ? 'done' : i === at ? 'now' : ''; });
  el('next').textContent = a.next;

  const rbi = a.stage === 'ombudsman', mail = a.late && a.stage !== 'closed' ? bankLetter(c) : null;
  const letter = rbi ? ombudsmanText(c) : mail?.body;
  el('letterBox').hidden = !letter;
  el('letter').value = letter ?? '';
  const remind = (date, title, className) => link('Remind me on ' + nice(date), calendarLink(date, title, a.next), className);
  const does = {
    wait: () => [remind(addDays(a.due, 1), `Vuelta: is ${rupees(c.amount)} back?`)],
    complain: () => [link('Email my bank', mailLink(mail)), button('I sent it', () => save({ complained: todayIST() }), 'button light')],
    bank_has_it: () => [remind(addDays(a.askRbiAfter, 1), 'Vuelta: has the bank paid?'), button('Bank refused', () => save({ replied: todayIST() }), 'button light')],
    ombudsman: () => [link('File with RBI', OMBUDSMAN), ...(a.fileLeft > 7 ? [remind(addDays(a.fileBy, -7), 'Vuelta: one week left to file with RBI', 'button light')] : [])],
    rbi_late: () => [link('Write to the bank again', mailLink(mail))],
    check_fine: () => [link('Ask bank for the fine', mailLink(mail ?? {})), button('I sent it', () => save({ complained: todayIST() }), 'button light'), button('I got the fine', () => save({ finePaid: todayIST() }), 'button light')],
    closed: () => [],
  }[a.stage]();
  if (letter) does.push(button('Copy letter', (e) => copy(e.target, letter), 'button light'));
  if (!extra.id) does.push(button('Track this case', () => save(), 'plain'));
  does.push(button(example ? 'Clear example' : extra.id ? 'New case' : 'Clear', clear, 'plain'));
  el('actions').replaceChildren(...does);
  if (stage && stage !== a.stage) { move(el('next'), { opacity: 0, transform: 'translateY(8px)' }); move(el('actions'), { opacity: 0, transform: 'translateY(8px)' }, 240, 60); }
  stage = a.stage;
  el('asksBox').hidden = !rbi;
  const dates = el('dates').elements;
  for (const f of EXTRA) {
    if (dates[f] !== document.activeElement) dates[f].value = c[f] ?? '';
    if (dates[f].type === 'date') Object.assign(dates[f], { min: c.date, max: todayIST() });
  }
  for (const [f, needs] of [['complaintNo', 'complained'], ['replied', 'complained'], ['finePaid', 'returned']]) dates[f].parentElement.hidden = !c[needs];
  el('datesProblem').hidden = true;
}

form.oninput = () => { fromAi = false; if (example) { example = false; extra = {}; } if (extra.id && !problemWith(read())) save(); else draw(); }; // a half-typed edit never overwrites a saved case
form.onsubmit = (e) => e.preventDefault();
el('dates').onsubmit = (e) => e.preventDefault();
// iPhones fill in today the moment an empty date box is opened, so there we wait until the calendar is closed.
const APPLE = CSS.supports('-webkit-touch-callout', 'none');
el('dates').onchange = ({ target }) => {
  if (APPLE && target === document.activeElement && target.type === 'date') target.addEventListener('blur', saveDates, { once: true });
  else saveDates();
};
function saveDates() {
  const now = Object.fromEntries([...new FormData(el('dates'))].map(([k, v]) => [k, v.trim()]));
  if (!now.complained) now.complaintNo = now.replied = ''; // taking back a step takes back what depends on it
  if (!now.returned) now.finePaid = '';
  const problem = problemWith({ ...read(), ...now });
  if (!problem) return save(now);
  el('datesProblem').textContent = problem; el('datesProblem').hidden = false;
}
// A page left open overnight must count from the new day.
let day;
function newDay() {
  if (day === todayIST()) return;
  day = form.elements.date.max = todayIST();
  store(); draw();
}
document.addEventListener('visibilitychange', newDay);

/* ----- the live line: what the AI app changes shows here at once ----- */
let key = null, line, heard = false;
try { key = localStorage.getItem('board'); } catch {}
const unsent = new Map(); // changes made while the line is down
function tell(id, message) {
  if (!key) return;
  unsent.set(id, message);
  if (line?.readyState === 1) flush();
}
function flush() { for (const m of unsent.values()) line.send(JSON.stringify(m)); unsent.clear(); }

let late;
function status(on = false) {
  clearTimeout(late);
  el('down').dataset.up = on;
  if (on || !key) el('down').hidden = true;
  else late = setTimeout(() => { el('down').hidden = false; }, 4000);
  el('connect').hidden = Boolean(key); el('connected').hidden = !key;
  el('privacy').textContent = key ? 'Your cases are kept on our server so your AI app can update them.' : 'What you type here is not sent to us.';
}
function listen() {
  status();
  if (!key) return;
  const mine = line = new WebSocket(location.origin.replace('http', 'ws') + '/live/' + key);
  mine.onopen = () => { status(true); flush(); mine.send('{"hello":true}'); };
  mine.onclose = () => { if (mine === line && key) { status(); setTimeout(listen, 2000); } };
  mine.onmessage = ({ data }) => {
    if (data === 'pong') return;
    const news = JSON.parse(data);
    if (news.forgotten) return disconnect();
    cases = news.cases.filter((c) => !problemWith(c));
    heard = true;
    store();
    const changed = cases.find((c) => c.id === news.id);
    if (news.by === 'ai' && changed) {
      example = false; fromAi = true;
      open(changed);
      el('slip').scrollIntoView({ block: 'start' });
      el('slip').animate?.([{ transform: 'translateY(-14px) rotate(-1.2deg)' }, { transform: 'none' }], { duration: calm.matches ? 0 : 420, easing: 'cubic-bezier(.23, 1, .32, 1)' });
    } else if (extra.id && !cases.some((c) => c.id === extra.id)) clear();
    else draw();
  };
}
setInterval(() => { newDay(); if (line?.readyState === 1) line.send('ping'); }, 30000);

function disconnect() {
  key = null; heard = false;
  asking(false);
  try { localStorage.removeItem('board'); } catch {}
  line?.close();
  status();
}
el('connect').firstElementChild.onclick = () => {
  key = [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');
  try { localStorage.setItem('board', key); } catch {}
  for (const c of cases) unsent.set(c.id, { save: c });
  listen();
};
const address = () => `${location.origin}/mcp/${key}`;
el('copyKey').onclick = (e) => copy(e.target, address());
el('copyClaude').onclick = (e) => copy(e.target, `claude mcp add --scope user --transport http vuelta ${address()}`);
// The server's reply to "forget" is what disconnects us, so we only say it is deleted when it is.
let patience;
function asking(on, words = '') {
  clearTimeout(patience);
  el('disconnect').disabled = on; el('disconnect').setAttribute('aria-busy', on);
  el('disconnectSays').textContent = words;
}
el('disconnect').onclick = () => {
  const failed = () => asking(false, 'Not deleted. We could not reach the server. Check your internet and try again.');
  if (line?.readyState !== 1) return failed();
  asking(true, 'Deleting…');
  line.send('{"forget":true}');
  patience = setTimeout(failed, 8000);
};
el('more').onclick = () => {
  const first = showing;
  showing += PAGE;
  store();
  el('list').children[first]?.querySelector('button').focus(); // keyboard users carry on where the new ones start
};

/* ----- start: a case from a link, else an empty form ----- */
function start() {
  const { id: _, ...c } = Object.fromEntries(new URLSearchParams(location.hash.slice(1)));
  if (!c.kind || problemWith(c)) return draw(); // keeps anything typed while the page was still loading
  example = false;
  open(c);
  history.replaceState(null, '', location.pathname);
}
// The menu closes after a choice, and the header marks the section on screen.
el('menu').onclick = (e) => { if (e.target.closest('a') && el('menu').matches(':popover-open')) el('menu').hidePopover(); };
// A section stays marked until the next one reaches the top, whatever its size; the last one stays to the end of the page.
const sections = [...document.querySelectorAll('.block')];
function moved() {
  document.querySelector('.top').classList.toggle('moved', scrollY > 8);
  const end = scrollY > 8 && scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  const here = end ? sections.at(-1) : sections.findLast((x) => x.getBoundingClientRect().top <= 200);
  for (const a of document.querySelectorAll('.top [href^="#"]')) a.toggleAttribute('data-here', a.hash === '#' + here?.id);
}
addEventListener('scroll', moved, { passive: true });
new ResizeObserver(moved).observe(document.body); // cases added or steps opened move the sections

// The example sentences arrive like chat messages, once.
if (!calm.matches) {
  const said = new IntersectionObserver((list) => { for (const { target, isIntersecting } of list) if (isIntersecting) { target.classList.remove('unsaid'); said.unobserve(target); } }, { rootMargin: '0px 0px -12%' });
  for (const li of document.querySelectorAll('.talk li')) { li.classList.add('unsaid'); said.observe(li); }
}

/* ----- the film: downloaded only when someone presses play ----- */
const film = el('film'), video = el('video'), play = el('play');
const label = (words, busy = false) => { play.textContent = words; play.setAttribute('aria-busy', busy); };
// Phones get the tall film, bigger screens the wide one. Both have the same timing, so turning or resizing midway carries on from the same second.
const small = matchMedia('(max-width: 600px)');
const fit = () => {
  const src = small.matches ? '/film-tall.mp4?v=2' : '/film.mp4?v=2'; // ?v= changes with the film, so nobody is shown a stored old one
  if (video.getAttribute('src') === src || document.fullscreenElement || video.webkitDisplayingFullscreen) return;
  const at = video.ended ? 0 : video.currentTime, going = !video.paused;
  video.src = src; film.classList.remove('on');
  if (at) video.addEventListener('loadedmetadata', () => { video.currentTime = at; }, { once: true });
  if (going) video.play().catch(() => {});
};
small.onchange = () => { if (video.src) fit(); };
const toggle = () => {
  if (!video.paused) return video.pause();
  fit();
  label('Loading', true);
  // On a phone it fills the screen, sideways for the wide film where the phone allows it. iPhones do this by themselves.
  if (matchMedia('(max-width: 820px), (max-height: 500px)').matches) video.requestFullscreen?.().then(() => small.matches || screen.orientation.lock?.('landscape')).catch(() => {});
  video.play().catch((e) => { if (e.name !== 'AbortError') label('Could not play. Try again'); });
};
play.onclick = video.onclick = toggle;
video.onplaying = () => { film.classList.add('on', 'playing'); label('Pause'); };
video.onwaiting = () => label('Loading', true);
video.onpause = () => { film.classList.remove('playing'); label('Carry on'); };
video.onended = () => { film.classList.remove('on', 'playing'); label('Watch again'); if (document.fullscreenElement) document.exitFullscreen(); else video.webkitExitFullscreen?.(); };
video.onerror = () => label('Could not play. Try again');
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) video.pause(); });

el('showExample').onclick = () => { example = true; open({ kind: 'upi_person', amount: 800, date: addDays(todayIST(), -12) }); };
day = form.elements.date.max = todayIST();
store();
start();
listen();
for (const b of document.querySelectorAll('#showExample, #connect button, #play')) b.disabled = false;
el('loading').remove();
addEventListener('hashchange', () => { if (location.hash.includes('kind=')) start(); });
