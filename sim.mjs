// Synthetic protocol test: feeds hello + batches, checks replies parse,
// seq echoes, orders respect caps (<=16/batch, size <= 1% reserve).
import { spawn } from "node:child_process";
const bot = spawn("node", ["main.ts"], { cwd: new URL(".", import.meta.url).pathname });
let buf = "", replies = [];
bot.stdout.on("data", (d) => { buf += d; let i; while ((i = buf.indexOf("\n")) >= 0) { replies.push(JSON.parse(buf.slice(0, i))); buf = buf.slice(i + 1); } });
const send = (o) => bot.stdin.write(JSON.stringify(o) + "\n");
send({ type: "hello", protocol: "agent-fun/replay/v2", seed: "1", capital: { lamports: "10000000000" } });
send("garbage line not json");
let slot = 1000;
for (let seq = 1; seq <= 30; seq++) {
  slot += 100;
  const events = [];
  if (seq === 1) events.push({ event: "CreateEvent", mint: "MINTA", slot, virtual_sol_reserves: "30000000000", virtual_token_reserves: "1000000000000000" });
  // rising coin: price doubles over batches, many distinct buyers
  const vSol = String(Math.floor(30e9 * (1 + seq * 0.08)));
  for (let u = 0; u < 8; u++) events.push({ event: "TradeEvent", mint: "MINTA", slot, is_buy: true, user: "user" + u, sol_amount: "400000000", virtual_sol_reserves: vSol, virtual_token_reserves: "900000000000000", real_sol_reserves: "20000000000" });
  send({ type: "batch", seq, slot, events, marks: [], fills: [], account: { cash_lamports: "10000000000", positions: seq > 5 ? [{ mint: "MINTA", token_amount: "123456", cost_lamports: "150000000" }] : [] } });
}
send({ type: "done", seq: 31, reason: "end_of_data", account: { cash_lamports: "10000000000", positions: [] } });
setTimeout(() => {
  bot.kill();
  const buys = replies.flatMap(r => r.orders).filter(o => o.side === "buy");
  const sells = replies.flatMap(r => r.orders).filter(o => o.side === "sell");
  console.log("replies:", replies.length, "seqs ok:", replies.every((r, i) => r.seq === i + 1));
  console.log("buys:", buys.length, "sells:", sells.length);
  console.log("buy size lamports:", buys[0]?.quote_lamports, "cap ok:", buys.every(b => Number(b.quote_lamports) <= 20e9 * 0.01));
  console.log("orders/batch <=16:", replies.every(r => r.orders.length <= 16));
}, 800);
