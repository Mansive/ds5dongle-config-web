import { describe, expect, test } from "bun:test";
import {
  BUTTON_DISABLE_ID,
  MOUSE_TARGET_IDS,
  REMAP_TARGET_COUNT,
  SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE,
  SHORTCUT_FLAG_HOLD,
  SHORTCUT_TRIGGER_TAP,
  createDefaultButtonLayers,
  decodeButtonLayers,
  decodeButtonRemap,
  decodeShortcutSlots,
  DEFAULT_BUTTON_REMAP,
  encodeButtonLayers,
  encodeButtonRemap,
  encodeShortcutSlots,
  createDefaultShortcutSlots,
  isMouseTarget,
  isShortcutSlotValid,
  remapsUseMouse,
  type ShortcutSlot,
} from "../src/protocol/buttons";
import {
  DEFAULT_CONFIG,
  configsEqual,
  decodeConfigBody,
  encodeConfigBody,
  normalizeConfig,
  validateConfig,
  type ConfigBody,
} from "../src/protocol/config";

const supported: ConfigBody = { ...DEFAULT_CONFIG, touchpadMouse: 2, touchpadSensitivity: 12, sleepOnDock: true };

describe("touchpad mouse config fields", () => {
  test("encodes sleep_on_dock, mode and sensitivity at bytes 24-26 and round-trips them", () => {
    const bytes = encodeConfigBody(supported);
    expect(Array.from(bytes.slice(24, 27))).toEqual([1, 2, 12]);
    expect(decodeConfigBody(bytes)).toEqual(supported);

    // A padded 63-byte report with the report id in front decodes the same way.
    const padded = new Uint8Array(64);
    padded[0] = 0xf7;
    padded.set(bytes, 1);
    expect(decodeConfigBody(padded)).toEqual(supported);
  });

  test("out-of-range bytes from the device fail the config", () => {
    const bytes = encodeConfigBody(supported);
    bytes[25] = 7;
    expect(() => decodeConfigBody(bytes)).toThrow();
    bytes[25] = 1;
    bytes[26] = 0;
    expect(() => decodeConfigBody(bytes)).toThrow();
  });

  test("validates and normalizes the ranges", () => {
    expect(validateConfig(supported)).toEqual([]);
    expect(validateConfig({ ...supported, touchpadSensitivity: 21 }).map((issue) => issue.field)).toEqual([
      "touchpadSensitivity",
    ]);
    expect(
      validateConfig({ ...supported, touchpadMouse: 3 as ConfigBody["touchpadMouse"] }).map((issue) => issue.field),
    ).toEqual(["touchpadMouse"]);
    const normalized = normalizeConfig({ ...supported, touchpadSensitivity: 40 });
    expect(normalized.touchpadSensitivity).toBe(20);
    expect(normalizeConfig({ ...supported, touchpadSensitivity: 0 }).touchpadSensitivity).toBe(1);
    expect(validateConfig({ ...supported, touchpadSensitivity: 0 }).map((issue) => issue.field)).toEqual([
      "touchpadSensitivity",
    ]);
  });

  test("detects edits to the new fields", () => {
    expect(configsEqual(supported, { ...supported })).toBe(true);
    expect(configsEqual(supported, { ...supported, touchpadMouse: 1 })).toBe(false);
    expect(configsEqual(supported, { ...supported, touchpadSensitivity: 5 })).toBe(false);
    expect(configsEqual(supported, { ...supported, sleepOnDock: false })).toBe(false);
  });
});

describe("mouse remap targets", () => {
  test("ids follow Disable and match the firmware enum", () => {
    expect(BUTTON_DISABLE_ID).toBe(27);
    expect([...MOUSE_TARGET_IDS]).toEqual([28, 29, 30, 31, 32]);
    expect(REMAP_TARGET_COUNT).toBe(33);
    expect(isMouseTarget(27)).toBe(false);
    expect(isMouseTarget(28)).toBe(true);
    expect(isMouseTarget(33)).toBe(false);
  });

  test("remapsUseMouse looks at the base table and every layer", () => {
    const layers = createDefaultButtonLayers();
    expect(remapsUseMouse(DEFAULT_BUTTON_REMAP, layers)).toBe(false);
    const remap = [...DEFAULT_BUTTON_REMAP];
    remap[9] = 28;
    expect(remapsUseMouse(remap, layers)).toBe(true);
    layers[2].remap[11] = 30;
    expect(remapsUseMouse(DEFAULT_BUTTON_REMAP, layers)).toBe(true);
  });

  test("base and layer tables accept mouse targets and reject anything past them", () => {
    const remap = [...DEFAULT_BUTTON_REMAP];
    remap[9] = 28; // Cross -> left click
    remap[11] = 32; // Triangle -> forward
    expect(decodeButtonRemap(encodeButtonRemap(remap))).toEqual(remap);
    remap[9] = REMAP_TARGET_COUNT;
    expect(() => encodeButtonRemap(remap)).toThrow();

    const layers = createDefaultButtonLayers();
    layers[0].hold = [25];
    layers[0].remap[13] = 29; // R1 -> right click
    const [first, second] = encodeButtonLayers(layers);
    expect(decodeButtonLayers(first, second)[0].remap[13]).toBe(29);
  });
});

describe("toggle touchpad mouse shortcut", () => {
  const toggle: ShortcutSlot = {
    triggerA: 20,
    triggerB: SHORTCUT_TRIGGER_TAP,
    action: SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE,
    payload: [0, 0, 0],
    flags: 0,
  };

  test("is a valid action that round-trips", () => {
    expect(isShortcutSlotValid(toggle)).toBe(true);
    const slots = createDefaultShortcutSlots();
    slots[0] = toggle;
    expect(decodeShortcutSlots(encodeShortcutSlots(slots))[0]).toEqual(toggle);
  });

  test("cannot be held", () => {
    expect(isShortcutSlotValid({ ...toggle, flags: SHORTCUT_FLAG_HOLD })).toBe(false);
  });
});
