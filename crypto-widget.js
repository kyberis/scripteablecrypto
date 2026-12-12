// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: orange; icon-glyph: coins;

// =====================================================
//  Crypto Portfolio Widget (BTC / ETH / SOL) — USD
// =====================================================
//
// Los saldos se leen on-chain desde estas direcciones (solo lectura,
// direcciones públicas, sin API keys):
const ADDRESSES = {
  BTC: ["TU_DIRECCION_BTC"],
  ETH: ["TU_DIRECCION_ETH"],
  SOL: ["TU_WALLET_SOL"],
  // Cuentas de stake de SOL (se suman al saldo de SOL)
  SOL_STAKE: ["TU_CUENTA_STAKE_SOL"],
};
//
// Puedes añadir más direcciones a cada lista; se suman.
// Funciona en tamaño pequeño, mediano y grande.
// =====================================================

const ASSETS = [
  { sym: "BTC", name: "Bitcoin",  color: "#F7931A", gecko: "bitcoin"  },
  { sym: "ETH", name: "Ethereum", color: "#8C8CFF", gecko: "ethereum" },
  { sym: "SOL", name: "Solana",   color: "#14F195", gecko: "solana"   },
];

const BG_TOP = new Color("#16181D");
const BG_BOTTOM = new Color("#0B0C0F");
const TEXT = Color.white();
const MUTED = new Color("#8A8F98");
const GREEN = new Color("#30D158");
const RED = new Color("#FF453A");

// ---------- Saldos on-chain ----------
async function postJSON(url, body) {
  const req = new Request(url);
  req.method = "POST";
  req.headers = { "Content-Type": "application/json" };
  req.body = JSON.stringify(body);
  req.timeoutInterval = 10;
  return await req.loadJSON();
}

async function getJSON(url) {
  const req = new Request(url);
  req.timeoutInterval = 10;
  return await req.loadJSON();
}

// Prueba cada endpoint hasta que uno funcione
async function firstOk(endpoints, fn) {
  let lastErr;
  for (const ep of endpoints) {
    try {
      return await fn(ep);
    } catch (e) {
      lastErr = e;
      console.log(ep + ": " + e);
    }
  }
  throw lastErr;
}

const BTC_APIS = ["https://mempool.space/api", "https://blockstream.info/api"];
const ETH_RPCS = [
  "https://ethereum-rpc.publicnode.com",
  "https://eth.llamarpc.com",
  "https://cloudflare-eth.com",
];
const SOL_RPCS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];

async function btcBalance(addr) {
  return firstOk(BTC_APIS, async (api) => {
    const d = await getJSON(api + "/address/" + addr);
    if (!d.chain_stats) throw new Error("respuesta inválida");
    const c = d.chain_stats, m = d.mempool_stats || {};
    const sats =
      c.funded_txo_sum - c.spent_txo_sum +
      (m.funded_txo_sum || 0) - (m.spent_txo_sum || 0);
    return sats / 1e8;
  });
}

async function ethBalance(addr) {
  return firstOk(ETH_RPCS, async (rpc) => {
    const d = await postJSON(rpc, {
      jsonrpc: "2.0", id: 1, method: "eth_getBalance", params: [addr, "latest"],
    });
    if (!d.result) throw new Error(JSON.stringify(d.error || d));
    // wei → ETH sin perder precisión en la parte entera
    const wei = BigInt(d.result);
    return Number(wei / 10n ** 9n) / 1e9;
  });
}

// Para wallets y cuentas de stake: lamports totales de la cuenta
async function solBalance(addr) {
  return firstOk(SOL_RPCS, async (rpc) => {
    const d = await postJSON(rpc, {
      jsonrpc: "2.0", id: 1, method: "getBalance", params: [addr],
    });
    if (!d.result || typeof d.result.value !== "number")
      throw new Error(JSON.stringify(d.error || d));
    return d.result.value / 1e9;
  });
}

async function sumOf(addrs, fn) {
  const vals = await Promise.all((addrs || []).map(fn));
  return vals.reduce((a, b) => a + b, 0);
}

