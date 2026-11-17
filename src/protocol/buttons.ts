export const REPORT_BUTTON_REMAP = 0xfa;
export const REPORT_BUTTON_SHORTCUT = 0xfb;
export const REPORT_BUTTON_LAYER = 0xfc;
export const REPORT_BUTTON_LAYER2 = 0xfd;

export const BUTTON_NAMES = [
  "DPadNorth",
  "DPadNorthEast",
  "DPadEast",
  "DPadSouthEast",
  "DPadSouth",
  "DPadSouthWest",
  "DPadWest",
  "DPadNorthWest",
  "Square",
  "Cross",
  "Circle",
  "Triangle",
  "L1",
  "R1",
  "L2",
  "R2",
  "Create",
  "Options",
  "L3",
  "R3",
  "Home",
  "Pad",
  "Mute",
  "LeftFunction",
  "RightFunction",
  "LeftPaddle",
  "RightPaddle",
  "Disable",
] as const;

export const BUTTON_TRANSLATION_KEYS = [
  "dPadNorth",
  "dPadNorthEast",
  "dPadEast",
  "dPadSouthEast",
  "dPadSouth",
  "dPadSouthWest",
  "dPadWest",
  "dPadNorthWest",
  "square",
  "cross",
  "circle",
  "triangle",
  "l1",
  "r1",
  "l2",
  "r2",
  "create",
  "options",
  "l3",
  "r3",
  "home",
  "pad",
  "mute",
  "leftFunction",
  "rightFunction",
  "leftPaddle",
  "rightPaddle",
  "disable",
] as const;

export const BUTTON_REMAP_COUNT = BUTTON_NAMES.length;
export const BUTTON_SOURCE_COUNT = BUTTON_REMAP_COUNT - 1;
export const BUTTON_DISABLE_ID = BUTTON_REMAP_COUNT - 1;
export const DUALSENSE_BUTTON_SOURCE_COUNT = 23;
export const DPAD_MAX_ID = 7;

export const SHORTCUT_COUNT = 9;
export const SHORTCUT_SIZE = 7;
export const SHORTCUT_STORAGE_SIZE = SHORTCUT_COUNT * SHORTCUT_SIZE;
export const SHORTCUT_DISABLED = 0xff;
export const SHORTCUT_TRIGGER_TAP = 0xfd;
export const SHORTCUT_TRIGGER_DOUBLE_TAP = 0xfe;
export const SHORTCUT_FLAG_DOUBLE_TAP = 0x01;
export const SHORTCUT_FLAG_HOLD = 0x02;
export const SHORTCUT_FLAG_MODIFIER_HOLD = 0x04;
export const SHORTCUT_FLAG_MASK =
  SHORTCUT_FLAG_DOUBLE_TAP | SHORTCUT_FLAG_HOLD | SHORTCUT_FLAG_MODIFIER_HOLD;
export const SHORTCUT_KEY_USAGE_MAX = 0x73;
export const SHORTCUT_CONSUMER_USAGE_MAX = 0x02ff;

export const SHORTCUT_ACTION_KEYBOARD = 0;
export const SHORTCUT_ACTION_BT_DISCONNECT = 1;
export const SHORTCUT_ACTION_CONSUMER = 2;

export type ShortcutAction =
  | typeof SHORTCUT_ACTION_KEYBOARD
  | typeof SHORTCUT_ACTION_BT_DISCONNECT
  | typeof SHORTCUT_ACTION_CONSUMER;

export interface ShortcutSlot {
  triggerA: number;
  triggerB: number;
  action: ShortcutAction;
  payload: [number, number, number];
  flags: number;
}

export const DEFAULT_BUTTON_REMAP: readonly number[] = Object.freeze(
  Array.from({ length: BUTTON_REMAP_COUNT }, (_, index) => index),
);

// Button layer (DS5Dongle src/button_remap.h ButtonLayer): while `modifier` is
// physically held, newly pressed buttons use `remap` instead of the base table.
// A layer entry left at identity inherits the base mapping.
export const BUTTON_LAYER_DISABLED = 0xff;
export const BUTTON_LAYER_SIZE = 1 + BUTTON_REMAP_COUNT;
export const BUTTON_LAYER_MODIFIER_MIN = 8; // Square; D-pad directions cannot be the modifier
export const BUTTON_LEFT_FUNCTION_ID = 23;
export const BUTTON_RIGHT_FUNCTION_ID = 24;
export const BUTTON_LEFT_PADDLE_ID = 25;
export const BUTTON_RIGHT_PADDLE_ID = 26;
export const BUTTON_L2_ID = 14;
export const BUTTON_R2_ID = 15;

