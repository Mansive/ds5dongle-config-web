import { describe, expect, test } from "bun:test";
import {
  BUTTON_LAYER_ENTRY_SIZE,
  BUTTON_LAYER_REPORT1_SIZE,
  BUTTON_LAYER_REPORT2_SIZE,
  BUTTON_LEFT_PADDLE_ID,
  BUTTON_REMAP_COUNT,
  BUTTON_RIGHT_PADDLE_ID,
  ButtonProtocolError,
  REMAP_TARGET_COUNT,
  FACE_DPAD_PRESET,
  REPORT_BUTTON_LAYER,
  buttonLayerSetsEqual,
  createDefaultButtonLayers,
  decodeButtonLayers,
  duplicateHoldLayers,
  encodeButtonLayers,
  layerHoldButtons,
  maskLayerButtons,
  normalizeButtonLayers,
  withLayerHold,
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

const SQUARE = 8;
const CROSS = 9;
const CIRCLE = 10;
const TRIANGLE = 11;
const L1 = 12;
const R1 = 13;
const R3 = 19;

/** Layer 1: left paddle, face -> D-pad. Layer 2: right paddle. Layer 3: both paddles. */
function comboLayers() {
  const layers = createDefaultButtonLayers();
  layers[0].hold = [BUTTON_LEFT_PADDLE_ID];
  FACE_DPAD_PRESET.forEach(([source, target]) => {
    layers[0].remap[source] = target;
  });
  layers[1].hold = [BUTTON_RIGHT_PADDLE_ID];
  layers[1].remap[CROSS] = L1;
  layers[2].hold = [BUTTON_LEFT_PADDLE_ID, BUTTON_RIGHT_PADDLE_ID];
  layers[2].remap[CROSS] = R3;
  return layers;
}

describe("button layer protocol", () => {
  test("default layers are off with identity tables", () => {
    const layers = createDefaultButtonLayers();
    expect(layers.length).toBe(3);
    for (const layer of layers) {
      expect(layer.hold).toEqual([]);
      expect(layer.remap).toEqual(Array.from({ length: BUTTON_REMAP_COUNT }, (_, index) => index));
    }
  });

  test("face-button preset maps to D-pad directions", () => {
    const remap = comboLayers()[0].remap;
    expect(remap[TRIANGLE]).toBe(0); // North
    expect(remap[CIRCLE]).toBe(2); // East
    expect(remap[CROSS]).toBe(4); // South
    expect(remap[SQUARE]).toBe(6); // West
  });

  test("0xFC carries layers 1-2 and 0xFD layer 3, each with a hold bitmask", () => {
    const [first, second] = encodeButtonLayers(comboLayers());
    expect(first.length).toBe(BUTTON_LAYER_REPORT1_SIZE);
    expect(second.length).toBe(BUTTON_LAYER_REPORT2_SIZE);
    const bit = (button: number) => 1 << (button - SQUARE);
    const bitsAt = (bytes: Uint8Array, offset: number) => bytes[offset] | (bytes[offset + 1] << 8) | (bytes[offset + 2] << 16);
    expect(bitsAt(first, 0)).toBe(bit(BUTTON_LEFT_PADDLE_ID));
    expect(bitsAt(first, BUTTON_LAYER_ENTRY_SIZE)).toBe(bit(BUTTON_RIGHT_PADDLE_ID));
    expect(bitsAt(second, 0)).toBe(bit(BUTTON_LEFT_PADDLE_ID) | bit(BUTTON_RIGHT_PADDLE_ID));
    expect(first[BUTTON_LAYER_ENTRY_SIZE + 3 + CROSS]).toBe(L1);
    expect(second[3 + CROSS]).toBe(R3);
    expect(buttonLayerSetsEqual(decodeButtonLayers(first, second), comboLayers())).toBe(true);
  });

  test("decode accepts 63-byte reports with or without the report id", () => {
    const [first, second] = encodeButtonLayers(comboLayers());
    const padded = new Uint8Array(63);
    padded.set(second);
    const withId = new Uint8Array(64);
    withId[0] = REPORT_BUTTON_LAYER;
    withId.set(first, 1);
    const decoded = decodeButtonLayers(new DataView(withId.buffer), padded);
    expect(buttonLayerSetsEqual(decoded, comboLayers())).toBe(true);
  });

  test("decode rejects bad hold bits, bad targets and short reports", () => {
    const [first, second] = encodeButtonLayers(comboLayers());
    const badHold = second.slice();
    badHold[2] = 0x80; // past RightPaddle
    expect(() => decodeButtonLayers(first, badHold)).toThrow(ButtonProtocolError);
    const badTarget = first.slice();
    badTarget[3 + CROSS] = REMAP_TARGET_COUNT;
    expect(() => decodeButtonLayers(badTarget, second)).toThrow(ButtonProtocolError);
    expect(() => decodeButtonLayers(first.slice(0, BUTTON_LAYER_REPORT1_SIZE - 1), second)).toThrow(
      ButtonProtocolError,
    );
  });

  test("encode rejects invalid layers", () => {
    const dpadHold = comboLayers();
    dpadHold[0].hold = [2];
    expect(() => encodeButtonLayers(dpadHold)).toThrow(ButtonProtocolError);
    const shortTable = comboLayers();
    shortTable[1].remap = [0, 1];
    expect(() => encodeButtonLayers(shortTable)).toThrow(ButtonProtocolError);
    expect(() => encodeButtonLayers(comboLayers().slice(0, 2))).toThrow(ButtonProtocolError);
  });

  test("normalize mirrors the firmware rules", () => {
    const layers = comboLayers();
    layers[0].hold = [L1, R1];
    layers[2].hold = [R1, L1]; // duplicate of layer 1 -> layer 3 off
    layers[1].remap[L1] = R3; // a layer button in any layer stays identity
    layers[1].remap[CIRCLE] = 99;
    const normalized = normalizeButtonLayers(layers);
    expect(normalized[0].hold).toEqual([L1, R1]);
    expect(normalized[2].hold).toEqual([]);
    expect(normalized[1].remap[L1]).toBe(L1);
    expect(normalized[1].remap[CIRCLE]).toBe(CIRCLE);
    expect(normalized[1].remap[CROSS]).toBe(L1);
    expect(layerHoldButtons(normalized)).toEqual([L1, R1, BUTTON_RIGHT_PADDLE_ID]);
  });

  test("a two-button hold set can be built next to the single-button layers", () => {
    const LP = BUTTON_LEFT_PADDLE_ID;
    const RP = BUTTON_RIGHT_PADDLE_ID;
    let layers = createDefaultButtonLayers();
    layers = withLayerHold(layers, 0, [LP]);
    layers = withLayerHold(layers, 1, [RP]);
    expect(duplicateHoldLayers(layers)).toBeNull();

    // One button at a time, layer 3 passes through layer 1's set.
    layers = withLayerHold(layers, 2, [LP]);
    expect(layers[2].hold).toEqual([LP]);
    expect(duplicateHoldLayers(layers)).toEqual([0, 2]);
    layers = withLayerHold(layers, 2, [RP, LP]);
    expect(layers[2].hold).toEqual([LP, RP]);
    expect(duplicateHoldLayers(layers)).toBeNull();

    // Taking a button out again is allowed too.
    layers = withLayerHold(layers, 2, [RP]);
    expect(duplicateHoldLayers(layers)).toEqual([1, 2]);
    expect(duplicateHoldLayers(withLayerHold(layers, 2, []))).toBeNull();
  });

  test("duplicateHoldLayers reports the first pair and ignores empty sets", () => {
    const layers = createDefaultButtonLayers();
    expect(duplicateHoldLayers(layers)).toBeNull();
    layers[1].hold = [L1];
    layers[2].hold = [L1];
    layers[0].hold = [L1];
    expect(duplicateHoldLayers(layers)).toEqual([0, 1]);
  });

  test("picking a hold button by mistake keeps its entries in the draft", () => {
    let layers = comboLayers();
    layers[1].remap[CROSS] = R3;
    layers = withLayerHold(layers, 2, [CROSS]);
    // Shown and saved as identity while Cross is a layer button.
    expect(maskLayerButtons(layers)[1].remap[CROSS]).toBe(CROSS);
    expect(normalizeButtonLayers(layers)[1].remap[CROSS]).toBe(CROSS);
    // Switching back restores the mapping.
    layers = withLayerHold(layers, 2, [BUTTON_LEFT_PADDLE_ID, BUTTON_RIGHT_PADDLE_ID]);
    expect(maskLayerButtons(layers)[1].remap[CROSS]).toBe(R3);
    expect(buttonLayerSetsEqual(maskLayerButtons(layers), normalizeButtonLayers(layers))).toBe(true);
  });

  test("applyButtonLayers survives the firmware validating after each report", async () => {
    (globalThis as { window?: unknown }).window ??= globalThis;
    // Like the firmware: copy the report, then validate all three layers with
    // whatever the other report currently holds.
    const store = new Map<number, Uint8Array>();
    const pad = (bytes: Uint8Array) => {
      const report = new Uint8Array(63);
      report.set(bytes);
      return report;
    };
    const commit = (layers: ReturnType<typeof createDefaultButtonLayers>) => {
      const [first, second] = encodeButtonLayers(normalizeButtonLayers(layers));
      store.set(0xfc, pad(first));
      store.set(0xfd, pad(second));
    };
    const stored = () =>
      decodeButtonLayers(new DataView(store.get(0xfc)!.slice().buffer), new DataView(store.get(0xfd)!.slice().buffer));
    const device = {
      opened: true,
      collections: [],
      async open() {},
      async sendFeatureReport(id: number, data: BufferSource) {
        if (id === 0xfc || id === 0xfd) {
          store.set(id, new Uint8Array(data as ArrayBuffer).slice());
          commit(stored());
        }
      },
      async receiveFeatureReport(id: number) {
        return new DataView(store.get(id)!.slice().buffer);
      },
    } as unknown as HIDDevice;

    // Layer 3 used to hold Cross. One save frees Cross and maps it in layer 1,
    // and moves layer 1's old hold button to layer 3.
    const old = createDefaultButtonLayers();
    old[0].hold = [L1];
    old[2].hold = [CROSS];
    commit(old);
    const next = createDefaultButtonLayers();
    next[0].hold = [BUTTON_LEFT_PADDLE_ID];
    next[0].remap[CROSS] = 0;
    next[2].hold = [L1];
    next[2].remap[SQUARE] = R3;
    const applied = await new Ds5BridgeHidClient(device).applyButtonLayers(next);
    expect(applied[0].remap[CROSS]).toBe(0);
    expect(applied[2].hold).toEqual([L1]);
    expect(applied[2].remap[SQUARE]).toBe(R3);
  });

  test("applyButtonLayers writes 0xFC, 0xFD, 0xFC again, verifies, then saves", async () => {
    (globalThis as { window?: unknown }).window ??= globalThis; // settle delays use window.setTimeout
    const stored = new Map<number, Uint8Array>();
    const sent: number[] = [];
    const device = {
      opened: true,
      collections: [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfc }, { reportId: 0xfd }] }],
      async open() {},
      async sendFeatureReport(id: number, data: BufferSource) {
        sent.push(id);
        stored.set(id, new Uint8Array(data as ArrayBuffer).slice());
      },
      async receiveFeatureReport(id: number) {
        return new DataView((stored.get(id) ?? new Uint8Array(63)).buffer);
      },
    } as unknown as HIDDevice;
    const applied = await new Ds5BridgeHidClient(device).applyButtonLayers(comboLayers());
    expect(sent.slice(0, 4)).toEqual([0xfc, 0xfd, 0xfc, 0xf6]);
    expect(buttonLayerSetsEqual(applied, comboLayers())).toBe(true);
  });
});

describe("button layer support detection", () => {
  test("needs reports 0xFC and 0xFD in the gamepad collection or a child", () => {
    const old = [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfa }, { reportId: 0xfb }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(old)).supportsButtonLayers()).toBe(false);
    const onlyFirst = [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfc }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(onlyFirst)).supportsButtonLayers()).toBe(false);
    const top = [{ usagePage: 1, usage: 5, featureReports: [{ reportId: 0xfc }, { reportId: 0xfd }] }];
    expect(new Ds5BridgeHidClient(fakeDevice(top)).supportsButtonLayers()).toBe(true);
    const nested = [
      {
        usagePage: 1,
        usage: 5,
        children: [{ usagePage: 1, usage: 0, featureReports: [{ reportId: 0xfc }, { reportId: 0xfd }] }],
      },
    ];
    expect(new Ds5BridgeHidClient(fakeDevice(nested)).supportsButtonLayers()).toBe(true);
    expect(new Ds5BridgeHidClient(fakeDevice([{ usagePage: 1, usage: 5 }])).supportsButtonLayers()).toBe(false);
  });
});
