import test from "node:test";
import assert from "node:assert/strict";
import {
  VOLCANO_UUIDS,
  createVolcanoDeviceRequestOptions
} from "../volcano-ble.js";

test("device picker is unfiltered but authorizes only the required Volcano services", () => {
  const options = createVolcanoDeviceRequestOptions();
  assert.equal(options.acceptAllDevices, true);
  assert.equal("filters" in options, false);
  assert.deepEqual(options.optionalServices, [
    VOLCANO_UUIDS.controlService,
    VOLCANO_UUIDS.statusService
  ]);
});

test("each device request receives independent options", () => {
  const first = createVolcanoDeviceRequestOptions();
  first.optionalServices.length = 0;
  const second = createVolcanoDeviceRequestOptions();
  assert.equal(second.optionalServices.length, 2);
});
