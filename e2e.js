// Run `npm run dev` first, or MCP_URL=https://.../mcp npm run test:e2e
import assert from 'node:assert';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { addDays, todayIST } from './public/rules.js';

const url = new URL(process.env.MCP_URL ?? 'http://localhost:8788/mcp');
for (const path of ['/', '/app.js', '/rules.js', '/style.css', '/icon.svg']) {
  const res = await fetch(new URL(path, url));
  assert.equal(res.status, 200, path);
  assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/, path);
}
// iPhones ask for the film in parts
for (const file of ['/film.mp4', '/film-tall.mp4']) {
  const part = await fetch(new URL(file, url), { headers: { range: 'bytes=100-199' } });
  assert.deepEqual([part.status, (await part.arrayBuffer()).byteLength, /^bytes 100-199\/\d{6,}$/.test(part.headers.get('content-range'))], [206, 100, true]);
}
const client = new Client({ name: 'test', version: '1.0.0' });
await client.connect(new StreamableHTTPClientTransport(url));
assert.deepEqual((await client.listTools()).tools.map((t) => t.name), ['check_failed_payment', 'write_bank_complaint', 'write_ombudsman_complaint']);
const call = async (name, args) => { const r = await client.callTool({ name, arguments: args }); return { error: r.isError, ...JSON.parse(r.content[0].text) }; };
const c = { kind: 'upi_person', amount: 800, date: addDays(todayIST(), -12) };
const found = await call('check_failed_payment', c);
assert.deepEqual([found.late, found.owed], [11, 1900]);
assert.match((await call('write_bank_complaint', c)).open_email, /^mailto:\?subject=/);
assert.ok((await call('write_ombudsman_complaint', c)).not_yet);
assert.ok((await call('check_failed_payment', { ...c, date: addDays(todayIST(), 5) })).error);
await client.close();

// A private board: the AI saves a case, the open website hears about it, and a stranger's board stays empty.
const newKey = () => Buffer.from(crypto.getRandomValues(new Uint8Array(16))).toString('hex');
const key = newKey();
const news = [];
const site = new WebSocket(new URL('/live/' + key, url).href.replace('http', 'ws'));
site.onmessage = (m) => news.push({ at: performance.now(), ...JSON.parse(m.data) });
await new Promise((resolve, reject) => { site.onopen = resolve; site.onerror = () => reject(new Error('no live line')); });
const until = async (test) => { for (let i = 0; i < 60; i++) { const hit = news.find(test); if (hit) return hit; await new Promise((r) => setTimeout(r, 50)); } throw new Error('the website heard nothing'); };
const join = async (k) => {
  const ai = new Client({ name: 'test', version: '1.0.0' });
  await ai.connect(new StreamableHTTPClientTransport(new URL('/mcp/' + k, url)));
  return { ai, ask: async (name, args = {}) => JSON.parse((await ai.callTool({ name, arguments: args })).content[0].text) };
};
const mine = await join(key), stranger = await join(newKey());
const asked = performance.now();
const added = await mine.ask('add_case', { kind: 'upi_person', amount: 800, days_ago: 12 });
assert.equal(added.status.owed, 1900);
const heard = await until((n) => n.by === 'ai' && n.id === added.id);
assert.equal((await stranger.ask('my_cases')).cases.length, 0);
assert.equal((await mine.ask('update_case', { id: added.id, complained_days_ago: 0 })).status.stage, 'bank_has_it');
assert.match((await mine.ask('write_letter', { id: added.id })).body, /₹1,100 as of today/);
const refused = await mine.ask('update_case', { id: added.id, bank_replied_days_ago: 0, complaint_number: 'SR42' });
assert.deepEqual([refused.status.stage, refused.status.fileBy], ['ombudsman', addDays(todayIST(), 120)]);
const toRbi = await mine.ask('write_letter', { id: added.id });
assert.match(toRbi.complaint, /number SR42/); assert.equal(toRbi.last_day_to_file, addDays(todayIST(), 120));
assert.equal((await mine.ask('update_case', { id: added.id, undo: ['bank_replied'] })).status.stage, 'bank_has_it');
assert.ok((await mine.ask('update_case', { id: added.id, returned_days_ago: 30 })).problem); // before it was paid
assert.ok((await mine.ask('update_case', { id: 'nope', amount: 5 })).problem);
const other = await mine.ask('add_case', { kind: 'upi_person', amount: 800, days_ago: 12 }); // "I got the money and the compensation"
const settled = (await mine.ask('update_case', { id: other.id, returned_days_ago: 0, compensation_days_ago: 0 })).status;
assert.deepEqual([settled.stage, settled.owed, settled.got], ['closed', 0, 1900]);
await mine.ask('delete_case', { id: other.id });
site.send(JSON.stringify({ save: { id: 'x', kind: '__proto__', amount: 1, date: '2026-12-01' } })); // junk is ignored
site.send(JSON.stringify({ save: { id: added.id, complained: '' } })); // the website can clear a field
await until((n) => n.by === 'site' && !n.cases[0].complained);
assert.deepEqual((await mine.ask('my_cases')).cases.map((x) => x.id), [added.id]);
site.send(JSON.stringify({ forget: true }));
await until((n) => n.forgotten);
assert.equal((await mine.ask('my_cases')).cases.length, 0);
site.close(); await mine.ai.close(); await stranger.ai.close();
const google = await fetch(new URL('/google2c4ac6cba6c86c4e.html', url), { redirect: 'manual' });
assert.deepEqual([google.status, await google.text()], [200, 'google-site-verification: google2c4ac6cba6c86c4e.html']);
assert.equal((await fetch(new URL('/no-such-page', url))).status, 404);
for (const bad of ['/mcp/short', '/live/' + 'z'.repeat(32), '/mcp/']) assert.equal((await fetch(new URL(bad, url), { method: 'POST' })).status, 404, bad);
console.log(`OK: ₹${found.owed}; the website heard the AI after ${Math.round(heard.at - asked)} ms`);
