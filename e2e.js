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
console.log('OK: ₹' + found.owed);
