# Local Volcano

Local-first tools for a Storz & Bickel Volcano Hybrid.

The initial implementation will be a static HTML/JavaScript walking skeleton for iPhone and Bluefy. It will use Web Bluetooth only for GATT reads and notifications. Heater, pump, settings, and firmware writes are outside the initial prototype's scope.

Program timing will be stored as shares of a calibrated full balloon fill, allowing the same program to be reused with different balloon calibrations. Calibration and program data will remain on the user's device, with versioned JSON import and export.

This is an independent project and is not endorsed by Storz & Bickel.
