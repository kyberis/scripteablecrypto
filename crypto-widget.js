// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: orange; icon-glyph: coins;

// =====================================================
//  Crypto Portfolio Widget (BTC / ETH / SOL) — USD
// =====================================================
//
// 1) Direcciones de tus wallets (públicas). Puedes poner varias por moneda.
//    El script consulta el saldo on-chain de cada una y las suma.
//    Deja la lista vacía [] si no tienes wallet de esa moneda.
const WALLETS = {
  BTC: [
    // "bc1q...",
  ],
  ETH: [
    // "0x...",
  ],
  SOL: [
    // "7xKX...",
  ],
};
//
// 2) Cantidades extra que no están en esas wallets (exchanges, cold storage
//    que no quieres publicar, etc.). Se suman al saldo de las wallets.
const EXTRA = {
  BTC: 0,
  ETH: 0,
  SOL: 0,
};
//
// 3) (Opcional) Puedes sobrescribir las cantidades EXTRA desde el widget:
//    Mantén pulsado el widget → Editar widget → Parameter:
//      btc=0.25;eth=2;sol=15
//
// Notas:
//  - Solo se lee el saldo nativo: BTC, ETH (sin tokens ERC-20) y SOL
//    (sin tokens SPL ni SOL en staking).
//  - BTC: direcciones sueltas (bc1…, 1…, 3…). No admite xpub/zpub.
//  - Solo se usan direcciones públicas. NUNCA pongas aquí claves privadas
//    ni frases semilla.
//
// Funciona en tamaño pequeño, mediano y grande.
// =====================================================

const ASSETS = [
  { sym: "BTC", name: "Bitcoin",  color: "#F7931A", gecko: "bitcoin"  },
  { sym: "ETH", name: "Ethereum", color: "#8C8CFF", gecko: "ethereum" },
  { sym: "SOL", name: "Solana",   color: "#14F195", gecko: "solana"   },
];

// APIs públicas sin API key. Se prueban en orden: si una falla, va la siguiente.
const BTC_APIS = [
  "https://mempool.space/api/address/",
  "https://blockstream.info/api/address/",
];
const ETH_RPCS = [
  "https://ethereum-rpc.publicnode.com",
  "https://eth.llamarpc.com",
  "https://rpc.ankr.com/eth",
];
const SOL_RPCS = [
  "https://api.mainnet-beta.solana.com",
  "https://solana-rpc.publicnode.com",
];

const BG_TOP = new Color("#16181D");
const BG_BOTTOM = new Color("#0B0C0F");
const TEXT = Color.white();
const MUTED = new Color("#8A8F98");
const GREEN = new Color("#30D158");
const RED = new Color("#FF453A");
const AMBER = new Color("#FFB340");

// ---------- Cantidades extra (código + parámetro del widget) ----------
function readExtra() {
  const h = { ...EXTRA };
  const param = args.widgetParameter;
  if (param) {
    for (const part of param.split(";")) {
      const [k, v] = part.split("=").map((s) => s && s.trim());
      if (!k || v === undefined) continue;
      const num = parseFloat(v.replace(",", "."));
      if (!isNaN(num)) h[k.toUpperCase()] = num;
    }
  }
  return h;
}

// ---------- HTTP ----------
async function getJSON(url) {
  const req = new Request(url);
  req.timeoutInterval = 10;
  return await req.loadJSON();
}

async function rpc(url, method, params) {
  const req = new Request(url);
  req.method = "POST";
  req.timeoutInterval = 10;
  req.headers = { "Content-Type": "application/json" };
  req.body = JSON.stringify({ jsonrpc: "2.0", id: 1, method, params });
  const res = await req.loadJSON();
  if (res.error) throw new Error(method + ": " + (res.error.message || JSON.stringify(res.error)));
  return res.result;
}

// Prueba cada endpoint hasta que uno responda bien.
async function firstOk(endpoints, fn) {
  let lastErr;
  for (const ep of endpoints) {
    try {
      return await fn(ep);
    } catch (e) {
      lastErr = e;
      console.log("Falló " + ep + ": " + e);
    }
  }
  throw lastErr || new Error("Sin endpoints");
}

// ---------- Saldos on-chain ----------
async function btcBalance(addr) {
  return firstOk(BTC_APIS, async (base) => {
    const d = await getJSON(base + addr);
    if (!d || !d.chain_stats) throw new Error("respuesta inválida");
    const c = d.chain_stats;
    const m = d.mempool_stats || { funded_txo_sum: 0, spent_txo_sum: 0 };
    const sats = c.funded_txo_sum - c.spent_txo_sum + m.funded_txo_sum - m.spent_txo_sum;
    return sats / 1e8;
  });
}

async function ethBalance(addr) {
  return firstOk(ETH_RPCS, async (url) => {
    const hex = await rpc(url, "eth_getBalance", [addr, "latest"]);
    if (typeof hex !== "string") throw new Error("respuesta inválida");
    const wei = BigInt(hex);
    // Dividimos en dos pasos para no perder precisión con números grandes.
    return Number(wei / 1000000000n) / 1e9;
  });
}

async function solBalance(addr) {
  return firstOk(SOL_RPCS, async (url) => {
    const r = await rpc(url, "getBalance", [addr]);
    if (!r || typeof r.value !== "number") throw new Error("respuesta inválida");
    return r.value / 1e9;
  });
}

