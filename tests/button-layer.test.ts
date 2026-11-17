import { describe, expect, test } from "bun:test";
import {
  BUTTON_LAYER_DISABLED,
  BUTTON_LAYER_SIZE,
  BUTTON_LEFT_PADDLE_ID,
  BUTTON_REMAP_COUNT,
  ButtonProtocolError,
  FACE_DPAD_PRESET,
  REPORT_BUTTON_LAYER,
  buttonLayersEqual,
  createDefaultButtonLayer,
  decodeButtonLayer,
  encodeButtonLayer,
  normalizeButtonLayer,
} from "../src/protocol/buttons";
import { Ds5BridgeHidClient } from "../src/protocol/ds5BridgeHid";

function fakeDevice(collections: HIDCollectionInfo[]): HIDDevice {
  return { collections } as unknown as HIDDevice;
}

describe("reboot to bootloader", () => {
  test("sends 0xF6 funcid 0x06 with the magic, padded to 63 bytes", async () => {
    const sent: [number, Uint8Array][] = [];
    const device = {
      opened: true,
      collections: [],
      async open() {},
      async sendFeatureReport(id: number, data: BufferSource) {
        sent.push([id, new Uint8Array(data as ArrayBuffer)]);
      },
    } as unknown as HIDDevice;
    await new Ds5BridgeHidClient(device).rebootToBootloader();
    expect(sent.length).toBe(1);
    const [id, bytes] = sent[0];
    expect(id).toBe(0xf6);
    expect(bytes.length).toBe(63);
    expect(Array.from(bytes.slice(0, 4))).toEqual([0x06, 0xb0, 0x07, 0x00]);
  });
});

describe("button layer support detection", () => {
  test("finds report 0xFC in the gamepad collection or a child", () => {
    const old = [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfa }, { reportId: 0xfb }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(old)).supportsButtonLayer()).toBe(false);
    const top = [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfa }, { reportId: 0xfc }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(top)).supportsButtonLayer()).toBe(true);
    const nested = [{ usagePage: 1, usage: 5, children: [{ usagePage: 1, usage: 0, featureReports: [{ reportId: 0xfc }] }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(nested)).supportsButtonLayer()).toBe(true);
    expect(new Ds5BridgeHidClient(fakeDevice([{ usagePage: 1, usage: 5 }])).supportsButtonLayer()).toBe(false);
  });
});

const SQUARE = 8;
const CROSS = 9;
const CIRCLE = 10;
const TRIANGLE = 11;

function faceDpadLayer() {
  const layer = createDefaultButtonLayer();
  layer.modifier = BUTTON_LEFT_PADDLE_ID;
  FACE_DPAD_PRESET.forEach(([source, target]) => {
    layer.remap[source] = target;
  });
  return layer;
}

describe("button layer protocol", () => {
  test("default layer is off with an identity table", () => {
    const layer = createDefaultButtonLayer();
    expect(layer.modifier).toBe(BUTTON_LAYER_DISABLED);
    expect(layer.remap).toEqual(Array.from({ length: BUTTON_REMAP_COUNT }, (_, index) => index));
  });

  test("face-button preset maps to D-pad directions", () => {
    const layer = faceDpadLayer();
    expect(layer.remap[TRIANGLE]).toBe(0); // North
    expect(layer.remap[CIRCLE]).toBe(2); // East
    expect(layer.remap[CROSS]).toBe(4); // South
    expect(layer.remap[SQUARE]).toBe(6); // West
  });

  test("encode then decode round-trips", () => {
    const layer = faceDpadLayer();
    const bytes = encodeButtonLayer(layer);
    expect(bytes.length).toBe(BUTTON_LAYER_SIZE);
    expect(bytes[0]).toBe(BUTTON_LEFT_PADDLE_ID);
    expect(buttonLayersEqual(decodeButtonLayer(bytes), layer)).toBe(true);
  });

  test("decode accepts a 63-byte report with or without the report id", () => {
    const layer = faceDpadLayer();
    const padded = new Uint8Array(63);
    padded.set(encodeButtonLayer(layer));
    expect(buttonLayersEqual(decodeButtonLayer(padded), layer)).toBe(true);

    const withId = new Uint8Array(64);
    withId[0] = REPORT_BUTTON_LAYER;
    withId.set(encodeButtonLayer(layer), 1);
    expect(buttonLayersEqual(decodeButtonLayer(new DataView(withId.buffer)), layer)).toBe(true);
  });

  test("decode rejects bad modifiers, bad targets and short reports", () => {
    const bytes = encodeButtonLayer(faceDpadLayer());
    const dpadModifier = bytes.slice();
    dpadModifier[0] = 3;
    expect(() => decodeButtonLayer(dpadModifier)).toThrow(ButtonProtocolError);
    const badTarget = bytes.slice();
    badTarget[1 + CROSS] = BUTTON_REMAP_COUNT;
    expect(() => decodeButtonLayer(badTarget)).toThrow(ButtonProtocolError);
    expect(() => decodeButtonLayer(bytes.slice(0, BUTTON_LAYER_SIZE - 1))).toThrow(ButtonProtocolError);
  });

  test("encode rejects invalid layers", () => {
    expect(() => encodeButtonLayer({ modifier: 2, remap: createDefaultButtonLayer().remap })).toThrow(
      ButtonProtocolError,
    );
    expect(() => encodeButtonLayer({ modifier: BUTTON_LAYER_DISABLED, remap: [0, 1] })).toThrow(
      ButtonProtocolError,
    );
  });

  test("normalize mirrors the firmware rules", () => {
    const layer = faceDpadLayer();
    layer.remap[BUTTON_LEFT_PADDLE_ID] = 12; // the modifier cannot be remapped in its own layer
    layer.remap[CROSS] = 99;
    const normalized = normalizeButtonLayer(layer);
    expect(normalized.remap[BUTTON_LEFT_PADDLE_ID]).toBe(BUTTON_LEFT_PADDLE_ID);
    expect(normalized.remap[CROSS]).toBe(CROSS);
    expect(normalizeButtonLayer({ ...layer, modifier: 0 }).modifier).toBe(BUTTON_LAYER_DISABLED);
    expect(normalizeButtonLayer({ ...layer, modifier: 27 }).modifier).toBe(BUTTON_LAYER_DISABLED);
  });
});
