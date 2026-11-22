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
  "mouseLeft",
  "mouseRight",
  "mouseMiddle",
  "mouseBack",
  "mouseForward",
] as const;

export const BUTTON_REMAP_COUNT = BUTTON_NAMES.length;
export const BUTTON_SOURCE_COUNT = BUTTON_REMAP_COUNT - 1;
export const BUTTON_DISABLE_ID = BUTTON_REMAP_COUNT - 1;
// Remap targets only (never sources): mouse buttons the firmware sends as a
// USB mouse report (left, right, middle, back, forward).
export const MOUSE_TARGET_FIRST_ID = BUTTON_REMAP_COUNT;
export const MOUSE_TARGET_IDS: readonly number[] = Array.from({ length: 5 }, (_, index) => MOUSE_TARGET_FIRST_ID + index);
export const REMAP_TARGET_COUNT = MOUSE_TARGET_FIRST_ID + MOUSE_TARGET_IDS.length;

export function isMouseTarget(target: number): boolean {
  return target >= MOUSE_TARGET_FIRST_ID && target < REMAP_TARGET_COUNT;
}

/** Whether the base table or any layer maps a button to a mouse button. */
export function remapsUseMouse(remap: readonly number[], layers: ButtonLayers): boolean {
  return remap.some(isMouseTarget) || layers.some((layer) => layer.remap.some(isMouseTarget));
}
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
export const SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE = 3;

export type ShortcutAction =
  | typeof SHORTCUT_ACTION_KEYBOARD
  | typeof SHORTCUT_ACTION_BT_DISCONNECT
  | typeof SHORTCUT_ACTION_CONSUMER
  | typeof SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE;

/** Actions that carry no payload. */
export function isPayloadlessShortcutAction(
  action: number,
): action is typeof SHORTCUT_ACTION_BT_DISCONNECT | typeof SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE {
  return action === SHORTCUT_ACTION_BT_DISCONNECT || action === SHORTCUT_ACTION_TOGGLE_TOUCHPAD_MOUSE;
}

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

// Button layers (DS5Dongle src/button_remap.h). Layers work like keyboard
// modifiers: each has a set of hold buttons, and a button pressed while the
// physically held layer buttons are exactly that set uses the layer's table.
// Every button in any hold set is a layer button and is hidden from the game.
// A layer entry left at identity inherits the base mapping.
// Report 0xFC carries layers 1 and 2, report 0xFD carries layer 3. Each layer
// is a 3-byte little-endian hold bitmask (bit n = ButtonId Square + n) and
// its 28-entry table.
export const BUTTON_LAYER_COUNT = 3;
export const BUTTON_LAYER_HOLD_BYTES = 3;
export const BUTTON_LAYER_ENTRY_SIZE = BUTTON_LAYER_HOLD_BYTES + BUTTON_REMAP_COUNT;
export const BUTTON_LAYER_REPORT1_SIZE = 2 * BUTTON_LAYER_ENTRY_SIZE;
export const BUTTON_LAYER_REPORT2_SIZE = BUTTON_LAYER_ENTRY_SIZE;
export const BUTTON_LAYER_HOLD_MIN = 8; // Square; D-pad directions cannot be hold buttons
export const BUTTON_LEFT_FUNCTION_ID = 23;
export const BUTTON_RIGHT_FUNCTION_ID = 24;
export const BUTTON_LEFT_PADDLE_ID = 25;
export const BUTTON_RIGHT_PADDLE_ID = 26;
export const BUTTON_L2_ID = 14;
export const BUTTON_R2_ID = 15;

export interface ButtonLayer {
  /** Hold buttons, sorted ButtonIds; empty = layer off. */
  hold: number[];
  remap: number[];
}

/** Always BUTTON_LAYER_COUNT layers; index 0 is layer 1. */
export type ButtonLayers = ButtonLayer[];

/** Triangle/Cross/Square/Circle -> D-pad Up/Down/Left/Right. */
export const FACE_DPAD_PRESET: readonly (readonly [number, number])[] = [
  [11, 0],
  [9, 4],
  [8, 6],
  [10, 2],
];

