// Testfolio 的公开月度表格；不使用需要登录的 CSV 下载。
const MONTHS = { Jan: "01", Feb: "02", Mar: "03", Apr: "04", May: "05", Jun: "06", Jul: "07", Aug: "08", Sep: "09", Oct: "10", Nov: "11", Dec: "12" };

export function parseMarketHistory(raw, kind) {
  const slug = kind === "cape" ? "shiller-pe" : "s-p-500-historical-prices";
  const table = raw.match(/<table\b[^>]*\bid=["']observations["'][^>]*>([\s\S]*?)<\/table>/i);
  if (!table || !table[0].includes(`data-slug="${slug}"`)) throw new Error("月度历史表格缺失或指标不符");
  const pairs = [];
  for (const row of table[1].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const date = row[1].match(/<time\b[^>]*datetime=["'](\d{4}-\d{2}-01)["']/i);
    const value = row[1].match(/<td\b[^>]*>\s*([\d,]+(?:\.\d+)?)\s*<\/td>/i);
    if (!date || !value) continue;
    const number = +value[1].replaceAll(",", "");
    if (!Number.isFinite(number) || number <= 0 || date[1].slice(5, 7) < "01" || date[1].slice(5, 7) > "12") throw new Error("月度历史值无效");
    pairs.push([date[1], number]);
  }
  pairs.sort(([a], [b]) => a.localeCompare(b));
  const firstDate = kind === "cape" ? "1881-01-01" : "1871-01-01";
  if (pairs.length < 1000 || pairs[0][0] !== firstDate || new Set(pairs.map(([d]) => d)).size !== pairs.length) throw new Error("月度历史不完整或日期重复");
  for (let i = 1; i < pairs.length; i++) {
    const expected = new Date(pairs[i - 1][0]);
    expected.setUTCMonth(expected.getUTCMonth() + 1);
    if (pairs[i][0] !== expected.toISOString().slice(0, 10)) throw new Error("月度历史存在缺月");
  }

  const label = kind === "cape" ? "Latest estimate" : "Latest market close";
  const latest = raw.match(/<div\b[^>]*class=["']table-latest["'][^>]*>\s*<span>\s*(Latest estimate|Latest market close)\s*·\s*([A-Z][a-z]{2}) (\d{1,2}), (\d{4})\s*<\/span>\s*<strong>\s*([\d,]+(?:\.\d+)?)\s*<\/strong>/);
  if (!latest || latest[1] !== label || !MONTHS[latest[2]]) throw new Error("最新观测值或日期缺失");
  const quoteAsOf = `${latest[4]}-${MONTHS[latest[2]]}-${latest[3].padStart(2, "0")}`;
  if (new Date(quoteAsOf).toISOString().slice(0, 10) !== quoteAsOf || quoteAsOf <= pairs.at(-1)[0]) throw new Error("最新观测日期无效");
  const quote = +latest[5].replaceAll(",", "");
  if (!Number.isFinite(quote) || quote <= 0) throw new Error("最新观测值无效");
  const historyThrough = pairs.at(-1)[0];
  // CAPE 明确保留日度估算的真实日期；持有期统计只用完整月份的均价。
  if (kind === "cape") pairs.push([quoteAsOf, quote]);
  const monthEnd = new Date(`${historyThrough.slice(0, 7)}-01T00:00:00Z`);
  monthEnd.setUTCMonth(monthEnd.getUTCMonth() + 1);
  monthEnd.setUTCDate(0);
  return { d: pairs.map(([d]) => d), v: pairs.map(([, v]) => v), quoteAsOf,
    asOf: kind === "cape" ? quoteAsOf : monthEnd.toISOString().slice(0, 10), historyThrough };
}

// 只用于新响应；失败时 source() 仍可使用旧缓存，并明确标为 stale。
export function requireRecentQuote(series, now = new Date()) {
  const ageDays = (now - new Date(series.quoteAsOf)) / 864e5;
  if (!Number.isFinite(ageDays) || ageDays > 10 || ageDays < -1) throw new Error(`来源最新读数日期异常：${series.quoteAsOf}`);
}