export interface ButtonLayer {
  modifier: number;
  remap: number[];
}

/** Triangle/Cross/Square/Circle -> D-pad Up/Down/Left/Right. */
export const FACE_DPAD_PRESET: readonly (readonly [number, number])[] = [
  [11, 0],
  [9, 4],
  [8, 6],
  [10, 2],
];

export function createDefaultButtonLayer(): ButtonLayer {
  return { modifier: BUTTON_LAYER_DISABLED, remap: [...DEFAULT_BUTTON_REMAP] };
}

export function isLayerModifier(button: number): boolean {
  return Number.isInteger(button) && button >= BUTTON_LAYER_MODIFIER_MIN && button < BUTTON_DISABLE_ID;
}

/** Applies the firmware's button_layer_valid() rules. */
export function normalizeButtonLayer(layer: ButtonLayer): ButtonLayer {
  const modifier = isLayerModifier(layer.modifier) ? layer.modifier : BUTTON_LAYER_DISABLED;
  const remap = Array.from({ length: BUTTON_REMAP_COUNT }, (_, source) => {
    const target = layer.remap[source];
    return Number.isInteger(target) && target >= 0 && target < BUTTON_REMAP_COUNT ? target : source;
  });
  if (modifier !== BUTTON_LAYER_DISABLED) {
    remap[modifier] = modifier;
  }
  return { modifier, remap };
}

export function decodeButtonLayer(source: ArrayBuffer | DataView | Uint8Array): ButtonLayer {
  const bytes = reportPayload(source, REPORT_BUTTON_LAYER, BUTTON_LAYER_SIZE);
  const modifier = bytes[0];
  if (modifier !== BUTTON_LAYER_DISABLED && !isLayerModifier(modifier)) {
    throw new ButtonProtocolError("invalidLayer", { index: "modifier", value: modifier });
  }
  const remap = Array.from(bytes.slice(1, BUTTON_LAYER_SIZE));
  const invalidIndex = remap.findIndex((button) => button >= BUTTON_REMAP_COUNT);
  if (invalidIndex >= 0) {
    throw new ButtonProtocolError("invalidLayer", { index: invalidIndex, value: remap[invalidIndex] });
  }
  return { modifier, remap };
}

export function encodeButtonLayer(layer: ButtonLayer): Uint8Array<ArrayBuffer> {
  if (layer.remap.length !== BUTTON_REMAP_COUNT) {
    throw new ButtonProtocolError("invalidRemapLength", {
      count: layer.remap.length,
      expected: BUTTON_REMAP_COUNT,
    });
  }
  if (layer.modifier !== BUTTON_LAYER_DISABLED && !isLayerModifier(layer.modifier)) {
    throw new ButtonProtocolError("invalidLayer", { index: "modifier", value: layer.modifier });
  }
  const bytes = new Uint8Array(new ArrayBuffer(BUTTON_LAYER_SIZE));
  bytes[0] = layer.modifier;
  layer.remap.forEach((button, index) => {
    if (!Number.isInteger(button) || button < 0 || button >= BUTTON_REMAP_COUNT) {
      throw new ButtonProtocolError("invalidLayer", { index, value: button });
    }
    bytes[1 + index] = button;
  });
  return bytes;
}

export function buttonLayersEqual(left: ButtonLayer, right: ButtonLayer): boolean {
  return left.modifier === right.modifier && buttonRemapsEqual(left.remap, right.remap);
}

// Two layer buttons, like keyboard modifiers (DS5Dongle src/button_remap.h):
// holding A uses table `a`, holding B uses `b`, holding both uses `ab` (its own
// table, not a mix of a and b). Report 0xFC carries A + table a; report 0xFD
// carries B + table b + table ab.
export const BUTTON_LAYER2_SIZE = 1 + 2 * BUTTON_REMAP_COUNT;
export const LAYER_KEYS = ["a", "b", "ab"] as const;
export type LayerKey = (typeof LAYER_KEYS)[number];

