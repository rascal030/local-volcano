import test from "node:test";
import assert from "node:assert/strict";
import {
  VOLCANO_UUIDS,
  createVolcanoDeviceRequestOptions
} from "../volcano-ble.js";

const iosExpected = {
  filters: [{ namePrefix: "S&B" }],
  acceptAllDevices: false
};

test("iPhone uses the official S&B short-prefix discovery options", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)",
    platform: "iPhone",
    maxTouchPoints: 5
  });
  assert.deepEqual(options, iosExpected);
  assert.equal("optionalServices" in options, false);
});

test("iPad and WebBLE use the same iOS discovery options", () => {
  for (const userAgent of ["Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X)", "WebBLE/1"]) {
    assert.deepEqual(createVolcanoDeviceRequestOptions({ userAgent, platform: "", maxTouchPoints: 0 }), iosExpected);
  }
});

test("iPadOS desktop user agent is detected through touch support", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    platform: "MacIntel",
    maxTouchPoints: 5
  });
  assert.deepEqual(options, iosExpected);
});

test("desktop retains name/service filters and optional Volcano services", () => {
  const options = createVolcanoDeviceRequestOptions({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
    platform: "MacIntel",
    maxTouchPoints: 0
  });
  assert.deepEqual(options.filters, [
    { services: [VOLCANO_UUIDS.controlService] },
    { namePrefix: "S&B VOLCANO H" },
    { namePrefix: "VOLCANO H" }
  ]);
  assert.deepEqual(options.optionalServices, [
    VOLCANO_UUIDS.controlService,
    VOLCANO_UUIDS.statusService
  ]);
});

test("each device request receives independent options", () => {
  const browserNavigator = { userAgent: "Desktop", platform: "MacIntel", maxTouchPoints: 0 };
  const first = createVolcanoDeviceRequestOptions(browserNavigator);
  first.optionalServices.length = 0;
  const second = createVolcanoDeviceRequestOptions(browserNavigator);
  assert.equal(second.optionalServices.length, 2);
});
