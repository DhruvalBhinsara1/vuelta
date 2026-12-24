import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { KINDS, RBI, OMBUDSMAN, RBI_ASKS, addDays, todayIST, problemWith, assess, bankLetter, ombudsmanText, mailLink, calendarLink, caseLink } from '../public/rules.js';
export { Board } from './board.js';

const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }], isError: Boolean(value.problem) });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const line = z.string().max(80).regex(/^[^\r\n]*$/);
const SCOPE = 'India: a payment failed but the money was debited and not returned. Not for fraud or money sent to a wrong person (fraud: call 1930). Never ask for a PIN, OTP, card number or full account number.';
const details = {
  kind: z.enum(Object.keys(KINDS)).describe(Object.entries(KINDS).map(([key, k]) => `${key} = ${k.label}`).join('; ')),
  amount: z.number().positive().max(1e7).describe('Rupees debited'),
  bank: line.optional(),
  ref: line.optional().describe('UTR or transaction reference'),
};
const letterFor = (c) => {
  const a = assess(c);
  if (a.stage === 'ombudsman') return { complaint: ombudsmanText(c), file_at: OMBUDSMAN, last_day_to_file: a.fileBy, keep_ready: RBI_ASKS, helpline: '14448' };
  if (!a.late || a.stage === 'closed') return { note: a.next };
  const mail = bankLetter(c);
  return { ...mail, open_email: mailLink(mail), note: "Send it to the grievance email on the bank's own website." };
};

// Taking back a step also takes back what depends on it.
const UNDO = { complained: ['complained', 'complaintNo', 'replied'], bank_replied: ['replied'], returned: ['returned', 'finePaid'], compensation: ['finePaid'] };

/* ----- /mcp/<key>: the AI works on this person's cases, and their website follows along ----- */
function boardServer(board) {
  const server = new McpServer({ name: 'vuelta', version: '2.0.0' });
  const show = (c) => ({ ...c, status: assess(c) });
  // "12 days ago" is counted here, so the AI does not have to know today's date.
  const when = ({ days_ago, ...rest }) => (days_ago === undefined ? rest : { ...rest, date: addDays(todayIST(), -days_ago) });
  const saved = (r) => text(r.problem ? r : { ...show(r.saved), today: todayIST(), website: r.website_open ? 'Updated on their open website.' : 'Saved. It shows when they open the website.' });
  const quiet = { destructiveHint: false, openWorldHint: false };

  server.registerTool('add_case', {
    description: `Use when the user says a payment failed or money has not come back. Saves it and shows the amount due on their Vuelta website. ${SCOPE} Needs how they paid, the amount, and the date or how many days ago.`,
    inputSchema: z.object({ ...details, date: day.optional().describe('YYYY-MM-DD, if they gave a date'), days_ago: z.number().int().min(0).max(3000).optional().describe('If they said "yesterday" (1) or "12 days ago" (12)') }),
    annotations: { ...quiet, readOnlyHint: false },
  }, async (input) => saved(await board.save(when(input), 'ai')));
  server.registerTool('my_cases', { description: 'All saved failed payments with what is due and the next step.', inputSchema: z.object({}), annotations: { ...quiet, readOnlyHint: true } },
    async () => { const cases = (await board.list()).map(show); return text({ today: todayIST(), total_due: cases.reduce((n, c) => n + c.status.owed, 0), total_recovered: cases.reduce((n, c) => n + c.status.got, 0), cases }); });
  server.registerTool('update_case', {
    description: 'Change a saved case. Use it when they say they complained to the bank (complained_days_ago, 0 = today), got a complaint number, the bank replied but did not settle it (bank_replied_days_ago), the money came back (returned_days_ago), or the ₹100 a day fine, also called compensation, arrived too (compensation_days_ago). "I got everything" means both. If something was saved by mistake, name it in undo. Get the id from my_cases.',
    inputSchema: z.object({ id: line, kind: details.kind.optional(), amount: details.amount.optional(), bank: details.bank, ref: details.ref, date: day.optional(),
      complained_days_ago: z.number().int().min(0).max(3000).optional(), returned_days_ago: z.number().int().min(0).max(3000).optional(), compensation_days_ago: z.number().int().min(0).max(3000).optional(),
      bank_replied_days_ago: z.number().int().min(0).max(3000).optional(), complaint_number: line.optional(), undo: z.array(z.enum(Object.keys(UNDO))).optional() }),
    annotations: { ...quiet, readOnlyHint: false },
  }, async ({ complained_days_ago: told, returned_days_ago: back, compensation_days_ago: paid, bank_replied_days_ago: said, complaint_number: complaintNo, undo = [], ...rest }) => saved(await board.save({ ...rest,
    ...Object.fromEntries(undo.flatMap((u) => UNDO[u]).map((f) => [f, ''])), ...(complaintNo && { complaintNo }), ...(said !== undefined && { replied: addDays(todayIST(), -said) }),
    ...(told !== undefined && { complained: addDays(todayIST(), -told) }), ...(back !== undefined && { returned: addDays(todayIST(), -back) }), ...(paid !== undefined && { finePaid: addDays(todayIST(), -paid) }) }, 'ai')));
  server.registerTool('write_letter', { description: 'The letter for a saved case: to the bank, or to the RBI Ombudsman once 30 days have passed or the bank refused, with the last day to file. The user sends it; the website also has an Email button.', inputSchema: z.object({ id: line }), annotations: { ...quiet, readOnlyHint: true } },
    async ({ id }) => { const c = (await board.list()).find((x) => x.id === id); return text(c ? letterFor(c) : { problem: 'No case with that id. Look at my_cases.' }); });
  server.registerTool('delete_case', { description: 'Delete a saved case for good. Only when the user asks.', inputSchema: z.object({ id: line }), annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: false } },
    async ({ id }) => text(await board.remove(id, 'ai')));
  return server;
}

