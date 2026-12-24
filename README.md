# Vuelta

**Payment failed? Get it back, with the fine.**

In India, when a payment fails but the money is debited, [RBI rules](https://www.rbi.org.in/Scripts/NotificationUser.aspx?Id=11693&Mode=0) give the bank a deadline to return it, then ₹100 for every late day. Vuelta works out what is owed and helps you get it.

Live: https://vuelta.ai-mcp-server.workers.dev

[![Watch the 58 second film](public/film.jpg)](https://vuelta.ai-mcp-server.workers.dev/#how)

- Days late, fine and total owed, for UPI, IMPS, ATM, online card and card machine payments
- A ready email to your bank, a calendar reminder for its 30 days, then the RBI Ombudsman complaint
- The last day to go to RBI: the [2026 Ombudsman scheme](https://www.rbi.org.in/commonman/Upload/English/FAQs/PDFs/RBIOS01072026.pdf) allows 90 days after the bank's 30, or after its last message
- No login. Cases stay in your browser unless you connect an AI app.

## Tell your AI, see it on the website

1. On the website press **Connect my AI app** and copy your private address.
2. Add it in ChatGPT, Claude, Google Antigravity or any app that supports remote MCP servers, with no authentication. The website shows the steps for each.
3. Say *"₹800 UPI to a friend failed 12 days ago and never came back."*

The case appears on the open website at once, with the amount due.

```mermaid
flowchart LR
  You -- talk --> AI[Your AI app] -- MCP --> B[(Your private board)] -- live --> W[Website]
```

| Tool | Does |
|---|---|
| `add_case` | saves a failed payment and shows it on the website |
| `my_cases` | lists cases and the total due |
| `update_case` | "I complained today", "the bank refused", "the money came back", "I got the compensation", or undo one of these |
| `write_letter` | letter to the bank, or to the RBI Ombudsman with the last day to file |
| `delete_case` | deletes a case |

The private address works like a password. **Disconnect** deletes your cases from the server; untouched boards are deleted after 180 days.

There is also an open address, `https://vuelta.ai-mcp-server.workers.dev/mcp`, that only calculates and writes letters and saves nothing.

## Run it

```bash
npm install
npm run dev
npm test
```

- `public/rules.js`: the rule, the maths and the letters, used by everything else
- `src/board.js`: storage and the live line to the website
- `src/index.js`: the tools an AI app can use
- `public/app.js`: the website

Not for fraud or money sent to the wrong person: for fraud in India call 1930. An independent helper, not a bank, RBI or legal service.