export function createDefaultButtonLayers(): ButtonLayers {
  return Array.from({ length: BUTTON_LAYER_COUNT }, () => ({ hold: [], remap: [...DEFAULT_BUTTON_REMAP] }));
}

export function cloneButtonLayers(layers: ButtonLayers): ButtonLayers {
  return layers.map((layer) => ({ hold: [...layer.hold], remap: [...layer.remap] }));
}

export function isLayerHoldButton(button: number): boolean {
  return Number.isInteger(button) && button >= BUTTON_LAYER_HOLD_MIN && button < BUTTON_DISABLE_ID;
}

export function holdSetsEqual(left: readonly number[], right: readonly number[]): boolean {
  return left.length === right.length && left.every((button, index) => button === right[index]);
}

/** Every button that is in some layer's hold set. */
export function layerHoldButtons(layers: ButtonLayers): number[] {
  return [...new Set(layers.flatMap((layer) => layer.hold))].sort((a, b) => a - b);
}

function sanitizeHold(hold: readonly number[]): number[] {
  return [...new Set(hold.filter(isLayerHoldButton))].sort((a, b) => a - b);
}

/**
 * The tables as the firmware applies them. Every layer button reads as identity
 * in every table and invalid targets as identity. Duplicate hold sets are kept,
 * so this is safe on a draft being edited.
 */
export function maskLayerButtons(layers: ButtonLayers): ButtonLayers {
  const holds = Array.from({ length: BUTTON_LAYER_COUNT }, (_, index) => sanitizeHold(layers[index]?.hold ?? []));
  const held = new Set(holds.flat());
  return holds.map((hold, index) => ({
    hold,
    remap: Array.from({ length: BUTTON_REMAP_COUNT }, (_, source) => {
      const target = layers[index]?.remap[source];
      const valid = Number.isInteger(target) && target >= 0 && target < REMAP_TARGET_COUNT;
      return valid && !held.has(source) ? target : source;
    }),
  }));
}

/** Applies the firmware's button_layer_valid() rules. */
export function normalizeButtonLayers(layers: ButtonLayers): ButtonLayers {
  const holds: number[][] = [];
  for (let index = 0; index < BUTTON_LAYER_COUNT; index++) {
    let hold = sanitizeHold(layers[index]?.hold ?? []);
    if (hold.length > 0 && holds.some((earlier) => holdSetsEqual(earlier, hold))) {
      hold = []; // The earlier layer keeps a duplicated hold set.
    }
    holds.push(hold);
  }
  return maskLayerButtons(holds.map((hold, index) => ({ hold, remap: layers[index]?.remap ?? [] })));
}

/**
 * The first two layers (0-based) that share a non-empty hold set, or null.
 * The firmware would turn the later one off, so such a draft cannot be saved.
 */
export function duplicateHoldLayers(layers: ButtonLayers): [number, number] | null {
  const holds = layers.map((layer) => sanitizeHold(layer.hold));
  for (let later = 1; later < holds.length; later++) {
    const earlier = holds.findIndex(
      (hold, index) => index < later && hold.length > 0 && holdSetsEqual(hold, holds[later]),
    );
    if (earlier >= 0) {
      return [earlier, later];
    }
  }
  return null;
}

/**
 * A draft with one layer's hold set replaced. Other layers and every table are
 * left alone, so a hold set may match another layer's while it is being built.
 */
export function withLayerHold(layers: ButtonLayers, layer: number, hold: readonly number[]): ButtonLayers {
  const next = cloneButtonLayers(layers);
  next[layer].hold = sanitizeHold(hold);
  return next;
}

export function buttonLayerSetsEqual(left: ButtonLayers, right: ButtonLayers): boolean {
  return (
    left.length === right.length &&
    left.every(
      (layer, index) => holdSetsEqual(layer.hold, right[index].hold) && buttonRemapsEqual(layer.remap, right[index].remap),
    )
  );
}

