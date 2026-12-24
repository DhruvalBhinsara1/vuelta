import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert';
import { addDays, assess, rupees, problemWith, bankLetter, ombudsmanText, caseLink, calendarLink, KINDS } from './public/rules.js';

const base = { kind: 'upi_person', amount: 800, date: '2026-12-12' };

test('₹100 for each day after the limit, none on the last allowed day', () => {
  assert.deepEqual([assess(base, '2026-12-13').late, assess(base, '2026-12-13').stage], [0, 'wait']);
  assert.equal(assess(base, '2026-12-14').fine, 100);
  const a = assess(base, '2026-12-24');
  assert.deepEqual([a.due, a.late, a.fine, a.owed, a.stage], ['2026-12-13', 11, 1100, 1900, 'complain']);
  assert.equal(assess({ ...base, kind: 'upi_shop' }, '2026-12-24').fine, 700);
});

test('on the last allowed day it says so, and names the day the fine starts', () => {
  assert.match(assess({ ...base, date: '2026-12-23' }, '2026-12-24').next, /Today is the bank’s last day.*starts on 25 Dec 2026/);
  assert.match(assess({ ...base, kind: 'atm', date: '2026-12-23' }, '2026-12-24').next, /4 more days.*starts on 29 Dec 2026/);
  assert.equal(assess({ ...base, date: '2026-12-23' }, '2026-12-25').fine, 100);
});

test('the bank gets 30 days before the Ombudsman', () => {
  const c = { ...base, complained: '2026-12-24' };
  assert.equal(assess(c, '2027-01-23').stage, 'bank_has_it');
  assert.equal(assess(c, '2027-01-24').stage, 'ombudsman');
});

test('returned money: only the fine is left, and it stops growing', () => {
  const late = assess({ ...base, returned: '2026-12-16' }, '2027-03-01');
  assert.deepEqual([late.fine, late.owed, late.stage], [300, 300, 'check_fine']);
  assert.equal(assess({ ...base, returned: '2026-12-13' }, '2027-03-01').stage, 'closed');
});

test('once the fine arrives too, the case is settled', () => {
  const a = assess({ ...base, returned: '2026-12-24', finePaid: '2026-12-26' }, '2027-03-01');
  assert.deepEqual([a.stage, a.owed, a.got], ['closed', 0, 1900]);
  assert.match(a.next, /₹800 and the ₹1,100 fine/);
  assert.equal(assess({ ...base, returned: '2026-12-24' }, '2026-12-24').got, 800);
  assert.match(problemWith({ ...base, finePaid: '2026-12-20' }, '2026-12-24'), /came back first/);
});

test('bad input is refused', () => {
  const bad = (change) => problemWith({ ...base, ...change }, '2026-12-24');
  assert.equal(bad({}), null);
  for (const change of [{ kind: '__proto__' }, { kind: undefined }, { amount: 0 }, { amount: 'x' }, { date: '2026-02-30' }, { date: '2026-12-25' }, { date: '2018-01-01' }, { complained: '2026-12-01' }, { returned: '2027-01-01' }])
    assert.ok(bad(change), JSON.stringify(change));
});

test('letters carry the numbers and links carry the case', () => {
  for (const kind of Object.keys(KINDS)) assert.match(bankLetter({ ...base, kind }, '2026-12-24').body, /₹800/);
  assert.match(bankLetter(base, '2026-12-24').body, /₹1,100 as of today/);
  assert.doesNotMatch(bankLetter({ ...base, returned: '2026-12-16' }, '2026-12-24').body, /Return ₹800/);
  assert.match(ombudsmanText({ ...base, complained: '2026-12-24' }, '2027-02-01'), /24 Dec 2026/);
  assert.equal(caseLink('https://x', base), 'https://x/#kind=upi_person&amount=800&date=2026-12-12');
  assert.match(calendarLink('2026-12-31', 't', 'd'), /20261231%2F20270101/);
});

