import { describe, expect, test } from "bun:test";
import {
  DEFAULT_CONFIG,
  SNAPBACK_HOLD_MAX_MS,
  configsEqual,
  decodeConfigBody,
  encodeConfigBody,
  normalizeConfig,
  supportsSnapbackFilter,
  validateConfig,
  type ConfigBody,
} from "../src/protocol/config";

// Firmware with the snapback filter also reports touchpad settings.
const supported: ConfigBody = { ...DEFAULT_CONFIG, touchpadSensitivity: 8, snapbackLeft: 19, snapbackRight: 36 };

describe("snapback filter config fields", () => {
  test("matches the firmware limit", () => {
    expect(SNAPBACK_HOLD_MAX_MS).toBe(60);
  });

  test("encodes left and right hold at bytes 27-28 and round-trips them", () => {
    const bytes = encodeConfigBody(supported);
    expect(Array.from(bytes.slice(27))).toEqual([19, 36]);
    expect(decodeConfigBody(bytes)).toEqual(supported);

    const padded = new Uint8Array(64);
    padded[0] = 0xf7;
    padded.set(bytes, 1);
    expect(decodeConfigBody(padded)).toEqual(supported);
  });

  test("firmware without the touchpad settings reads and writes the hold as 0", () => {
    const old = encodeConfigBody(DEFAULT_CONFIG).slice(0, 25);
    const decoded = decodeConfigBody(old);
    expect(supportsSnapbackFilter(decoded)).toBe(false);
    expect([decoded.snapbackLeft, decoded.snapbackRight]).toEqual([0, 0]);
    expect(supportsSnapbackFilter(null)).toBe(false);

    const bytes = encodeConfigBody({ ...DEFAULT_CONFIG, snapbackLeft: 20, snapbackRight: 30 });
    expect(Array.from(bytes.slice(27))).toEqual([0, 0]);
  });

  test("out-of-range bytes from the device read as off", () => {
    const bytes = encodeConfigBody(supported);
    bytes[27] = 0xff;
    const decoded = decodeConfigBody(bytes);
    expect(decoded.snapbackLeft).toBe(0);
    expect(decoded.snapbackRight).toBe(36);
  });

  test("validates, normalizes and compares the hold", () => {
    expect(validateConfig(supported)).toEqual([]);
    expect(validateConfig({ ...supported, snapbackLeft: 61 })).toEqual([{ field: "snapbackLeft" }]);
    expect(validateConfig({ ...supported, snapbackRight: 1.5 })).toEqual([{ field: "snapbackRight" }]);
    expect(normalizeConfig({ ...supported, snapbackLeft: 99, snapbackRight: -3 })).toMatchObject({
      snapbackLeft: 60,
      snapbackRight: 0,
    });
    expect(configsEqual(supported, { ...supported, snapbackRight: 35 })).toBe(false);
    expect(configsEqual(supported, { ...supported })).toBe(true);
  });
});
