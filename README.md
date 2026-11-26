<div align="center">
  <img src="extension/icons/icon128.png" width="96" alt="TrueDeal logo">

  # TrueDeal

  **See if a deal is really a deal.**

  Compare Amazon prices with recent history, right next to the price.
</div>

TrueDeal is a free browser extension that adds a price comparison to eligible discounted products on Amazon.com. It uses the price-history chart provided by the [Keepa extension](https://chromewebstore.google.com/detail/keepa-amazon-price-tracke/neebplgakaahbhdphmkckjjcegoiijjo), so you can see the comparison without reading a chart.

## Install

1. Install and enable [Keepa](https://chromewebstore.google.com/detail/keepa-amazon-price-tracke/neebplgakaahbhdphmkckjjcegoiijjo).
2. Download or clone this repository.
3. Open `chrome://extensions` in Chrome or `brave://extensions` in Brave and enable **Developer mode**.
4. Select **Load unpacked** and choose the `extension` folder.
5. Open an eligible discounted product on Amazon.com. Hover over the TrueDeal badge for the reference price and details.

> [!NOTE]
> TrueDeal depends on Keepa's embedded chart. If price history is unavailable, check that Keepa is enabled and refresh the page. Some offers are skipped when the price, delivery, or history cannot be compared reliably.

## How it works

TrueDeal compares the displayed price with the median of Keepa's daily lowest Buy Box prices over the previous 90 complete local calendar days. In the toolbar popup, you can switch to 30 days and choose the median, average, or lowest recorded daily price. The current day is excluded; at least seven complete days of usable history are required.

For median and average comparisons, the badge shows the percentage below or above the reference price. For the low, it shows whether today's price is at, above, or below that low. Historical prices include shipping; coupons and tax are excluded. The result is a comparison with historical prices, not a guarantee that an offer is the best available.

TrueDeal currently supports Amazon.com product pages and requires Keepa's price history to be available. Amazon or Keepa can change their page or chart formats, which may affect the extension.

## Privacy

TrueDeal processes the product and price history data in your browser and stores your comparison settings locally. It has no TrueDeal server or analytics. See the [privacy policy](PRIVACY.md) for details.

## Development

The extension is plain JavaScript using Manifest V3. There is no build step. To run the calculation tests with Node.js:

```bash
cd extension
npm test
```

After editing the extension, reload it from the browser's extensions page and refresh the product page.
