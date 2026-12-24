# Vuelta

**Payment failed? Get it back, with the fine.**

In India, when a payment fails but the money is debited, [RBI rules](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693&Mode=0) give the bank a deadline to return it, then ₹100 for every late day. Vuelta works out what is owed and helps you get it.

Live: https://vuelta.ai-mcp-server.workers.dev

- Days late, fine and total owed, for UPI, IMPS, ATM and card machine payments
- A ready email to your bank, a calendar reminder for its 30 days, then the RBI Ombudsman complaint
- Cases stay in your browser. No login, nothing stored on a server.

## Use it from an AI app

Vuelta is an MCP server with no login: `https://vuelta.ai-mcp-server.workers.dev/mcp`

| Tool | Returns |
|---|---|
| `check_failed_payment` | due date, days late, fine, next step |
| `write_bank_complaint` | letter, a link that opens it as an email, a reminder link |
| `write_ombudsman_complaint` | complaint text, once 30 days have passed |

It writes; you send. Each answer has a link that opens the case on the website.

## Run it

```bash
npm install
npm run dev
npm test
```

The rules live in one file, `public/rules.js`, used by both the website and the MCP server.

Not for fraud or money sent to the wrong person: for fraud in India call 1930. An independent helper, not a bank, RBI or legal service.
