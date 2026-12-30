# Dong to dollars

A small converter for travellers: type a price in Vietnamese dong and see it in Australian dollars and Mexican pesos at once. Swap to type dollars instead, tap note buttons to add up cash, or set your own A$ rate.

It is a web app that installs on a phone and works with no connection. There is no account, no tracking and no build step: the files in this folder are the whole app.

Address: https://thomasfyg.github.io/dong-converter/

## Install it on a phone

- Android (Chrome or Samsung Internet): open the address, then tap the install button in the top bar, or use the browser menu and choose "Install app" or "Add to Home screen".
- iPhone (Safari): open the address, tap Share, then "Add to Home Screen".

## Rates

Rates are mid-market rates, looked up by the app itself about once a day when the phone is online. The last good rates are kept on the phone and their date is always shown.

- First source: [currency-api](https://github.com/fawazahmed0/exchange-api), daily, public domain (CC0), fetched from jsDelivr with a second host as fallback.
- Backup, used only when the first can't be reached or is out of date: [Rates By Exchange Rate API](https://www.exchangerate-api.com).

A figure that moves more than 10% from the last good one is only accepted when both sources agree. The rates built into `app.js` are used the first time the app is opened with no connection.

## Fonts

Barlow Condensed and Be Vietnam Pro, both under the SIL Open Font License 1.1. The font files and their licences are in `fonts/` (from the Fontsource packages).

## Files

- `index.html`, `app.css`, `app.js`: the app. The sums are in the block marked PURE LOGIC in `app.js`.
- `sw.js`: keeps the app's files on the phone for offline use.
- `manifest.webmanifest`, `icons/`: name, colours and icons for installing. `icons/og.png` is the picture shown when the link is shared.
- `.nojekyll`: tells GitHub Pages to serve the files as they are.

## Publishing a change

Change the files, then change `VERSION` at the top of `sw.js` (for example from `v1` to `v2`). Phones pick up the new version in the background and use it the next time the app is opened.

If the app moves to another address, change the two lines marked in the `<head>` of `index.html`, the address above, and `id` in `manifest.webmanifest`.
