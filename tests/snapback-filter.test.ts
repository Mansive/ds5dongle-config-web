import { describe, expect, test } from "bun:test";
import {
  DEFAULT_CONFIG,
  SNAPBACK_HOLD_MAX_MS,
  configsEqual,
  decodeConfigBody,
  encodeConfigBody,
  normalizeConfig,
  validateConfig,
  type ConfigBody,
} from "../src/protocol/config";

const supported: ConfigBody = { ...DEFAULT_CONFIG, snapbackLeft: 19, snapbackRight: 36 };

describe("snapback filter config fields", () => {
  test("matches the firmware limit", () => {
    expect(SNAPBACK_HOLD_MAX_MS).toBe(80);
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

  test("firmware with only the touchpad mouse is refused", () => {
    expect(() => decodeConfigBody(encodeConfigBody(supported).slice(0, 27))).toThrow();
  });

  test("out-of-range bytes from the device fail the config", () => {
    const bytes = encodeConfigBody(supported);
    bytes[27] = 0xff;
    expect(() => decodeConfigBody(bytes)).toThrow();
  });

  test("validates, normalizes and compares the hold", () => {
    expect(validateConfig(supported)).toEqual([]);
    expect(validateConfig({ ...supported, snapbackLeft: 81 })).toEqual([{ field: "snapbackLeft" }]);
    expect(validateConfig({ ...supported, snapbackRight: 1.5 })).toEqual([{ field: "snapbackRight" }]);
    expect(normalizeConfig({ ...supported, snapbackLeft: 99, snapbackRight: -3 })).toMatchObject({
      snapbackLeft: 80,
      snapbackRight: 0,
    });
    expect(configsEqual(supported, { ...supported, snapbackRight: 35 })).toBe(false);
    expect(configsEqual(supported, { ...supported })).toBe(true);
  });
});
