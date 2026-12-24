import { DurableObject } from 'cloudflare:workers';
import { problemWith } from '../public/rules.js';

// STORAGE. One board per person: it keeps their cases and tells their open website when something changes.
// The board's name is a long random key made in their browser. Whoever has the key has the board.
const MAX_CASES = 50, KEEP = 180 * 864e5;
const FIELDS = ['id', 'kind', 'amount', 'date', 'bank', 'ref', 'complained', 'complaintNo', 'replied', 'returned', 'finePaid'];

export class Board extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }
  async list() { return (await this.ctx.storage.get('cases')) ?? []; }
  async #keep(cases, id, by) {
    await this.ctx.storage.put('cases', cases);
    await this.ctx.storage.setAlarm(Date.now() + KEEP); // untouched for 180 days: deleted
    this.#tell({ cases, id, by });
  }
  #tell(news) { for (const ws of this.ctx.getWebSockets()) try { ws.send(JSON.stringify(news)); } catch {} }

  // Adds a case, or changes the one with this id. An empty value clears that field.
  async save(change, by) {
    const cases = await this.list();
    const old = cases.find((c) => c.id === change.id);
    if (by === 'ai' && change.id && !old) return { problem: 'No case with that id. Look at my_cases.' };
    const all = { ...old, ...change, id: change.id ?? crypto.randomUUID().slice(0, 8) };
    const now = Object.fromEntries(FIELDS.filter((f) => all[f]).map((f) => [f, f === 'amount' ? Number(all[f]) : String(all[f]).slice(0, 80)]));
    const problem = problemWith(now) ?? (!old && cases.length >= MAX_CASES ? 'The board is full. Delete an old case.' : null);
    if (problem) return { problem };
    await this.#keep([now, ...cases.filter((c) => c.id !== now.id)], now.id, by);
    return { saved: now, website_open: this.ctx.getWebSockets().length > 0 };
  }
  async remove(id, by) {
    const cases = await this.list();
    if (!cases.some((c) => c.id === id)) return { problem: 'No case with that id. Look at my_cases.' };
    await this.#keep(cases.filter((c) => c.id !== id), id, by);
    return { deleted: id };
  }
  alarm() { return this.ctx.storage.deleteAll(); }

  // The website's live line.
  fetch() {
    if (this.ctx.getWebSockets().length >= 20) return new Response('Too many windows', { status: 503 });
    const { 0: theirs, 1: ours } = new WebSocketPair();
    this.ctx.acceptWebSocket(ours);
    return new Response(null, { status: 101, webSocket: theirs });
  }
  async webSocketMessage(ws, raw) {
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m;
    try { m = JSON.parse(raw); } catch { return; }
    if (m?.save && typeof m.save === 'object') await this.save(m.save, 'site');
    else if (typeof m?.remove === 'string') await this.remove(m.remove, 'site');
    else if (m?.hello) ws.send(JSON.stringify({ cases: await this.list() }));
    else if (m?.forget) { await this.ctx.storage.deleteAlarm(); await this.ctx.storage.deleteAll(); this.#tell({ forgotten: true }); }
  }
}
