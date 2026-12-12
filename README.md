# Scriptable Crypto Portfolio Widget

An iOS home-screen widget for [Scriptable](https://scriptable.app) that shows
your **BTC**, **ETH** and **SOL** holdings valued in **USD**: the total
portfolio value plus a line for each asset.

You configure your **public wallet addresses**. Each time the widget refreshes,
it reads the current on-chain balances, then fetches prices.

## Features

- **On-chain balances** from your wallet addresses. You can add several
  addresses per coin, and their balances are added together.
- **Extra amounts** for coins held elsewhere, such as on an exchange. These are
  added to the wallet balances.
- **Total value** in USD, with its 24h change in % and in dollars.
- **One row per asset** showing:
  - the amount you hold
  - the current USD price and its 24h change
  - the value of your position
  - its share of the total portfolio
- **Small, medium and large** widget sizes. The small widget shows only the
  total and each asset's value.
- **Price sources:** Binance's public market-data API, with CoinGecko as a
  fallback. Neither needs an API key.
- **Offline cache:** if prices can't be fetched, the widget shows the last ones
  it got, marked "⚠︎ sin conexión". If a wallet balance can't be fetched, it
  uses the last known balance and marks that asset with ⚠︎.
- **Refresh:** asks iOS to refresh about every 15 minutes. iOS decides when it
  actually does.

## Installation

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)
   from the App Store.
2. Open Scriptable, tap **+**, and paste the contents of
   [`crypto-widget.js`](crypto-widget.js). Name the script, for example
   `Crypto`.
3. Add your **public** wallet addresses at the top of the script:

   ```js
   const WALLETS = {
     BTC: ["bc1q..."],
     ETH: ["0x..."],
     SOL: ["7xKX...", "9aBc..."],
   };
   ```

   If you hold coins elsewhere, such as on an exchange, add them in `EXTRA`:

   ```js
   const EXTRA = { BTC: 0, ETH: 0.5, SOL: 0 };
   ```

   > ⚠️ Use only **public addresses**. Never put a private key or seed phrase
   > in this script.

4. On your home screen, long-press, tap **+**, add a **Scriptable** widget and
   pick a size.
5. Long-press the widget → **Edit Widget** → set **Script** to `Crypto`.

## Setting extra amounts from the widget

Instead of editing `EXTRA` in the code, you can put the amounts in the widget's
**Parameter** field (long-press → Edit Widget):

```
btc=0.25;eth=2;sol=15
```

Values from the parameter replace those in `EXTRA` and are added to the wallet
balances. Separate entries with `;`. Decimals can use `.` or `,`.

## Supported balances and limits

| Coin | What is read | Not included |
|------|--------------|--------------|
| BTC  | Confirmed and unconfirmed balance of each address (`bc1…`, `1…`, `3…`) | xpub/ypub/zpub (enter each address separately) |
| ETH  | Native ETH balance on Ethereum mainnet | ERC-20 tokens and L2s (Arbitrum, Base, …) |
| SOL  | Native SOL balance | SPL tokens and staked SOL |

Balances are read from public endpoints that need no API key. Each list is
tried in order, moving to the next if one fails:

- BTC: `mempool.space`, then `blockstream.info`
- ETH: `ethereum-rpc.publicnode.com`, then `eth.llamarpc.com`, then `rpc.ankr.com/eth`
- SOL: `api.mainnet-beta.solana.com`, then `solana-rpc.publicnode.com`

These endpoints can see which addresses you query. If that is a concern,
change `BTC_APIS`, `ETH_RPCS` and `SOL_RPCS` to point at your own node or
provider.

## Preview

Run the script inside the Scriptable app to preview the large widget.

## Customization

- **Colors:** change the `BG_TOP`, `BG_BOTTOM`, `GREEN` and `RED` constants.
- **Assets:** edit the `ASSETS` array. Each entry needs a Binance `USDT` pair
  symbol (`sym`) and a CoinGecko id (`gecko`). To read wallet balances for a new
  coin, also add a balance function to `BALANCE_FN`.
- **Refresh interval:** change `w.refreshAfterDate` in `buildWidget`.

## Price sources

- Binance: `https://data-api.binance.vision/api/v3/ticker/24hr`
- CoinGecko: `https://api.coingecko.com/api/v3/simple/price`

Prices are for information only. They may be delayed and are not financial
advice.