function decodeLayerEntry(bytes: Uint8Array, offset: number, layerIndex: number): ButtonLayer {
  let bits = 0;
  for (let byte = 0; byte < BUTTON_LAYER_HOLD_BYTES; byte++) {
    bits |= bytes[offset + byte] << (8 * byte);
  }
  const hold: number[] = [];
  for (let bit = 0; bit < 8 * BUTTON_LAYER_HOLD_BYTES; bit++) {
    if (bits & (1 << bit)) {
      const button = BUTTON_LAYER_HOLD_MIN + bit;
      if (!isLayerHoldButton(button)) {
        throw new ButtonProtocolError("invalidLayer", { index: `hold ${layerIndex + 1}`, value: bits });
      }
      hold.push(button);
    }
  }
  const remap = Array.from(bytes.slice(offset + BUTTON_LAYER_HOLD_BYTES, offset + BUTTON_LAYER_ENTRY_SIZE));
  const invalidIndex = remap.findIndex((button) => button >= REMAP_TARGET_COUNT);
  if (invalidIndex >= 0) {
    throw new ButtonProtocolError("invalidLayer", { index: invalidIndex, value: remap[invalidIndex] });
  }
  return { hold, remap };
}

/** Decodes report 0xFC (layers 1 and 2) and report 0xFD (layer 3). */
export function decodeButtonLayers(
  first: ArrayBuffer | DataView | Uint8Array,
  second: ArrayBuffer | DataView | Uint8Array,
): ButtonLayers {
  const one = reportPayload(first, REPORT_BUTTON_LAYER, BUTTON_LAYER_REPORT1_SIZE);
  const two = reportPayload(second, REPORT_BUTTON_LAYER2, BUTTON_LAYER_REPORT2_SIZE);
  return [decodeLayerEntry(one, 0, 0), decodeLayerEntry(one, BUTTON_LAYER_ENTRY_SIZE, 1), decodeLayerEntry(two, 0, 2)];
}

function encodeLayerEntry(layer: ButtonLayer, bytes: Uint8Array, offset: number): void {
  if (layer.remap.length !== BUTTON_REMAP_COUNT) {
    throw new ButtonProtocolError("invalidRemapLength", { count: layer.remap.length, expected: BUTTON_REMAP_COUNT });
  }
  let bits = 0;
  for (const button of layer.hold) {
    if (!isLayerHoldButton(button)) {
      throw new ButtonProtocolError("invalidLayer", { index: "hold", value: button });
    }
    bits |= 1 << (button - BUTTON_LAYER_HOLD_MIN);
  }
  for (let byte = 0; byte < BUTTON_LAYER_HOLD_BYTES; byte++) {
    bytes[offset + byte] = (bits >> (8 * byte)) & 0xff;
  }
  layer.remap.forEach((button, index) => {
    if (!Number.isInteger(button) || button < 0 || button >= REMAP_TARGET_COUNT) {
      throw new ButtonProtocolError("invalidLayer", { index, value: button });
    }
    bytes[offset + BUTTON_LAYER_HOLD_BYTES + index] = button;
  });
}

/** Encodes the payloads of report 0xFC (layers 1 and 2) and report 0xFD (layer 3). */
export function encodeButtonLayers(layers: ButtonLayers): [Uint8Array<ArrayBuffer>, Uint8Array<ArrayBuffer>] {
  if (layers.length !== BUTTON_LAYER_COUNT) {
    throw new ButtonProtocolError("invalidLayer", { index: "count", value: layers.length });
  }
  const first = new Uint8Array(new ArrayBuffer(BUTTON_LAYER_REPORT1_SIZE));
  const second = new Uint8Array(new ArrayBuffer(BUTTON_LAYER_REPORT2_SIZE));
  encodeLayerEntry(layers[0], first, 0);
  encodeLayerEntry(layers[1], first, BUTTON_LAYER_ENTRY_SIZE);
  encodeLayerEntry(layers[2], second, 0);
  return [first, second];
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
  const invalidIndex = remap.findIndex((button) => button < 0 || button >= REMAP_TARGET_COUNT);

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
    if (!Number.isInteger(button) || button < 0 || button >= REMAP_TARGET_COUNT) {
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
  return isPayloadlessShortcutAction(slot.action);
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