const BALANCE_FN = { BTC: btcBalance, ETH: ethBalance, SOL: solBalance };

// Cache local por si no hay red
const fm = FileManager.local();
const priceCachePath = fm.joinPath(fm.cacheDirectory(), "crypto-widget-cache.json");
const balCachePath = fm.joinPath(fm.cacheDirectory(), "crypto-widget-balances.json");

function readCache(path) {
  try {
    return fm.fileExists(path) ? JSON.parse(fm.readString(path)) : null;
  } catch (e) {
    return null;
  }
}

// Devuelve { BTC: { amount, wallets, stale }, ... }
async function getWalletBalances() {
  const cache = readCache(balCachePath) || {};
  const out = {};
  await Promise.all(
    ASSETS.map(async (a) => {
      const addrs = (WALLETS[a.sym] || []).map((s) => String(s).trim()).filter((s) => s);
      if (addrs.length === 0) {
        out[a.sym] = { amount: 0, wallets: 0, stale: false };
        return;
      }
      const results = await Promise.all(
        addrs.map(async (addr) => {
          try {
            const v = await BALANCE_FN[a.sym](addr);
            cache[a.sym + ":" + addr] = v;
            return { v, stale: false };
          } catch (e) {
            console.log("Saldo " + a.sym + " " + addr + " falló: " + e);
            const cached = cache[a.sym + ":" + addr];
            return { v: typeof cached === "number" ? cached : 0, stale: true };
          }
        })
      );
      out[a.sym] = {
        amount: results.reduce((s, r) => s + r.v, 0),
        wallets: addrs.length,
        stale: results.some((r) => r.stale),
      };
    })
  );
  try {
    fm.writeString(balCachePath, JSON.stringify(cache));
  } catch (e) {}
  return out;
}

// ---------- Precios ----------
async function fetchBinance() {
  const symbols = JSON.stringify(ASSETS.map((a) => a.sym + "USDT"));
  const data = await getJSON(
    "https://data-api.binance.vision/api/v3/ticker/24hr?symbols=" + encodeURIComponent(symbols)
  );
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
  const data = await getJSON(
    "https://api.coingecko.com/api/v3/simple/price?ids=" + ids +
    "&vs_currencies=usd&include_24hr_change=true"
  );
  const out = {};
  for (const a of ASSETS) {
    const d = data[a.gecko];
    if (d) out[a.sym] = { price: d.usd, change: d.usd_24h_change };
  }
  return out;
}

async function getPrices() {
  for (const fn of [fetchBinance, fetchCoinGecko]) {
    try {
      const prices = await fn();
      if (ASSETS.every((a) => prices[a.sym] && !isNaN(prices[a.sym].price))) {
        const ts = Date.now();
        fm.writeString(priceCachePath, JSON.stringify({ prices, ts }));
        return { prices, ts, stale: false };
      }
    } catch (e) {
      console.log("Error obteniendo precios: " + e);
    }
  }
  const c = readCache(priceCachePath);
  if (c) return { prices: c.prices, ts: c.ts, stale: true };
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
function buildWidget(data, balances, extra) {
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
    const b = balances[a.sym] || { amount: 0, wallets: 0, stale: false };
    const amount = b.amount + (extra[a.sym] || 0);
    return {
      ...a,
      amount,
      wallets: b.wallets,
      balStale: b.stale,
      price: p.price,
      change: p.change,
      value: amount * p.price,
    };
  });
  const total = rows.reduce((s, r) => s + r.value, 0);
  const prevTotal = rows.reduce((s, r) => s + r.value / (1 + r.change / 100), 0);
  const totalChange = prevTotal > 0 ? ((total - prevTotal) / prevTotal) * 100 : 0;
  const totalDelta = total - prevTotal;
  const anyBalStale = rows.some((r) => r.balStale);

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
    pct(totalChange) +
      (family === "small" ? "" : "  (" + (totalDelta >= 0 ? "+" : "-") + usd(Math.abs(totalDelta)) + ") 24h")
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
      const s = row.addText(r.sym + (r.balStale ? " ⚠︎" : ""));
      s.font = Font.semiboldSystemFont(12);
      s.textColor = r.balStale ? AMBER : TEXT;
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
      if (family === "large" && r.wallets > 0) {
        qLabel += " · " + r.wallets + (r.wallets === 1 ? " wallet" : " wallets");
      }
      if (r.balStale) qLabel += " ⚠︎";
      const q = left.addText(qLabel);
      q.font = Font.systemFont(10);
      q.textColor = r.balStale ? AMBER : MUTED;
      q.lineLimit = 1;
      q.minimumScaleFactor = 0.7;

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
  let footText = (data.stale ? "⚠︎ sin conexión · " : "Actualizado ") + df.string(new Date(data.ts));
  if (anyBalStale && family !== "small") footText += " · ⚠︎ saldo en caché";
  const foot = w.addText(footText);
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
  // Primero los saldos de las wallets, luego las cotizaciones.
  const balances = await getWalletBalances();
  const data = await getPrices();
  widget = buildWidget(data, balances, readExtra());
} catch (e) {
  widget = errorWidget(String(e.message || e));
}

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentLarge();
}
Script.complete();