/* ----- /mcp: open to everyone, saves nothing ----- */
function openServer(site) {
  const server = new McpServer({ name: 'vuelta', version: '2.0.0' });
  const input = z.object({ ...details, date: day.describe('Date of the failed payment, YYYY-MM-DD'), complained: day.optional().describe('Date they complained to the bank, if they did'), replied: day.optional().describe('Date of the bank’s last reply, if it did not settle the matter'), complaintNo: line.optional().describe('Complaint number from the bank'), returned: day.optional().describe('Date the money came back, if it did') });
  const add = (name, description, run) => server.registerTool(name, { description, inputSchema: input, annotations: { readOnlyHint: true } }, (c) => {
    const problem = problemWith(c);
    return text(problem ? { problem } : { ...run(c, assess(c)), open_case: caseLink(site, c) });
  });
  add('check_failed_payment', `Works out the RBI return date, days late, the ₹100 a day fine, total owed and the next step. ${SCOPE}`, (c, a) => ({ ...a, rule: RBI }));
  add('write_bank_complaint', 'Write the refund and fine complaint to the bank. Returns a mail link that opens a ready email for the user to send, and a calendar link for the 30 day follow-up. It does not send anything itself.', (c, a) => {
    if (!a.late) return { note: a.next };
    const mail = bankLetter(c);
    return { ...mail, open_email: mailLink(mail), add_reminder: calendarLink(addDays(c.complained ?? todayIST(), 31), 'Vuelta: has the bank paid?', mail.subject), note: "Send it to the grievance email on the bank's own website." };
  });
  add('write_ombudsman_complaint', 'Write the free complaint to the RBI Ombudsman, once 30 days have passed since complaining to the bank or the bank refused. Gives the last day to file.', (c, a) => (a.stage === 'ombudsman' ? letterFor(c) : { not_yet: a.next }));
  return server;
}

// Safari plays a video only from a server that can send parts of it, which static files here cannot.
async function film(request, env) {
  const whole = await env.ASSETS.fetch(new Request(request.url));
  if (whole.status !== 200) return whole;
  const headers = new Headers(whole.headers);
  headers.set('accept-ranges', 'bytes'); headers.set('cache-control', 'public, max-age=86400');
  const [, a, b] = request.headers.get('range')?.match(/^bytes=(\d*)-(\d*)$/) ?? [];
  if (request.method === 'HEAD') return new Response(null, { headers });
  if (a === undefined || (!a && !b)) return new Response(whole.body, { headers });
  const file = await whole.arrayBuffer(), end = a && b ? Math.min(Number(b), file.byteLength - 1) : file.byteLength - 1, start = a ? Number(a) : Math.max(0, file.byteLength - Number(b));
  if (start > end) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${file.byteLength}` } });
  headers.set('content-range', `bytes ${start}-${end}/${file.byteLength}`); headers.set('content-length', String(end - start + 1));
  return new Response(file.slice(start, end + 1), { status: 206, headers });
}

// Proves to Google Search Console that this site is ours. Not a file in public/, because those redirect from .html.
const GOOGLE = 'google2c4ac6cba6c86c4e.html';

export default {
  async fetch(request, env) {
    const { pathname, origin } = new URL(request.url);
    if (/^\/film(-tall)?\.mp4$/.test(pathname)) return film(request, env);
    if (pathname === '/' + GOOGLE) return new Response('google-site-verification: ' + GOOGLE, { headers: { 'content-type': 'text/html' } });
    if (pathname === '/mcp') return createMcpHandler(() => openServer(origin)).fetch(request);
    const [, door, key] = pathname.match(/^\/(mcp|live)\/([0-9a-f]{32})$/) ?? [];
    if (!key) return pathname.startsWith('/mcp') || pathname.startsWith('/live') ? new Response('Not found', { status: 404 }) : env.ASSETS.fetch(origin + '/404').then((page) => new Response(page.body, { status: 404, headers: page.headers }));
    const { success } = await env.LIMIT.limit({ key: door === 'mcp' ? key : request.headers.get('cf-connecting-ip') ?? 'local' });
    if (!success) return new Response('Too many requests', { status: 429 });
    const board = env.BOARD.get(env.BOARD.idFromName(key));
    if (door === 'mcp') return createMcpHandler(() => boardServer(board)).fetch(request);
    return request.headers.get('upgrade') === 'websocket' ? board.fetch(request) : new Response('Not found', { status: 404 });
  },
};
