// The RBI rule, the maths and the letters. The website and the MCP server both use this file.
// Source: RBI (Digital Payments – Customer Protection) Directions, 2026, paragraph 4 and Table 1 (T = calendar day of the payment).
// They replaced the circular of 20 Sep 2019 on 24 Dec 2026 with the same days and the same ₹100, so older payments work out the same.
export const RBI = 'https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=13807&Mode=0';
export const OMBUDSMAN = 'https://cms.rbi.org.in';
// Reserve Bank - Integrated Ombudsman Scheme, 2026, in force since 1 July 2026. Questions 16 to 18 of RBI's own FAQ:
// go to RBI after 30 days of silence or as soon as the bank's reply does not satisfy you, and within 90 days after
// those 30 days end or the bank's last message, whichever is later.
export const SCHEME = 'https://www.rbi.org.in/commonman/Upload/English/FAQs/PDFs/RBIOS01072026.pdf';
const BANK_DAYS = 30, FILE_DAYS = 90;
export const RBI_ASKS = ['Copy of your complaint to the bank', 'Its date and complaint number', 'The bank’s reply, if you got one', 'Date, amount and reference of the payment', 'Your name, mobile number and postal address'];
const RULE = 'the RBI (Digital Payments – Customer Protection) Directions, 2026 (CO.DPSS.POLC.No.S992/02-10-006/2026-27 dated 24 December 2026)';
const BEFORE = 'circular DPSS.CO.PD No.629/02.01.014/2019-20 dated 20 September 2019';
const FINE = 100;
const START = '2019-10-15'; // the rule applies from here

export const KINDS = {
  upi_person: { label: 'UPI to a person', days: 1, what: 'The money left my account but did not reach the other person.' },
  upi_shop: { label: 'UPI to a shop', days: 5, what: 'The money left my account but the shop did not get a confirmation.' },
  card_online: { label: 'Card online', days: 5, what: 'My card was charged but the website or app did not get a confirmation.' },
  imps: { label: 'IMPS transfer', days: 1, what: 'The money left my account but was not credited to the other account.' },
  atm: { label: 'ATM gave no cash', days: 5, what: 'My account was debited but the ATM did not give the cash.' },
  card_shop: { label: 'Card machine at a shop', days: 5, what: 'My account was debited but the shop did not get a confirmation.' },
};

export const todayIST = () => new Date(Date.now() + 5.5 * 3600e3).toISOString().slice(0, 10);
export const addDays = (iso, n) => new Date(Date.parse(iso) + n * 864e5).toISOString().slice(0, 10);
const between = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / 864e5);
export const rupees = (n) => '₹' + Number(n).toLocaleString('en-IN');
export const nice = (iso) => new Date(iso + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const isDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s ?? '') && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;

export function problemWith({ kind, amount, date, complained, replied, returned, finePaid }, today = todayIST()) {
  if (!Object.hasOwn(KINDS, kind ?? '')) return 'Choose how you paid.';
  if (!(Number(amount) > 0 && Number(amount) <= 1e7)) return 'Enter the amount that was debited.';
  if (!isDate(date)) return 'Enter the date of the payment.';
  if (date > today) return 'The payment date is in the future.';
  if (date < START) return 'This rule covers payments from 15 October 2019.';
  for (const [d, name] of [[complained, 'complaint'], [replied, 'bank reply'], [returned, 'return'], [finePaid, 'compensation']])
    if (d && (!isDate(d) || d < date || d > today)) return `Check the ${name} date.`;
  if (replied && (!complained || replied < complained)) return 'The bank’s reply must come after your complaint. Enter the complaint date first.';
  if (finePaid && !returned) return 'Say when the payment itself came back first.';
  return null;
}