async function getHoldings(cache) {
  const prev = (cache && cache.holdings) || {};
  const jobs = {
    BTC: () => sumOf(ADDRESSES.BTC, btcBalance),
    ETH: () => sumOf(ADDRESSES.ETH, ethBalance),
    SOL_LIQUID: () => sumOf(ADDRESSES.SOL, solBalance),
    SOL_STAKE: () => sumOf(ADDRESSES.SOL_STAKE, solBalance),
  };
  const h = {};
  let stale = false;
  await Promise.all(
    Object.entries(jobs).map(async ([k, fn]) => {
      try {
        h[k] = await fn();
      } catch (e) {
        console.log("Saldo " + k + ": " + e);
        if (typeof prev[k] !== "number") throw new Error("No se pudo leer el saldo de " + k);
        h[k] = prev[k];
        stale = true;
      }
    })
  );
  h.SOL = h.SOL_LIQUID + h.SOL_STAKE;
  return { holdings: h, stale };
}

// ---------- Precios ----------
async function fetchBinance() {
  const symbols = JSON.stringify(ASSETS.map((a) => a.sym + "USDT"));
  const url =
    "https://data-api.binance.vision/api/v3/ticker/24hr?symbols=" +
    encodeURIComponent(symbols);
  const req = new Request(url);
  req.timeoutInterval = 10;
  const data = await req.loadJSON();
  if (!Array.isArray(data)) throw new Error("Binance: respuesta inválida");
  const out = {};
  for (const t of data) {
    out[t.symbol.replace("USDT", "")] = {
      price: parseFloat(t.lastPrice),
      change: parseFloat(t.priceChangePercent),
    };
  }
  return out;
}

async function fetchCoinGecko() {
  const ids = ASSETS.map((a) => a.gecko).join(",");
  const url =
    "https://api.coingecko.com/api/v3/simple/price?ids=" + ids +
    "&vs_currencies=usd&include_24hr_change=true";
  const req = new Request(url);
  req.timeoutInterval = 10;
  const data = await req.loadJSON();
  const out = {};
  for (const a of ASSETS) {
    const d = data[a.gecko];
    if (d) out[a.sym] = { price: d.usd, change: d.usd_24h_change };
  }
  return out;
}

// Cache local por si no hay red
const fm = FileManager.local();
const cachePath = fm.joinPath(fm.cacheDirectory(), "crypto-widget-cache.json");

function readCache() {
  try {
    if (fm.fileExists(cachePath)) return JSON.parse(fm.readString(cachePath));
  } catch (e) {}
  return null;
}

async function getPrices(cache) {
  for (const fn of [fetchBinance, fetchCoinGecko]) {
    try {
      const prices = await fn();
      if (ASSETS.every((a) => prices[a.sym] && !isNaN(prices[a.sym].price)))
        return { prices, ts: Date.now(), stale: false };
    } catch (e) {
      console.log("Error obteniendo precios: " + e);
    }
  }
  if (cache && cache.prices) return { prices: cache.prices, ts: cache.ts, stale: true };
  throw new Error("Sin precios disponibles");
}

async function getData() {
  const cache = readCache();
  const [p, h] = await Promise.all([getPrices(cache), getHoldings(cache)]);
  if (!p.stale) {
    fm.writeString(cachePath, JSON.stringify({ prices: p.prices, ts: p.ts, holdings: h.holdings }));
  } else if (!h.stale) {
    fm.writeString(cachePath, JSON.stringify({ ...cache, holdings: h.holdings }));
  }
  return { prices: p.prices, ts: p.ts, stale: p.stale || h.stale, holdings: h.holdings };
}

// ---------- Formato ----------
function usd(n, decimals) {
  const d = decimals !== undefined ? decimals : n >= 1000 ? 0 : 2;
  return "$" + n.toLocaleString("en-US", {
    minimumFractionDigits: d,
    maximumFractionDigits: d,
  });
}
function pct(n) {
  return (n >= 0 ? "▲ " : "▼ ") + Math.abs(n).toFixed(2) + "%";
}
function qty(n) {
  return n.toLocaleString("en-US", { maximumFractionDigits: 6 });
}