export interface ButtonLayers {
  modifierA: number;
  modifierB: number;
  a: number[];
  b: number[];
  ab: number[];
}

export function createDefaultButtonLayers(): ButtonLayers {
  return {
    modifierA: BUTTON_LAYER_DISABLED,
    modifierB: BUTTON_LAYER_DISABLED,
    a: [...DEFAULT_BUTTON_REMAP],
    b: [...DEFAULT_BUTTON_REMAP],
    ab: [...DEFAULT_BUTTON_REMAP],
  };
}

export function cloneButtonLayers(layers: ButtonLayers): ButtonLayers {
  return { ...layers, a: [...layers.a], b: [...layers.b], ab: [...layers.ab] };
}

/** Applies the firmware's button_layer_valid() rules to both layer buttons and all three tables. */
export function normalizeButtonLayers(layers: ButtonLayers): ButtonLayers {
  const modifierA = isLayerModifier(layers.modifierA) ? layers.modifierA : BUTTON_LAYER_DISABLED;
  let modifierB = isLayerModifier(layers.modifierB) ? layers.modifierB : BUTTON_LAYER_DISABLED;
  if (modifierB === modifierA) {
    modifierB = BUTTON_LAYER_DISABLED;
  }
  const table = (remap: readonly number[]) => {
    const normalized = Array.from({ length: BUTTON_REMAP_COUNT }, (_, source) => {
      const target = remap[source];
      return Number.isInteger(target) && target >= 0 && target < BUTTON_REMAP_COUNT ? target : source;
    });
    for (const modifier of [modifierA, modifierB]) {
      if (modifier !== BUTTON_LAYER_DISABLED) {
        normalized[modifier] = modifier;
      }
    }
    return normalized;
  };
  return { modifierA, modifierB, a: table(layers.a), b: table(layers.b), ab: table(layers.ab) };
}

export function buttonLayerSetsEqual(left: ButtonLayers, right: ButtonLayers): boolean {
  return (
    left.modifierA === right.modifierA &&
    left.modifierB === right.modifierB &&
    LAYER_KEYS.every((key) => buttonRemapsEqual(left[key], right[key]))
  );
}

/** The layer buttons that must be held for a table. */
export function layerModifiers(layers: ButtonLayers, key: LayerKey): number[] {
  if (key === "a") return [layers.modifierA];
  if (key === "b") return [layers.modifierB];
  return [layers.modifierA, layers.modifierB];
}

export function decodeButtonLayer2(
  source: ArrayBuffer | DataView | Uint8Array,
): Pick<ButtonLayers, "modifierB" | "b" | "ab"> {
  const bytes = reportPayload(source, REPORT_BUTTON_LAYER2, BUTTON_LAYER2_SIZE);
  const modifierB = bytes[0];
  if (modifierB !== BUTTON_LAYER_DISABLED && !isLayerModifier(modifierB)) {
    throw new ButtonProtocolError("invalidLayer", { index: "modifierB", value: modifierB });
  }
  const tables = Array.from(bytes.slice(1, BUTTON_LAYER2_SIZE));
  const invalidIndex = tables.findIndex((button) => button >= BUTTON_REMAP_COUNT);
  if (invalidIndex >= 0) {
    throw new ButtonProtocolError("invalidLayer", { index: invalidIndex, value: tables[invalidIndex] });
  }
  return {
    modifierB,
    b: tables.slice(0, BUTTON_REMAP_COUNT),
    ab: tables.slice(BUTTON_REMAP_COUNT),
  };
}

export function encodeButtonLayer2(layers: ButtonLayers): Uint8Array<ArrayBuffer> {
  const first = encodeButtonLayer({ modifier: layers.modifierB, remap: layers.b });
  const combo = encodeButtonLayer({ modifier: BUTTON_LAYER_DISABLED, remap: layers.ab });
  const bytes = new Uint8Array(new ArrayBuffer(BUTTON_LAYER2_SIZE));
  bytes.set(first);
  bytes.set(combo.subarray(1), 1 + BUTTON_REMAP_COUNT);
  return bytes;
}

/** The 0xFC part of a layer set. */
export function layerA(layers: ButtonLayers): ButtonLayer {
  return { modifier: layers.modifierA, remap: layers.a };
}

