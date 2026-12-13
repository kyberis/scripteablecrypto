# Scriptable Crypto Portfolio Widget

An iOS home-screen widget for [Scriptable](https://scriptable.app) that shows
your **BTC**, **ETH** and **SOL** holdings valued in **USD**: the total
portfolio value plus a line for each asset.

## Features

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
- **Offline cache:** if there is no connection, the widget keeps showing the
  last prices it got, marked "⚠︎ datos en caché".
- **Refresh:** asks iOS to refresh about every 15 minutes. iOS decides when it
  actually does.

## Installation

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)
   from the App Store.
2. Open Scriptable, tap **+**, and paste the contents of
   [`crypto-widget.js`](crypto-widget.js). Name the script, for example
   `Crypto`.
3. Set your addresses at the top of the script. Balances are read on-chain,
   so there are no amounts to type in:

   ```js
   const ADDRESSES = {
     BTC: ["bc1q..."],
     ETH: ["0x..."],
     SOL: ["<wallet>"],
     SOL_STAKE: ["<stake account>"],
   };
   ```

   Tip: keep your real addresses in `crypto-widget.local.js` (a copy of the
   script, ignored by git) and paste that one into Scriptable.

   Each list can hold several addresses; their balances are added up. SOL
   stake accounts count toward the SOL total.

4. On your home screen, long-press, tap **+**, add a **Scriptable** widget and
   pick a size.
5. Long-press the widget → **Edit Widget** → set **Script** to `Crypto`.

## Balances

- **BTC:** confirmed plus unconfirmed balance from mempool.space, with
  blockstream.info as a fallback.
- **ETH:** native ETH only (`eth_getBalance` on public RPCs). ERC-20 tokens
  such as USDC or stETH are not counted.
- **SOL:** wallet balance plus the full balance of each stake account
  (staked SOL, rewards and rent reserve). SPL tokens are not counted.

If a balance can't be read, the widget uses the last one it got and marks the
footer "⚠︎ datos en caché".

## Preview

Run the script inside the Scriptable app to preview the large widget.

## Customization

- **Colors:** change the `BG_TOP`, `BG_BOTTOM`, `GREEN` and `RED` constants.
- **Assets:** edit the `ASSETS` array. Each entry needs a Binance `USDT` pair
  symbol (`sym`) and a CoinGecko id (`gecko`).
- **Refresh interval:** change `w.refreshAfterDate` in `buildWidget`.

## Data sources

- Binance: `https://data-api.binance.vision/api/v3/ticker/24hr`
- BTC balances: `https://mempool.space/api`, `https://blockstream.info/api`
- ETH balances: publicnode, LlamaRPC, Cloudflare public RPCs
- SOL balances: `https://api.mainnet-beta.solana.com`, publicnode
- CoinGecko: `https://api.coingecko.com/api/v3/simple/price`

Prices are for information only. They may be delayed and are not financial
advice.

## Donate

This project is **free**: no paid plans, no subscriptions, no paywalled features. The only way to support it is a voluntary donation. If it's useful to you, you can donate in crypto:

| Network | Address |
|---|---|
| Bitcoin (BTC) | `bc1qxgn962xn2lmpuj7fva3p2xch076xceg3zkeaqg` |
| Ethereum (ETH) | `0xb3992DC41E971311C504800c648b6ECF20C2aD8A` |
| Solana (SOL) | `4xwvG5AGm1EESzfjMLPbgA5cdPrvi6KgWZX7p2Rp65Nu` |

Send each coin only on its own network, and double-check the address before sending. Donations are voluntary and don't unlock anything; they help keep the software going.
