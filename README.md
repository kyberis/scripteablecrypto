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
  last prices it got, marked "⚠︎ sin conexión".
- **Refresh:** asks iOS to refresh about every 15 minutes. iOS decides when it
  actually does.

## Installation

1. Install [Scriptable](https://apps.apple.com/app/scriptable/id1405459188)
   from the App Store.
2. Open Scriptable, tap **+**, and paste the contents of
   [`crypto-widget.js`](crypto-widget.js). Name the script, for example
   `Crypto`.
3. Edit your holdings at the top of the script:

   ```js
   const HOLDINGS = {
     BTC: 0.10,
     ETH: 1.50,
     SOL: 20,
   };
   ```

4. On your home screen, long-press, tap **+**, add a **Scriptable** widget and
   pick a size.
5. Long-press the widget → **Edit Widget** → set **Script** to `Crypto`.

## Setting holdings from the widget

Instead of editing the code, you can put your amounts in the widget's
**Parameter** field (long-press → Edit Widget):

```
btc=0.25;eth=2;sol=15
```

Values from the parameter override those in `HOLDINGS`. Both `;` and `,` work
as separators, and decimals can use `.` or `,`.

## Preview

Run the script inside the Scriptable app to preview the large widget.

## Customization

- **Colors:** change the `BG_TOP`, `BG_BOTTOM`, `GREEN` and `RED` constants.
- **Assets:** edit the `ASSETS` array. Each entry needs a Binance `USDT` pair
  symbol (`sym`) and a CoinGecko id (`gecko`).
- **Refresh interval:** change `w.refreshAfterDate` in `buildWidget`.

## Data sources

- Binance: `https://data-api.binance.vision/api/v3/ticker/24hr`
- CoinGecko: `https://api.coingecko.com/api/v3/simple/price`

Prices are for information only. They may be delayed and are not financial
advice.