// Where the case stands today and what is owed.
export function assess(c, today = todayIST()) {
  const { days } = KINDS[c.kind];
  const amount = Number(c.amount);
  const due = addDays(c.date, days);
  const late = Math.max(0, between(due, c.returned || today));
  const fine = late * FINE;
  const askRbiAfter = c.complained ? addDays(c.complained, BANK_DAYS) : null;
  const fileBy = c.complained ? [addDays(askRbiAfter, FILE_DAYS), c.replied ? addDays(c.replied, FILE_DAYS) : ''].sort().at(-1) : null;
  // Money that came back late without the fine goes the same way: bank first, then RBI.
  const stage = c.returned && (!late || c.finePaid) ? 'closed'
    : !late ? 'wait'
    : !c.complained ? (c.returned ? 'check_fine' : 'complain')
    : today <= askRbiAfter && !c.replied ? 'bank_has_it'
    : today <= fileBy ? 'ombudsman' : 'rbi_late';
  const fileLeft = stage === 'ombudsman' ? between(today, fileBy) : null;
  const old = !c.complained && between(c.date, today) > 3 * 365 ? ' The payment is over 3 years old, so the bank or RBI may refuse it.' : '';
  const left = Math.max(0, between(today, due));
  const next = {
    wait: `${left ? `Not late yet. The bank has ${left} more ${left === 1 ? 'day' : 'days'}.` : 'Not late yet. Today is the bank’s last day to return it.'} If it is not back, the ₹${FINE} a day fine starts on ${nice(addDays(due, 1))}.`,
    complain: `It is late. Write to your bank today and keep the complaint number.${c.kind.startsWith('upi') ? ' Also raise a complaint on this payment inside your UPI app.' : ''}${old}`,
    bank_has_it: `Your bank has until ${nice(askRbiAfter ?? today)} to ${c.returned ? 'pay the fine' : 'settle it'}. After that, or as soon as it refuses, go to the RBI Ombudsman.`,
    ombudsman: `${c.replied ? 'The bank replied but did not settle it' : '30 days have passed'}. File a free complaint with the RBI Ombudsman by ${nice(fileBy ?? today)}${fileLeft ? ` (${fileLeft} ${fileLeft === 1 ? 'day' : 'days'} left)` : ', which is today'}. Later ones are refused.`,
    rbi_late: `RBI’s last day for this was ${nice(fileBy ?? today)}. If the bank wrote to you after your complaint, enter that date: RBI counts 90 days from its last message. If not, write to the bank again.`,
    check_fine: `It came back ${late} ${late === 1 ? 'day' : 'days'} late. Check your statement for a separate credit of ${rupees(fine)}. If it is missing, write to your bank.${old}`,
    closed: c.finePaid ? `Settled. You got back ${rupees(amount)} and the ${rupees(fine)} fine.` : 'It came back in time, so no fine is due.',
  }[stage];
  // What is still owed, and what has already come back.
  const owed = (c.returned ? 0 : amount) + (stage === 'closed' ? 0 : fine);
  const got = (c.returned ? amount : 0) + (c.finePaid ? fine : 0);
  return { due, late, left, fine, owed, got, stage, next, askRbiAfter, fileBy, fileLeft };
}

const facts = (c, a) => `Payment: ${rupees(c.amount)}, ${KINDS[c.kind].label}, on ${nice(c.date)}
Transaction reference: ${c.ref || '[UTR OR REFERENCE NUMBER]'}
Had to be returned by: ${nice(a.due)}${c.returned ? `\nReturned on: ${nice(c.returned)}` : ''}
Delay: ${a.late} ${a.late === 1 ? 'day' : 'days'}${c.complained ? `\nFirst complaint: ${nice(c.complained)}, number ${c.complaintNo || '[COMPLAINT NUMBER]'}` : ''}`;

export function bankLetter(c, today = todayIST()) {
  const a = assess(c, today);
  const asks = c.returned ? [`Pay the compensation of ${rupees(a.fine)} for ${a.late} ${a.late === 1 ? 'day' : 'days'} of delay.`]
    : [`Return ${rupees(c.amount)}.`, `Pay compensation of ₹${FINE} for each day of delay, ${rupees(a.fine)} as of today.`];
  return {
    subject: `Failed payment of ${rupees(c.amount)} on ${nice(c.date)}: ${c.returned ? 'compensation due' : 'refund and compensation'}${c.complained ? ', reminder' : ''}`,
    body: `To the Grievance Officer, ${c.bank || '[YOUR BANK]'}

${KINDS[c.kind].what}

${facts(c, a)}

Paragraph 4 of ${RULE} sets this time limit and compensation of ₹${FINE} per day of delay, to be paid without waiting for a claim. The Directions replaced ${BEFORE}, which set the same limit and compensation.

Please:
${[...asks, 'Give me a complaint number and a written reply.'].map((x, i) => `${i + 1}. ${x}`).join('\n')}

If this is not settled within 30 days I will complain to the RBI Ombudsman.

[YOUR NAME]
[REGISTERED MOBILE NUMBER]`,
  };
}

export function ombudsmanText(c, today = todayIST()) {
  const a = assess(c, today);
  return `Complaint against: ${c.bank || '[YOUR BANK]'}

${KINDS[c.kind].what}

${facts(c, a)}

${c.replied ? `The bank replied on ${nice(c.replied)}. The reply does not settle my complaint.` : 'The bank has not settled this in 30 days.'}

The bank has not followed paragraph 4 of ${RULE}, which replaced ${BEFORE} with the same limit and compensation.

Relief sought: ${c.returned ? '' : `return of ${rupees(c.amount)} and `}compensation of ₹${FINE} per day of delay, ${rupees(a.fine)}${c.returned ? '' : ' as of today'}.`;
}

export const mailLink = ({ subject, body }) => `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
export const calendarLink = (date, title, details) => 'https://calendar.google.com/calendar/render?' + new URLSearchParams({
  action: 'TEMPLATE', text: title, details, dates: `${date.replaceAll('-', '')}/${addDays(date, 1).replaceAll('-', '')}` });
// The case travels after the #, which browsers never send to a server.
export const caseLink = (site, c) => `${site}/#${new URLSearchParams(Object.entries(c).filter(([, v]) => v))}`;
