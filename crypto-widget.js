// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: orange; icon-glyph: coins;

// =====================================================
//  Crypto Portfolio Widget (BTC / ETH / SOL) — USD
// =====================================================
//
// 1) Pon aquí tus cantidades:
const HOLDINGS = {
  BTC: 0.10,
  ETH: 1.50,
  SOL: 20,
};
//
// 2) (Opcional) Puedes sobrescribirlas desde el widget sin tocar el código:
//    Mantén pulsado el widget → Editar widget → Parameter:
//      btc=0.25;eth=2;sol=15
//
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

// ---------- Holdings (código + parámetro del widget) ----------
function readHoldings() {
  const h = { ...HOLDINGS };
  const param = args.widgetParameter;
  if (param) {
    for (const part of param.split(/[;,]/)) {
      const [k, v] = part.split("=").map((s) => s && s.trim());
      if (!k || v === undefined) continue;
      const num = parseFloat(v.replace(",", "."));
      if (!isNaN(num)) h[k.toUpperCase()] = num;
    }
  }
  return h;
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

async function getPrices() {
  let prices = null;
  let stale = false;
  for (const fn of [fetchBinance, fetchCoinGecko]) {
    try {
      prices = await fn();
      if (ASSETS.every((a) => prices[a.sym] && !isNaN(prices[a.sym].price))) break;
      prices = null;
    } catch (e) {
      console.log("Error obteniendo precios: " + e);
    }
  }
  if (prices) {
    fm.writeString(cachePath, JSON.stringify({ prices, ts: Date.now() }));
    return { prices, ts: Date.now(), stale };
  }
  if (fm.fileExists(cachePath)) {
    const c = JSON.parse(fm.readString(cachePath));
    return { prices: c.prices, ts: c.ts, stale: true };
  }
  throw new Error("Sin precios disponibles");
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
      const q = left.addText(qty(r.amount) + " " + r.sym);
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
    (data.stale ? "⚠︎ sin conexión · " : "Actualizado ") + df.string(new Date(data.ts))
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
  const data = await getPrices();
  widget = buildWidget(data, readHoldings());
} catch (e) {
  widget = errorWidget(String(e.message || e));
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