// ---------- Widget ----------
function buildWidget(data, holdings) {
  const family = config.widgetFamily || "large";
  const w = new ListWidget();
  const g = new LinearGradient();
  g.colors = [BG_TOP, BG_BOTTOM];
  g.locations = [0, 1];
  w.backgroundGradient = g;
  w.setPadding(14, 14, 14, 14);
  w.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  const rows = ASSETS.map((a) => {
    const p = data.prices[a.sym];
    const amount = holdings[a.sym] || 0;
    return { ...a, amount, price: p.price, change: p.change, value: amount * p.price };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  const prevTotal = rows.reduce((s, r) => s + r.value / (1 + r.change / 100), 0);
  const totalChange = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : 0;
  const totalDelta = total - prevTotal;

  // Cabecera
  const title = w.addText("CRYPTO PORTFOLIO");
  title.font = Font.semiboldSystemFont(10);
  title.textColor = MUTED;

  w.addSpacer(2);
  const tot = w.addText(usd(total, total >= 10000 ? 0 : 2));
  tot.font = Font.boldRoundedSystemFont(family === "small" ? 22 : 26);
  tot.textColor = TEXT;
  tot.minimumScaleFactor = 0.5;
  tot.lineLimit = 1;

  const ch = w.addText(
    pct(totalChange) + (family === "small" ? "" : "  (" + (totalDelta >= 0 ? "+" : "-") + usd(Math.abs(totalDelta)) + ") 24h")
  );
  ch.font = Font.mediumSystemFont(11);
  ch.textColor = totalChange >= 0 ? GREEN : RED;

  w.addSpacer(family === "small" ? 6 : 10);

  // Filas por asset
  for (const r of rows) {
    const row = w.addStack();
    row.layoutHorizontally();
    row.centerAlignContent();

    const dot = row.addText("●");
    dot.font = Font.systemFont(family === "small" ? 8 : 10);
    dot.textColor = new Color(r.color);
    row.addSpacer(5);

    if (family === "small") {
      const s = row.addText(r.sym);
      s.font = Font.semiboldSystemFont(12);
      s.textColor = TEXT;
      row.addSpacer();
      const v = row.addText(usd(r.value, 0));
      v.font = Font.mediumMonospacedSystemFont(12);
      v.textColor = TEXT;
      v.minimumScaleFactor = 0.6;
      v.lineLimit = 1;
    } else {
      // Columna izquierda: símbolo + cantidad
      const left = row.addStack();
      left.layoutVertically();
      const s = left.addText(family === "large" ? r.sym + "  " + r.name : r.sym);
      s.font = Font.semiboldSystemFont(13);
      s.textColor = TEXT;
      let qLabel = qty(r.amount) + " " + r.sym;
      if (r.sym === "SOL" && holdings.SOL_STAKE > 0 && family === "large")
        qLabel += " · " + qty(holdings.SOL_STAKE) + " en stake";
      const q = left.addText(qLabel);
      q.font = Font.systemFont(10);
      q.textColor = MUTED;

      row.addSpacer();

      // Columna central: precio + 24h
      const mid = row.addStack();
      mid.layoutVertically();
      const pr = mid.addText(usd(r.price));
      pr.font = Font.mediumMonospacedSystemFont(12);
      pr.textColor = TEXT;
      const c = mid.addText(pct(r.change));
      c.font = Font.systemFont(10);
      c.textColor = r.change >= 0 ? GREEN : RED;

      row.addSpacer(12);

      // Columna derecha: valor + % del portfolio
      const right = row.addStack();
      right.layoutVertically();
      right.size = new Size(family === "large" ? 95 : 80, 0);
      const vText = right.addText(usd(r.value, 0));
      vText.font = Font.boldMonospacedSystemFont(13);
      vText.textColor = TEXT;
      vText.rightAlignText();
      vText.minimumScaleFactor = 0.6;
      vText.lineLimit = 1;
      const share = total > 0 ? (r.value / total) * 100 : 0;
      const sh = right.addText(share.toFixed(1) + "% del total");
      sh.font = Font.systemFont(10);
      sh.textColor = MUTED;
      sh.rightAlignText();
    }

    w.addSpacer(family === "small" ? 4 : family === "large" ? 12 : 6);
  }

  w.addSpacer();

  // Pie: hora de actualización
  const df = new DateFormatter();
  df.useShortTimeStyle();
  const foot = w.addText(
    (data.stale ? "⚠︎ datos en caché · " : "Actualizado ") + df.string(new Date(data.ts))
  );
  foot.font = Font.systemFont(9);
  foot.textColor = MUTED;

  return w;
}

function errorWidget(msg) {
  const w = new ListWidget();
  w.backgroundColor = BG_BOTTOM;
  const t = w.addText("⚠︎ " + msg);
  t.font = Font.systemFont(12);
  t.textColor = RED;
  return w;
}

// ---------- Main ----------
let widget;
try {
  const data = await getData();
  widget = buildWidget(data, data.holdings);
} catch (e) {
  widget = errorWidget(String(e.message || e));
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
