function asDataView(value) {
  if (value instanceof DataView) {
    return value;
  }
  if (value instanceof ArrayBuffer) {
    return new DataView(value);
  }
  if (ArrayBuffer.isView(value)) {
    return new DataView(value.buffer, value.byteOffset, value.byteLength);
  }
  throw new TypeError("Expected a DataView, ArrayBuffer, or typed array.");
}

export function decodeUint16(value) {
  const view = asDataView(value);
  if (view.byteLength < 2) {
    throw new Error("Expected at least two bytes.");
  }
  return view.getUint16(0, true);
}

export function decodeTemperature(value) {
  const raw = decodeUint16(value);
  if (raw === 0xffff || raw > 2300) {
    return null;
  }
  return raw / 10;
}

export function decodeAscii(value) {
  const view = asDataView(value);
  const bytes = new Uint8Array(view.buffer, view.byteOffset, view.byteLength);
  return new TextDecoder().decode(bytes).replaceAll("\0", "").trim();
}

export function decodePrjstat1(value) {
  const raw = decodeUint16(value);
  return {
    raw,
    heaterRequested: Boolean(raw & 0x0001),
    heaterFault: Boolean(raw & 0x0008),
    commonFault: Boolean(raw & 0x0010),
    regulationRunning: Boolean(raw & 0x0020),
    setpointReached: Boolean(raw & 0x0400),
    pumpRequested: Boolean(raw & 0x1000),
    pumpEnabled: Boolean(raw & 0x2000),
    pumpFault: Boolean(raw & 0x4000)
  };
}

export function decodePrjstat2(value) {
  const raw = decodeUint16(value);
  return {
    raw,
    fault: Boolean(raw & 0x003b),
    fahrenheit: Boolean(raw & 0x0200),
    serviceMode: Boolean(raw & 0x0040)
  };
}
