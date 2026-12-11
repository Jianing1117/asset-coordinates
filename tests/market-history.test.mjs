import test from "node:test";
import assert from "node:assert/strict";
import { parseMarketHistory, requireRecentQuote } from "../scripts/market-history.mjs";

function page(kind, { latest = "Dec 10, 2026", value, lastMonth } = {}) {
  const cape = kind === "cape";
  const rows = [];
  const end = new Date(`${lastMonth || (cape ? "2026-10" : "2026-11")}-01T00:00:00Z`);
  for (let d = new Date(cape ? "1881-01-01" : "1871-01-01"); d <= end; d.setUTCMonth(d.getUTCMonth() + 1)) {
    rows.unshift(`<tr><th scope="row"><time datetime="${d.toISOString().slice(0, 10)}">Month</time></th><td class="numeric">${cape ? "20.25" : "1,234.56"}</td></tr>`);
  }
  return `<div class="table-latest"><span>${cape ? "Latest estimate" : "Latest market close"} · ${latest}</span><strong>${value || (cape ? "36.89" : "7,048.43")}</strong></div>
    <table id="observations" data-slug="${cape ? "shiller-pe" : "s-p-500-historical-prices"}"><tbody>${rows.join("")}</tbody></table>`;
}

test("CAPE uses the actual date of the latest estimate, without backdating it to month start", () => {
  const s = parseMarketHistory(page("cape"), "cape");
  assert.equal(s.d[0], "1881-01-01");
  assert.equal(s.historyThrough, "2026-10-01");
  assert.equal(s.asOf, "2026-12-10");
  assert.equal(s.d.at(-1), "2026-12-10");
  assert.equal(s.v.at(-1), 36.89);
  assert.equal(s.d.length, 1751);
  assert.equal(s.d.includes("2026-11-01"), false);
});

test("monthly holding statistics exclude a daily quote and retain completed-month averages", () => {
  const s = parseMarketHistory(page("sp500"), "sp500");
  assert.equal(s.d[0], "1871-01-01");
  assert.equal(s.d.at(-1), "2026-11-01");
  assert.equal(s.asOf, "2026-11-30");
  assert.equal(s.quoteAsOf, "2026-12-10");
  assert.equal(s.v.at(-1), 1234.56);
  assert.equal(s.d.length, 1871);
  for (let i = 1; i < s.d.length; i++) {
    const previous = new Date(s.d[i - 1]);
    previous.setUTCMonth(previous.getUTCMonth() + 1);
    assert.equal(s.d[i], previous.toISOString().slice(0, 10));
  }
});

test("rejects wrong indicators, partial history, duplicate dates, and broken pages", () => {
  assert.throws(() => parseMarketHistory(page("sp500"), "cape"));
  assert.throws(() => parseMarketHistory(page("cape", { lastMonth: "1882-01" }), "cape"));
  const duplicate = page("cape").replace("</tbody>", '<tr><th><time datetime="1881-01-01">Duplicate</time></th><td>20</td></tr></tbody>');
  assert.throws(() => parseMarketHistory(duplicate, "cape"));
  const gap = page("sp500").replace(/<tr><th scope="row"><time datetime="2020-06-01">[\s\S]*?<\/tr>/, "");
  assert.throws(() => parseMarketHistory(gap, "sp500"));
  assert.throws(() => parseMarketHistory("<h1>Temporarily unavailable</h1>", "cape"));
  assert.throws(() => parseMarketHistory(page("cape").replace("Latest estimate", "Latest market close"), "cape"));
});

test("rejects nonpositive readings and invalid dates", () => {
  assert.throws(() => parseMarketHistory(page("cape", { value: "0.00" }), "cape"));
  assert.throws(() => parseMarketHistory(page("cape", { latest: "Feb 30, 2027" }), "cape"));
});

test("a fresh HTTP response with an old quote is rejected instead of being marked fresh", () => {
  const s = parseMarketHistory(page("cape"), "cape");
  assert.doesNotThrow(() => requireRecentQuote(s, new Date("2026-12-11T08:00:00Z")));
  assert.throws(() => requireRecentQuote(s, new Date("2026-12-24T08:00:00Z")));
  assert.throws(() => requireRecentQuote(s, new Date("2026-11-10T08:00:00Z")));
});