export function createDisabledShortcut(): ShortcutSlot {
  return {
    triggerA: SHORTCUT_DISABLED,
    triggerB: SHORTCUT_DISABLED,
    action: SHORTCUT_ACTION_KEYBOARD,
    payload: [0, 0, 0],
    flags: 0,
  };
}

export function createDefaultShortcutSlots(): ShortcutSlot[] {
  return Array.from({ length: SHORTCUT_COUNT }, createDisabledShortcut);
}

export function decodeButtonRemap(source: ArrayBuffer | DataView | Uint8Array): number[] {
  const bytes = reportPayload(source, REPORT_BUTTON_REMAP, BUTTON_REMAP_COUNT);
  const remap = Array.from(bytes.slice(0, BUTTON_REMAP_COUNT));
  const invalidIndex = remap.findIndex((button) => button < 0 || button >= BUTTON_REMAP_COUNT);

  if (invalidIndex >= 0) {
    throw new ButtonProtocolError("invalidRemap", {
      index: invalidIndex,
      value: remap[invalidIndex],
    });
  }

  return remap;
}

export function encodeButtonRemap(remap: readonly number[]): Uint8Array<ArrayBuffer> {
  if (remap.length !== BUTTON_REMAP_COUNT) {
    throw new ButtonProtocolError("invalidRemapLength", {
      count: remap.length,
      expected: BUTTON_REMAP_COUNT,
    });
  }

  const bytes = new Uint8Array(new ArrayBuffer(BUTTON_REMAP_COUNT));
  remap.forEach((button, index) => {
    if (!Number.isInteger(button) || button < 0 || button >= BUTTON_REMAP_COUNT) {
      throw new ButtonProtocolError("invalidRemap", { index, value: button });
    }
    bytes[index] = button;
  });
  return bytes;
}

export function decodeShortcutSlots(source: ArrayBuffer | DataView | Uint8Array): ShortcutSlot[] {
  const bytes = reportPayload(source, REPORT_BUTTON_SHORTCUT, SHORTCUT_STORAGE_SIZE);
  const slots = Array.from({ length: SHORTCUT_COUNT }, (_, index) => {
    const offset = index * SHORTCUT_SIZE;
    return {
      triggerA: bytes[offset],
      triggerB: bytes[offset + 1],
      action: bytes[offset + 2] as ShortcutAction,
      payload: [bytes[offset + 3], bytes[offset + 4], bytes[offset + 5]] as [number, number, number],
      flags: bytes[offset + 6],
    };
  });

  const invalidIndex = slots.findIndex((slot) => !isShortcutSlotValid(slot) && !isShortcutDisabled(slot));
  if (invalidIndex >= 0) {
    throw new ButtonProtocolError("invalidShortcut", { slot: invalidIndex + 1 });
  }

  return slots.map((slot) => (isShortcutDisabled(slot) ? createDisabledShortcut() : slot));
}

export function encodeShortcutSlots(slots: readonly ShortcutSlot[]): Uint8Array<ArrayBuffer> {
  if (slots.length !== SHORTCUT_COUNT) {
    throw new ButtonProtocolError("invalidShortcutLength", {
      count: slots.length,
      expected: SHORTCUT_COUNT,
    });
  }

  const bytes = new Uint8Array(new ArrayBuffer(SHORTCUT_STORAGE_SIZE));
  slots.forEach((slot, index) => {
    const normalized = isShortcutDisabled(slot) ? createDisabledShortcut() : slot;
    if (!isShortcutDisabled(normalized) && !isShortcutSlotValid(normalized)) {
      throw new ButtonProtocolError("invalidShortcut", { slot: index + 1 });
    }

    const offset = index * SHORTCUT_SIZE;
    bytes.set(
      [
        normalized.triggerA,
        normalized.triggerB,
        normalized.action,
        normalized.payload[0],
        normalized.payload[1],
        normalized.payload[2],
        normalized.flags,
      ],
      offset,
    );
  });
  return bytes;
}

export function isShortcutDisabled(slot: ShortcutSlot): boolean {
  return slot.triggerA === SHORTCUT_DISABLED;
}

