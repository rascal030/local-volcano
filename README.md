# Volcano Hybrid walking skeleton

A dependency-free, static HTML/JavaScript prototype for the first feasibility check. It runs as a local web app and uses Web Bluetooth only for GATT reads and notifications.

## Scope

Implemented:

- Connect to a Volcano Hybrid from a Web Bluetooth browser.
- Read model, serial number, application firmware, and BLE firmware when available.
- Read current and target temperature and subscribe to changes.
- Read PRJSTAT1/PRJSTAT2 status and surface reported heater request, regulation, setpoint, pump request, pump enable, and fault bits.
- Handle deliberate and unexpected disconnection without automatic reconnection.
- Edit one named program and one balloon calibration.
- Store step durations as shares of a full balloon fill and calculate seconds from the calibrated full-fill time.
- Persist the workspace in IndexedDB and import/export a versioned JSON document.

Not implemented:

- Heater, pump, target-temperature, settings, or firmware writes.
- Automatic reconnection or program execution.
- Guided calibration and multiple saved programs/balloon profiles.
- Offline service-worker caching.

The BLE client contains no GATT write calls. PRJSTAT1 is never written.

## Automated checks

Requires Node.js 22 or another current Node.js release with the built-in test runner.

```sh
npm test
npm run check
```

The tests cover the 10/10/15-second example, recalibration to a different full-fill time, cumulative rounding, share and temperature validation, JSON round-trips, little-endian decoding, temperature sentinels, and status bits. Shares are displayed to two decimals and boundaries use cumulative millisecond rounding, so an individual step can differ from its ideal duration by 1 ms while the total remains exact. They do not replace testing with a physical Volcano.

## Serve the app

Web Bluetooth requires a secure context. Desktop Chromium accepts `http://localhost`; Bluefy on iPhone requires an HTTPS page. Opening `index.html` through `file://` is not supported.

For desktop-only development:

```sh
python3 -m http.server 8000
```

Then open `http://localhost:8000` in a Web Bluetooth-capable desktop browser. For the iPhone acceptance test, serve these static files from an HTTPS location you trust and open that URL in Bluefy. No backend or remote control service is used by the app.

## iPhone/Bluefy acceptance test

On iOS, discovery mirrors the official S&B web app: it filters on the short `S&B` name prefix and does not use `acceptAllDevices` or `optionalServices`. Desktop browsers retain the original name/service filters and optional-service declarations.

1. Disconnect the official S&B app and every other Volcano BLE client; the Volcano accepts one central at a time.
2. Open the HTTPS app URL in Bluefy and enable Bluetooth.
3. Tap **Connect** and select the S&B Volcano. This step and all subsequent steps are read-only.
4. Verify that model, serial, firmware, current temperature, and target temperature appear. Change the temperature using the Volcano's physical controls and confirm that notifications update the page.
5. Verify that PRJSTAT1/PRJSTAT2 raw values and indicated states update when using the physical controls.
6. Change **Calibrated full-fill seconds** and confirm that program shares stay unchanged while calculated durations scale.
7. Export the JSON, edit the workspace, import the exported file, and confirm that the original values return.
8. Reload the page and confirm that IndexedDB restores the latest valid workspace.
9. Tap **Disconnect** and confirm that the page reports disconnection and does not reconnect automatically.

The walking skeleton passes only if all applicable steps work on the actual iPhone, Bluefy version, Volcano, and firmware combination.

## Protocol reference and limitations

The UUIDs and encodings come from the unofficial [Volcano Hybrid BLE protocol specification](https://github.com/SavageNL/home-assistant-volcano-hybrid/blob/main/VOLCANO_BLE_SPEC.md), whose live observations identify firmware V01.03. It is reverse-engineered documentation, not a vendor stability guarantee. Confirm behavior on the target firmware before expanding beyond read-only use.

Storz & Bickel's [official Web App guidance](https://support.storz-bickel.com/hc/en-us/articles/35848047118097-S-B-Web-App) identifies Bluefy as the iOS browser for its BLE web app.

This prototype is independent and is not endorsed by Storz & Bickel. Status bits such as heater requested and regulation running must not be interpreted as proof that the heating element is energized.