test('RBI takes complaints for 90 days after the bank’s 30, or after its last message', () => {
  const c = { ...base, complained: '2026-12-24' }, at = (change, day) => assess({ ...c, ...change }, day);
  assert.equal(at({}, '2027-01-24').fileBy, '2027-04-23');
  assert.deepEqual([at({}, '2027-04-23').stage, at({}, '2027-04-23').fileLeft], ['ombudsman', 0]);
  assert.match(at({}, '2027-04-23').next, /which is today/);
  assert.equal(at({}, '2027-04-24').stage, 'rbi_late');
  assert.deepEqual([at({ replied: '2027-04-01' }, '2027-04-24').stage, at({ replied: '2027-04-01' }, '2027-04-24').fileBy], ['ombudsman', '2027-06-30']);
  assert.equal(at({ replied: '2026-12-26' }, '2026-12-27').stage, 'ombudsman'); // refused: no need to wait
  assert.equal(at({ replied: '2026-12-26' }, '2026-12-27').fileBy, '2027-04-23'); // whichever is later
});

test('a late refund without the fine can also reach RBI', () => {
  const c = { ...base, returned: '2026-12-20', complained: '2026-12-21', complaintNo: 'SR42' };
  assert.equal(assess(c, '2026-12-30').stage, 'bank_has_it');
  assert.deepEqual([assess(c, '2027-01-21').stage, assess(c, '2027-01-21').owed], ['ombudsman', 700]);
  assert.match(ombudsmanText(c, '2027-01-21'), /number SR42/);
  assert.doesNotMatch(ombudsmanText(c, '2027-01-21'), /return of ₹800/);
  assert.equal(assess({ ...c, finePaid: '2027-01-22' }, '2027-01-23').stage, 'closed');
});

test('a bank reply needs a complaint before it', () => {
  assert.ok(problemWith({ ...base, replied: '2026-12-20' }, '2026-12-24'));
  assert.ok(problemWith({ ...base, complained: '2026-12-20', replied: '2026-12-19' }, '2026-12-24'));
  assert.equal(problemWith({ ...base, complained: '2026-12-20', replied: '2026-12-20' }, '2026-12-24'), null);
});

test('the payment types written into the page match the rules', () => {
  const page = readFileSync('public/index.html', 'utf8');
  assert.equal(page.match(/name="kind"/g).length, Object.keys(KINDS).length);
  for (const [key, k] of Object.entries(KINDS)) {
    assert.ok(page.includes(`value="${key}"><span>${k.label}</span>`), key);
    assert.ok(page.includes(`<tr><td>${k.label}</td><td>${k.days === 1 ? '1 day' : `${k.days} days`}</td>`), key);
  }
});

test('the guide pages say what the rules say', () => {
  const guide = readFileSync('public/upi-refund-rules.html', 'utf8'), letter = readFileSync('public/bank-complaint-letter.html', 'utf8');
  for (const k of Object.values(KINDS)) assert.ok(guide.includes(`<tr><td>${k.label}</td><td>${k.days === 1 ? '1 day' : `${k.days} days`}</td>`), k.label);
  for (const n of [3, 7, 15, 30]) {
    const [person, shop] = ['upi_person', 'upi_shop'].map((kind) => { const { fine } = assess({ kind, amount: 1, date: '2026-11-01' }, addDays('2026-11-01', n)); return fine ? rupees(fine) : 'Not late yet'; });
    assert.ok(guide.includes(`<tr><td>${n} days</td><td>${person}</td><td>${shop}</td></tr>`), `${n} days`);
  }
  assert.ok(letter.includes(bankLetter(base, '2026-12-24').body));
  for (const [, path] of readFileSync('public/sitemap.xml', 'utf8').matchAll(/workers\.dev\/([^<]+)</g)) assert.ok(readFileSync(`public/${path}.html`, 'utf8').includes(`rel="canonical" href="https://vuelta.ai-mcp-server.workers.dev/${path}"`), path);
});

test('letters and pages name the rule in force, not only the one it replaced', () => {
  const late = { ...base, complained: '2026-12-24' };
  for (const text of [bankLetter(base, '2026-12-24').body, ombudsmanText(late, '2027-01-24')]) assert.match(text, /Directions, 2026 \(CO\.DPSS\.POLC\.No\.S992\/02-10-006\/2026-27 dated 24 December 2026\)/);
  for (const file of ['public/index.html', 'public/upi-refund-rules.html', 'public/bank-complaint-letter.html', 'README.md', 'public/rules.js']) assert.ok(!readFileSync(file, 'utf8').includes('Id=11693'), file);
});