export function isShortcutSlotValid(slot: ShortcutSlot): boolean {
  if (!Number.isInteger(slot.triggerA) || slot.triggerA < 0 || slot.triggerA >= BUTTON_SOURCE_COUNT) {
    return false;
  }
  if (!Number.isInteger(slot.flags) || (slot.flags & ~SHORTCUT_FLAG_MASK) !== 0) {
    return false;
  }

  if ((slot.flags & SHORTCUT_FLAG_MODIFIER_HOLD) !== 0 && (
    slot.flags !== SHORTCUT_FLAG_MODIFIER_HOLD ||
    slot.action !== SHORTCUT_ACTION_KEYBOARD ||
    slot.triggerB >= BUTTON_SOURCE_COUNT ||
    slot.payload[0] === 0 || slot.payload[1] < 0x04
  )) {
    return false;
  }

  if ((slot.flags & SHORTCUT_FLAG_HOLD) !== 0 && (
    slot.action !== SHORTCUT_ACTION_KEYBOARD ||
    (slot.flags & SHORTCUT_FLAG_DOUBLE_TAP) !== 0 ||
    slot.triggerB === SHORTCUT_TRIGGER_DOUBLE_TAP
  )) {
    return false;
  }

  if (slot.triggerB === SHORTCUT_TRIGGER_TAP || slot.triggerB === SHORTCUT_TRIGGER_DOUBLE_TAP) {
    if ((slot.flags & SHORTCUT_FLAG_DOUBLE_TAP) !== 0) {
      return false;
    }
  } else if (
    !Number.isInteger(slot.triggerB) ||
    slot.triggerB < 0 ||
    slot.triggerB >= BUTTON_SOURCE_COUNT ||
    slot.triggerA === slot.triggerB ||
    (slot.triggerA <= DPAD_MAX_ID && slot.triggerB <= DPAD_MAX_ID)
  ) {
    return false;
  }

  if (slot.action === SHORTCUT_ACTION_KEYBOARD) {
    return (
      slot.payload[1] <= SHORTCUT_KEY_USAGE_MAX &&
      (slot.payload[0] !== 0 || slot.payload[1] !== 0)
    );
  }
  if (slot.action === SHORTCUT_ACTION_CONSUMER) {
    const usage = slot.payload[0] | (slot.payload[1] << 8);
    return usage > 0 && usage <= SHORTCUT_CONSUMER_USAGE_MAX;
  }
  return slot.action === SHORTCUT_ACTION_BT_DISCONNECT;
}

export function buttonRemapsEqual(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

export function shortcutSlotsEqual(left: readonly ShortcutSlot[], right: readonly ShortcutSlot[]): boolean {
  return (
    left.length === right.length &&
    left.every((slot, index) => {
      const other = right[index];
      return (
        slot.triggerA === other.triggerA &&
        slot.triggerB === other.triggerB &&
        slot.action === other.action &&
        slot.flags === other.flags &&
        slot.payload.every((value, payloadIndex) => value === other.payload[payloadIndex])
      );
    })
  );
}

export class ButtonProtocolError extends Error {
  constructor(
    public readonly code:
      | "invalidBytes"
      | "invalidRemap"
      | "invalidRemapLength"
      | "invalidShortcut"
      | "invalidShortcutLength"
      | "invalidLayer"
      | "layerVerificationFailed"
      | "remapVerificationFailed"
      | "shortcutVerificationFailed"
      | "modifierHoldVerificationFailed",
    public readonly values: Record<string, unknown>,
  ) {
    super(code);
    this.name = "ButtonProtocolError";
  }
}

function reportPayload(
  source: ArrayBuffer | DataView | Uint8Array,
  reportId: number,
  expectedSize: number,
): Uint8Array {
  const bytes = toUint8Array(source);
  const offset = bytes.length >= expectedSize + 1 && bytes[0] === reportId ? 1 : 0;

  if (bytes.length - offset < expectedSize) {
    throw new ButtonProtocolError("invalidBytes", {
      count: bytes.length - offset,
      expected: expectedSize,
      report: `0x${reportId.toString(16).toUpperCase()}`,
    });
  }

  return bytes.slice(offset, offset + expectedSize);
}

function toUint8Array(source: ArrayBuffer | DataView | Uint8Array): Uint8Array {
  if (source instanceof Uint8Array) {
    return source;
  }
  if (source instanceof DataView) {
    return new Uint8Array(source.buffer, source.byteOffset, source.byteLength);
  }
  return new Uint8Array(source);
}
