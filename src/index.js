import { McpServer, createMcpHandler } from '@modelcontextprotocol/server';
import * as z from 'zod';
import { KINDS, RBI, OMBUDSMAN, addDays, todayIST, problemWith, assess, bankLetter, ombudsmanText, mailLink, calendarLink, caseLink } from '../public/rules.js';

// Open to everyone on purpose: it only does date maths and writes text. No AI bill, no accounts, nothing stored.
const text = (value) => ({ content: [{ type: 'text', text: JSON.stringify(value, null, 1) }] });
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).describe('YYYY-MM-DD');
const line = z.string().max(80).regex(/^[^\r\n]*$/);
const input = z.object({
  kind: z.enum(Object.keys(KINDS)).describe(Object.entries(KINDS).map(([key, k]) => `${key} = ${k.label}`).join('; ')),
  amount: z.number().positive().max(1e7).describe('Rupees debited'),
  date: day.describe('Date of the failed payment, YYYY-MM-DD'),
  bank: line.optional(),
  ref: line.optional().describe('UTR or transaction reference. Never ask for a PIN, OTP, card number or full account number.'),
  complained: day.optional().describe('Date the user complained to the bank, if they did'),
  returned: day.optional().describe('Date the money came back, if it did'),
});

function buildServer(site) {
  const server = new McpServer({ name: 'vuelta', version: '1.0.0' });
  const add = (name, description, run) => server.registerTool(name, { description, inputSchema: input }, (c) => {
    const problem = problemWith(c);
    return problem ? { ...text({ problem }), isError: true } : text({ ...run(c, assess(c)), open_case: caseLink(site, c) });
  });

  add('check_failed_payment', 'India: a payment failed but money was debited. Works out the RBI return date, days late, the ₹100 a day fine, total owed and the next step. Not for fraud or money sent to a wrong person (fraud: call 1930).',
    (c, a) => ({ ...a, rule: RBI }));
  add('write_bank_complaint', 'Write the refund and fine complaint to the bank. Returns a mail link that opens a ready email for the user to send, and a calendar link for the 30 day follow-up. It does not send anything itself.', (c, a) => {
    if (!a.late) return { note: a.next };
    const mail = bankLetter(c);
    return { ...mail, open_email: mailLink(mail), add_reminder: calendarLink(addDays(c.complained ?? todayIST(), 31), 'Vuelta: has the bank paid?', mail.subject), note: "Send it to the grievance email on the bank's own website." };
  });
  add('write_ombudsman_complaint', 'Write the free complaint to the RBI Ombudsman, once 30 days have passed since complaining to the bank.', (c, a) =>
    (a.stage === 'ombudsman' ? { complaint: ombudsmanText(c), file_at: OMBUDSMAN, helpline: '14448' } : { not_yet: a.next }));
  return server;
}

export default {
  fetch(request) {
    const url = new URL(request.url);
    if (url.pathname !== '/mcp') return Response.redirect(url.origin, 302);
    return createMcpHandler(() => buildServer(url.origin)).fetch(request);
  },
};
