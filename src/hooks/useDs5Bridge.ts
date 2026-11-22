import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  ConfigBody,
  ConfigDecodeError,
  DEFAULT_CONFIG,
  ConfigValidationIssue,
  configsEqual,
  normalizeConfig,
  validateConfig,
} from "../protocol/config";
import {
  REMAP_TARGET_COUNT,
  BUTTON_SOURCE_COUNT,
  DEFAULT_BUTTON_REMAP,
  SHORTCUT_COUNT,
  ButtonLayers,
  ShortcutSlot,
  buttonLayerSetsEqual,
  buttonRemapsEqual,
  cloneButtonLayers,
  createDefaultButtonLayers,
  BUTTON_LAYER_COUNT,
  duplicateHoldLayers,
  maskLayerButtons,
  remapsUseMouse,
  withLayerHold,
  createDefaultShortcutSlots,
  shortcutSlotsEqual,
  ButtonProtocolError,
} from "../protocol/buttons";
import {
  Ds5BridgeHidClient,
  NO_DEVICE_SELECTED_ERROR,
  WEBHID_UNAVAILABLE_ERROR,
  getControllerModel,
  getDeviceLabel,
  webHidAvailable,
} from "../protocol/ds5BridgeHid";
import type { AudioActivityState, ControllerModel } from "../protocol/ds5BridgeHid";
import { decodePressedButtons, resolvePhysicalButton } from "../protocol/controllerState";

type Operation =
  | "connecting"
  | "reading"
  | "readingFirmware"
  | "readingButtons"
  | "applying"
  | "saving"
  | "savingRemap"
  | "savingShortcuts"
  | "reconnecting"
  | "rebootingBootloader"
  | null;
type SaveState = "idle" | "dirty" | "applied" | "saved";
type UsbEffectiveConfig = Pick<
  ConfigBody,
  "pollingRateMode" | "controllerMode" | "enableUsbSn" | "enableKeyboard" | "enableWake"
> & {
  // The firmware only exposes the keyboard/media interface, which also carries
  // the mouse report, while some setting or mouse remap needs it.
  consumerInterface: boolean;
};

const SIGNAL_STRENGTH_REFRESH_INTERVAL_MS = 5_000;
// Firmware reboots ~200 ms after the command; allow for slow USB teardown.
const BOOTSEL_TIMEOUT_MS = 3_000;

/** Receives the physical controls held down, as source ids matching BUTTON_NAMES. */
export type ControllerButtonListener = (pressed: readonly number[]) => void;

export interface UseDs5BridgeResult {
  supported: boolean;
  client: Ds5BridgeHidClient | null;
  controllerModel: ControllerModel | null;
  deviceLabel: string;
  firmwareVersion: string | null;
  signalStrengthRssi: number | null;
  audioActivity: AudioActivityState | null;
  authorizedDevices: HIDDevice[];
  config: ConfigBody | null;
  draft: ConfigBody;
  buttonRemap: number[];
  /** Base table as last read from / saved to the device. */
  savedButtonRemap: number[];
  /** The three layers: hold buttons and table of each. */
  buttonLayers: ButtonLayers;
  /** Whether the connected firmware has button layers (reports 0xFC and 0xFD). */
  buttonLayerSupported: boolean;
  shortcuts: ShortcutSlot[];
  issues: ConfigValidationIssue[];
  saveState: SaveState;
  operation: Operation;
  error: string | null;
  statusText: string;
  isConnected: boolean;
  // Set when the dongle's config reply is too short or the wrong version for this page.
  firmwareErrorText: string | null;
  isDirty: boolean;
  isButtonRemapDirty: boolean;
  isButtonLayerDirty: boolean;
  areShortcutsDirty: boolean;
  isDefaultConfig: boolean;
  needsUsbReconnect: boolean;
  /** The mouse report's interface was there when the dongle last enumerated. */
  mouseInterfaceReady: boolean;
  setDraftField: <Key extends keyof ConfigBody>(field: Key, value: ConfigBody[Key]) => void;
  refreshAuthorizedDevices: () => Promise<void>;
  connect: () => Promise<void>;
  connectAuthorized: (device: HIDDevice) => Promise<void>;
  readConfig: () => Promise<void>;
  readButtonSettings: () => Promise<void>;
  setButtonRemap: (source: number, target: number) => void;
  resetButtonRemap: () => void;
  /** `layer` is 0-based. */
  setButtonLayerRemap: (layer: number, source: number, target: number) => void;
  /** Sets a layer's hold buttons; ignored when another layer already uses that set. */
  setButtonLayerHold: (layer: number, hold: number[]) => void;
  /** Clears one layer's table; its hold buttons stay. */
  resetButtonLayer: (layer: number) => void;
  /** Saves the base table and the layer, whichever changed. */
  saveButtonRemap: () => Promise<void>;
  subscribeControllerButtons: (listener: ControllerButtonListener) => () => void;
  startShortcutLearning: () => Promise<void>;
  setShortcut: (slot: number, shortcut: ShortcutSlot) => void;
  clearShortcut: (slot: number) => void;
  resetShortcuts: () => void;
  saveShortcuts: () => Promise<void>;
  saveToFlash: () => Promise<void>;
  reconnectUsb: () => Promise<void>;
  /** Resolves true once the device has dropped off USB to enter BOOTSEL. */
  rebootToBootloader: () => Promise<boolean>;
  resetToDefaults: () => Promise<void>;
  clearError: () => void;
}

function isLayerIndex(layer: number): boolean {
  return Number.isInteger(layer) && layer >= 0 && layer < BUTTON_LAYER_COUNT;
}

export function useDs5Bridge(): UseDs5BridgeResult {
  const { t } = useTranslation();
  const supported = webHidAvailable();
  const [client, setClient] = useState<Ds5BridgeHidClient | null>(null);
  const [authorizedDevices, setAuthorizedDevices] = useState<HIDDevice[]>([]);
  const [firmwareVersion, setFirmwareVersion] = useState<string | null>(null);
  const [signalStrengthRssi, setSignalStrengthRssi] = useState<number | null>(null);
  const [audioActivity, setAudioActivity] = useState<AudioActivityState | null>(null);
  const [config, setConfig] = useState<ConfigBody | null>(null);
  const [draft, setDraft] = useState<ConfigBody>(DEFAULT_CONFIG);
  const [buttonRemap, setButtonRemapState] = useState<number[]>([...DEFAULT_BUTTON_REMAP]);
  const [savedButtonRemap, setSavedButtonRemap] = useState<number[]>([...DEFAULT_BUTTON_REMAP]);
  const [buttonLayers, setButtonLayersState] = useState<ButtonLayers>(createDefaultButtonLayers);
  const [savedButtonLayers, setSavedButtonLayers] = useState<ButtonLayers>(createDefaultButtonLayers);
  const [buttonLayerSupported, setButtonLayerSupported] = useState(false);
  const [shortcuts, setShortcuts] = useState<ShortcutSlot[]>(createDefaultShortcutSlots);
  const [buttonListeners, setButtonListeners] = useState<readonly ControllerButtonListener[]>([]);
  const [savedShortcuts, setSavedShortcuts] = useState<ShortcutSlot[]>(createDefaultShortcutSlots);
  const [operation, setOperation] = useState<Operation>(null);
  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [error, setError] = useState<string | null>(null);
  // The USB settings the dongle enumerated with. Changes to them only take
  // effect after a USB reconnect.
  const [usbAtEnumeration, setUsbAtEnumeration] = useState<UsbEffectiveConfig | null>(null);
  const [firmwareError, setFirmwareError] = useState<ConfigDecodeError | null>(null);
  // Upstream's own config error text, kept on screen instead of in a toast.
  const firmwareErrorText = useMemo(
    () => (firmwareError ? errorMessage(firmwareError, t) : null),
    [firmwareError, t],
  );
  const clientRef = useRef<Ds5BridgeHidClient | null>(null);
  const configRef = useRef<ConfigBody | null>(null);
  const draftRef = useRef<ConfigBody>(DEFAULT_CONFIG);
  const applyingRef = useRef(false);
  const applyQueuedRef = useRef(false);
  // Set while a BOOTSEL reboot is pending, so the expected disconnect is not an error.
  const bootselPendingRef = useRef<((disconnected: boolean) => void) | null>(null);

  const issues = useMemo(() => validateConfig(draft), [draft]);
  // A dongle whose firmware is too old stays open so the page can still reboot
  // it into BOOTSEL, but nothing else works with it.
  const isConnected = Boolean(client?.device.opened) && firmwareError === null;
  const savedRemapsUseMouse = useMemo(
    () => remapsUseMouse(savedButtonRemap, savedButtonLayers),
    [savedButtonLayers, savedButtonRemap],
  );
  const needsUsbReconnect =
    usbAtEnumeration !== null &&
    config !== null &&
    usbEffectiveConfigChanged(usbAtEnumeration, pickUsbEffectiveConfig(config, savedRemapsUseMouse));
  const mouseInterfaceReady = usbAtEnumeration?.consumerInterface ?? false;
  // Nothing to be dirty against until a config has been read.
  const isDirty = config !== null && !configsEqual(config, draft);
  const isButtonRemapDirty = !buttonRemapsEqual(buttonRemap, savedButtonRemap);
  // Compared as the firmware would store it: entries it masks are not changes.
  const isButtonLayerDirty =
    buttonLayerSupported && !buttonLayerSetsEqual(maskLayerButtons(buttonLayers), savedButtonLayers);
  const areShortcutsDirty = !shortcutSlotsEqual(shortcuts, savedShortcuts);
  const isDefaultConfig = configsEqual(draft, DEFAULT_CONFIG);
  const controllerModel = getControllerModel(client?.device ?? null);
  const deviceLabel = getDeviceLabel(client?.device ?? null);

  const statusText = useMemo(() => {
    if (!supported) {
      return t("status.webHidUnavailable");
    }
    if (operation) {
      return operationLabel(operation, t);
    }
    if (!client) {
      return t("status.ready");
    }
    if (isDirty || isButtonRemapDirty || isButtonLayerDirty || areShortcutsDirty) {
      return t("status.unsaved");
    }
    if (saveState === "applied") {
      return t("status.applied");
    }
    if (saveState === "saved") {
      return t("status.saved");
    }
    return t("status.connected");
  }, [
    areShortcutsDirty,
    client,
    isButtonLayerDirty,
    isButtonRemapDirty,
    isDirty,
    operation,
    saveState,
    supported,
    t,
  ]);

  const refreshAuthorizedDevices = useCallback(async () => {
    if (!supported) {
      setAuthorizedDevices([]);
      return;
    }

    setAuthorizedDevices(await Ds5BridgeHidClient.authorizedDevices());
  }, [supported]);

  const readConfigWithClient = useCallback(async (nextClient: Ds5BridgeHidClient) => {
    setOperation("reading");
    try {
      const nextConfig = normalizeConfig(await nextClient.readConfig());
      configRef.current = nextConfig;
      draftRef.current = nextConfig;
      setConfig(nextConfig);
      setDraft(nextConfig);
      setSaveState("idle");
      setError(null);
    } finally {
      setOperation(null);
    }
  }, []);

  const readFirmwareVersionWithClient = useCallback(async (nextClient: Ds5BridgeHidClient) => {
    setOperation("readingFirmware");
    try {
      setFirmwareVersion(await nextClient.readFirmwareVersion());
      setError(null);
    } finally {
      setOperation(null);
    }
  }, []);

  const readButtonSettingsWithClient = useCallback(async (nextClient: Ds5BridgeHidClient) => {
    setOperation("readingButtons");
    try {
      const nextRemap = await nextClient.readButtonRemap();
      const nextShortcuts = await nextClient.readShortcuts();
      setSavedButtonRemap(nextRemap);
      setButtonRemapState([...nextRemap]);
      setSavedShortcuts(nextShortcuts);
      setShortcuts(nextShortcuts.map(cloneShortcut));
      // Older firmware has no report 0xFC (layer section hidden) or no 0xFD
      // (single layer button, so only layer A is shown).
      const layerSupported = nextClient.supportsButtonLayers();
      const nextLayers = layerSupported ? await nextClient.readButtonLayers() : createDefaultButtonLayers();
      setButtonLayerSupported(layerSupported);
      setSavedButtonLayers(nextLayers);
      setButtonLayersState(cloneButtonLayers(nextLayers));
      setError(null);
      return { remap: nextRemap, layers: nextLayers };
    } finally {
      setOperation(null);
    }
  }, []);

  const readSignalStrengthWithClient = useCallback(async (nextClient: Ds5BridgeHidClient) => {
    try {
      const nextSignalStrength = await nextClient.readSignalStrength();
      if (clientRef.current === nextClient) {
        setSignalStrengthRssi(nextSignalStrength.rssi);
        setAudioActivity(nextSignalStrength.audioActivity);
      }
    } catch {
      if (clientRef.current === nextClient) {
        setSignalStrengthRssi(null);
        setAudioActivity(null);
      }
    }
  }, []);

  const attachClient = useCallback(
    async (nextClient: Ds5BridgeHidClient) => {
      setOperation("connecting");
      try {
        await nextClient.open();
        clientRef.current = nextClient;
        setClient(nextClient);
        setFirmwareVersion(null);
        setSignalStrengthRssi(null);
        setAudioActivity(null);
        setFirmwareError(null);
        setUsbAtEnumeration(null);
        setError(null);
      } finally {
        setOperation(null);
      }
      let tooOld = false;
      try {
        await readConfigWithClient(nextClient);
      } catch (cause) {
        if (!isUnsupportedFirmware(cause)) {
          throw cause;
        }
        tooOld = true;
        setFirmwareError(cause);
      }
      try {
        await readFirmwareVersionWithClient(nextClient);
      } catch (cause) {
        setFirmwareVersion(null);
        setError(errorMessage(cause, t));
        setOperation(null);
      }
      if (tooOld) {
        return;
      }
      let mouseRemaps = false;
      try {
        const buttons = await readButtonSettingsWithClient(nextClient);
        mouseRemaps = remapsUseMouse(buttons.remap, buttons.layers);
      } catch (cause) {
        setError(errorMessage(cause, t));
        setOperation(null);
      }
      if (configRef.current) {
        setUsbAtEnumeration(pickUsbEffectiveConfig(configRef.current, mouseRemaps));
      }
      void readSignalStrengthWithClient(nextClient);
    },
    [readButtonSettingsWithClient, readConfigWithClient, readFirmwareVersionWithClient, readSignalStrengthWithClient, t],
  );

  const connect = useCallback(async () => {
    try {
      await attachClient(await Ds5BridgeHidClient.requestDevice());
      await refreshAuthorizedDevices();
    } catch (cause) {
      setError(errorMessage(cause, t));
      setOperation(null);
    }
  }, [attachClient, refreshAuthorizedDevices, t]);

  const connectAuthorized = useCallback(
    async (device: HIDDevice) => {
      try {
        await attachClient(new Ds5BridgeHidClient(device));
      } catch (cause) {
        setError(errorMessage(cause, t));
        setOperation(null);
      }
    },
    [attachClient, t],
  );

  const readConfig = useCallback(async () => {
    if (!client) {
      return;
    }

    try {
      await readConfigWithClient(client);
    } catch (cause) {
      setError(errorMessage(cause, t));
      setOperation(null);
    }
  }, [client, readConfigWithClient, t]);

  const readButtonSettings = useCallback(async () => {
    if (!client) {
      return;
    }

    try {
      await readButtonSettingsWithClient(client);
    } catch (cause) {
      setError(errorMessage(cause, t));
      setOperation(null);
    }
  }, [client, readButtonSettingsWithClient, t]);

  const applyLatestDraft = useCallback(async (): Promise<boolean> => {
    if (applyingRef.current) {
      applyQueuedRef.current = true;
      return false;
    }

    applyingRef.current = true;
    setOperation("applying");
    try {
      while (true) {
        applyQueuedRef.current = false;

        const nextClient = clientRef.current;
        if (!nextClient) {
          break;
        }

        const nextDraft = normalizeConfig(draftRef.current);
        if (validateConfig(nextDraft).length > 0 || configsEqual(configRef.current, nextDraft)) {
          break;
        }

        const appliedConfig = normalizeConfig(await nextClient.applyConfig(nextDraft));
        configRef.current = appliedConfig;
        setConfig(appliedConfig);
        setSaveState("applied");
        setError(null);

        if (configsEqual(draftRef.current, nextDraft)) {
          draftRef.current = appliedConfig;
          setDraft(appliedConfig);
        }

        if (!applyQueuedRef.current && configsEqual(configRef.current, draftRef.current)) {
          break;
        }
      }
    } catch (cause) {
      setError(errorMessage(cause, t));
      return false;
    } finally {
      applyingRef.current = false;
      setOperation(null);
    }

    return true;
  }, [t]);

  const saveToFlash = useCallback(async () => {
    if (!client || isDirty) {
      return;
    }

    setOperation("saving");
    try {
      await client.saveToFlash();
      setSaveState("saved");
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setOperation(null);
    }
  }, [client, isDirty, t]);

  const reconnectUsb = useCallback(async () => {
    if (!client) {
      return;
    }

    setOperation("reconnecting");
    try {
      await client.reconnectUsb();
      setUsbAtEnumeration(pickUsbEffectiveConfig(configRef.current ?? draftRef.current, savedRemapsUseMouse));
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setOperation(null);
    }
  }, [client, savedRemapsUseMouse, t]);

  const rebootToBootloader = useCallback(async (): Promise<boolean> => {
    if (!client) {
      return false;
    }

    setOperation("rebootingBootloader");
    try {
      // Resolved by the HID disconnect handler, or by the timeout below when
      // the firmware is too old to know the command and silently ignores it.
      const disconnected = new Promise<boolean>((resolve) => {
        bootselPendingRef.current = resolve;
      });
      await client.rebootToBootloader();
      const timeoutId = window.setTimeout(() => bootselPendingRef.current?.(false), BOOTSEL_TIMEOUT_MS);
      const ok = await disconnected;
      window.clearTimeout(timeoutId);
      if (!ok) {
        setError(t("errors.bootloaderNoResponse"));
      }
      return ok;
    } catch (cause) {
      setError(errorMessage(cause, t));
      return false;
    } finally {
      bootselPendingRef.current = null;
      setOperation(null);
    }
  }, [client, t]);

  const setDraftField = useCallback(
    <Key extends keyof ConfigBody>(field: Key, value: ConfigBody[Key]) => {
      if (!clientRef.current?.device.opened) {
        return;
      }

      const nextDraft = { ...draftRef.current, [field]: value };
      draftRef.current = nextDraft;
      setDraft(nextDraft);
      setSaveState("dirty");
      void applyLatestDraft();
    },
    [applyLatestDraft],
  );

  const setButtonRemap = useCallback((source: number, target: number) => {
    if (
      !clientRef.current?.device.opened ||
      !Number.isInteger(source) ||
      source < 0 ||
      source >= BUTTON_SOURCE_COUNT ||
      !Number.isInteger(target) ||
      target < 0 ||
      target >= REMAP_TARGET_COUNT
    ) {
      return;
    }

    setButtonRemapState((current) => {
      const next = [...current];
      next[source] = target;
      return next;
    });
    setSaveState("dirty");
  }, []);

  const resetButtonRemap = useCallback(() => {
    if (!clientRef.current?.device.opened) {
      return;
    }
    setButtonRemapState([...DEFAULT_BUTTON_REMAP]);
    setSaveState("dirty");
  }, []);

  const setButtonLayerRemap = useCallback((layer: number, source: number, target: number) => {
    if (
      !clientRef.current?.device.opened ||
      !isLayerIndex(layer) ||
      !Number.isInteger(source) ||
      source < 0 ||
      source >= BUTTON_SOURCE_COUNT ||
      !Number.isInteger(target) ||
      target < 0 ||
      target >= REMAP_TARGET_COUNT
    ) {
      return;
    }

    // Draft edits are not normalized. Picking a hold button by mistake must not
    // wipe its entries in the other tables, and the firmware masks them anyway.
    setButtonLayersState((current) => {
      const next = cloneButtonLayers(current);
      next[layer].remap[source] = target;
      return next;
    });
    setSaveState("dirty");
  }, []);

  // A hold set may match another layer's while it is built one button at a
  // time. The page warns about it and Save refuses it.
  const setButtonLayerHold = useCallback((layer: number, hold: number[]) => {
    if (!clientRef.current?.device.opened || !isLayerIndex(layer)) {
      return;
    }
    setButtonLayersState((current) => withLayerHold(current, layer, hold));
    setSaveState("dirty");
  }, []);

  const resetButtonLayer = useCallback((layer: number) => {
    if (!clientRef.current?.device.opened || !isLayerIndex(layer)) {
      return;
    }
    setButtonLayersState((current) => {
      const next = cloneButtonLayers(current);
      next[layer].remap = [...DEFAULT_BUTTON_REMAP];
      return next;
    });
    setSaveState("dirty");
  }, []);

  const saveButtonRemap = useCallback(async () => {
    if (!client || (!isButtonRemapDirty && !isButtonLayerDirty)) {
      return;
    }
    // The page disables Save in this case. Writing it would turn a layer off.
    const duplicate = isButtonLayerDirty ? duplicateHoldLayers(buttonLayers) : null;
    if (duplicate) {
      setError(t("remap.layerHoldDuplicate", { first: duplicate[0] + 1, second: duplicate[1] + 1 }));
      return;
    }

    setOperation("savingRemap");
    try {
      if (isButtonRemapDirty) {
        const applied = await client.applyButtonRemap(buttonRemap);
        setSavedButtonRemap(applied);
        setButtonRemapState([...applied]);
      }
      if (isButtonLayerDirty) {
        const applied = await client.applyButtonLayers(buttonLayers);
        setSavedButtonLayers(applied);
        setButtonLayersState(cloneButtonLayers(applied));
      }
      setSaveState("saved");
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setOperation(null);
    }
  }, [buttonLayers, buttonRemap, client, isButtonLayerDirty, isButtonRemapDirty, t]);

  const subscribeControllerButtons = useCallback((listener: ControllerButtonListener) => {
    setButtonListeners((current) => [...current, listener]);
    return () => setButtonListeners((current) => current.filter((entry) => entry !== listener));
  }, []);

  // Starts the firmware's capture window. Listeners suppress the resulting
  // button press themselves; the window covers the shortcut state machine.
  const startShortcutLearning = useCallback(async () => {
    const nextClient = clientRef.current;
    if (!nextClient) {
      return;
    }
    try {
      await nextClient.startShortcutLearning();
    } catch (cause) {
      setError(errorMessage(cause, t));
    }
  }, [t]);

  // Input reports arrive at the controller's polling rate, so the listener is
  // only attached while something is actually watching for button presses.
  useEffect(() => {
    const device = client?.device;
    if (!device || buttonListeners.length === 0) {
      return;
    }

    const onInputReport = (event: HIDInputReportEvent) => {
      const reported = decodePressedButtons(event.reportId, event.data);
      if (!reported) {
        return;
      }

      const pressed = reported.map((button) => resolvePhysicalButton(button, savedButtonRemap));
      buttonListeners.forEach((listener) => listener(pressed));
    };

    device.addEventListener("inputreport", onInputReport);
    return () => device.removeEventListener("inputreport", onInputReport);
  }, [buttonListeners, client, savedButtonRemap]);

  const setShortcut = useCallback((slot: number, shortcut: ShortcutSlot) => {
    if (!clientRef.current?.device.opened || !Number.isInteger(slot) || slot < 0 || slot >= SHORTCUT_COUNT) {
      return;
    }

    setShortcuts((current) => {
      const next = current.map(cloneShortcut);
      next[slot] = cloneShortcut(shortcut);
      return next;
    });
    setSaveState("dirty");
  }, []);

  const clearShortcut = useCallback((slot: number) => {
    setShortcut(slot, createDefaultShortcutSlots()[0]);
  }, [setShortcut]);

  const resetShortcuts = useCallback(() => {
    if (!clientRef.current?.device.opened) {
      return;
    }
    setShortcuts(createDefaultShortcutSlots());
    setSaveState("dirty");
  }, []);

  const saveShortcuts = useCallback(async () => {
    if (!client || !areShortcutsDirty) {
      return;
    }

    setOperation("savingShortcuts");
    try {
      const applied = await client.applyShortcuts(shortcuts);
      setSavedShortcuts(applied);
      setShortcuts(applied.map(cloneShortcut));
      setSaveState("saved");
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setOperation(null);
    }
  }, [areShortcutsDirty, client, shortcuts, t]);

  const resetToDefaults = useCallback(async () => {
    const nextClient = clientRef.current;
    if (!nextClient) {
      return;
    }

    draftRef.current = DEFAULT_CONFIG;
    setDraft(DEFAULT_CONFIG);
    setSaveState("dirty");

    const applied = await applyLatestDraft();
    if (!applied || !configsEqual(configRef.current, DEFAULT_CONFIG)) {
      return;
    }

    setOperation("saving");
    try {
      await nextClient.saveToFlash();
      setSaveState("saved");
      setError(null);
    } catch (cause) {
      setError(errorMessage(cause, t));
    } finally {
      setOperation(null);
    }
  }, [applyLatestDraft, t]);

  useEffect(() => {
    void refreshAuthorizedDevices();
  }, [refreshAuthorizedDevices]);

  useEffect(() => {
    if (!client) {
      return;
    }

    const intervalId = window.setInterval(() => {
      void readSignalStrengthWithClient(client);
    }, SIGNAL_STRENGTH_REFRESH_INTERVAL_MS);

    return () => window.clearInterval(intervalId);
  }, [client, readSignalStrengthWithClient]);

  useEffect(() => {
    if (!navigator.hid) {
      return;
    }

    const handleDisconnect = (event: HIDConnectionEvent) => {
      if (client?.device === event.device) {
        clientRef.current = null;
        configRef.current = null;
        draftRef.current = DEFAULT_CONFIG;
        setClient(null);
        setFirmwareVersion(null);
        setSignalStrengthRssi(null);
        setAudioActivity(null);
        setConfig(null);
        setDraft(DEFAULT_CONFIG);
        setSavedButtonRemap([...DEFAULT_BUTTON_REMAP]);
        setButtonRemapState([...DEFAULT_BUTTON_REMAP]);
        setSavedButtonLayers(createDefaultButtonLayers());
        setButtonLayersState(createDefaultButtonLayers());
        setButtonLayerSupported(false);
        setSavedShortcuts(createDefaultShortcutSlots());
        setShortcuts(createDefaultShortcutSlots());
        setUsbAtEnumeration(null);
        setFirmwareError(null);
        setSaveState("idle");
        const bootselPending = bootselPendingRef.current;
        if (bootselPending) {
          bootselPending(true); // expected: the dongle is rebooting into BOOTSEL
        } else {
          setError(t("errors.disconnected"));
        }
      }
      void refreshAuthorizedDevices();
    };

    const handleConnect = () => {
      void refreshAuthorizedDevices();
    };

    navigator.hid.addEventListener("disconnect", handleDisconnect);
    navigator.hid.addEventListener("connect", handleConnect);

    return () => {
      navigator.hid?.removeEventListener("disconnect", handleDisconnect);
      navigator.hid?.removeEventListener("connect", handleConnect);
    };
  }, [client, refreshAuthorizedDevices, t]);

  return {
    supported,
    client,
    controllerModel,
    deviceLabel,
    firmwareVersion,
    signalStrengthRssi,
    audioActivity,
    authorizedDevices,
    config,
    draft,
    buttonRemap,
    savedButtonRemap,
    buttonLayers,
    buttonLayerSupported,
    shortcuts,
    issues,
    saveState,
    operation,
    error,
    statusText,
    isConnected,
    firmwareErrorText,
    isDirty,
    isButtonRemapDirty,
    isButtonLayerDirty,
    areShortcutsDirty,
    isDefaultConfig,
    needsUsbReconnect,
    mouseInterfaceReady,
    setDraftField,
    refreshAuthorizedDevices,
    connect,
    connectAuthorized,
    readConfig,
    readButtonSettings,
    setButtonRemap,
    resetButtonRemap,
    setButtonLayerRemap,
    setButtonLayerHold,
    resetButtonLayer,
    saveButtonRemap,
    subscribeControllerButtons,
    startShortcutLearning,
    setShortcut,
    clearShortcut,
    resetShortcuts,
    saveShortcuts,
    saveToFlash,
    reconnectUsb,
    rebootToBootloader,
    resetToDefaults,
    clearError: () => setError(null),
  };
}

function operationLabel(operation: Exclude<Operation, null>, t: (key: string) => string): string {
  switch (operation) {
    case "connecting":
      return t("status.connecting");
    case "reading":
      return t("status.reading");
    case "readingFirmware":
      return t("status.readingFirmware");
    case "readingButtons":
      return t("status.readingButtons");
    case "applying":
      return t("status.applying");
    case "saving":
      return t("status.saving");
    case "savingRemap":
      return t("status.savingRemap");
    case "savingShortcuts":
      return t("status.savingShortcuts");
    case "reconnecting":
      return t("status.reconnecting");
    case "rebootingBootloader":
      return t("status.rebootingBootloader");
  }
}

function pickUsbEffectiveConfig(config: ConfigBody, mouseRemaps: boolean): UsbEffectiveConfig {
  return {
    pollingRateMode: config.pollingRateMode,
    controllerMode: config.controllerMode,
    enableUsbSn: config.enableUsbSn,
    enableKeyboard: config.enableKeyboard,
    enableWake: config.enableWake,
    // Same condition as the firmware's configuration descriptor. Wake adds only the
    // keyboard interface and is compared on its own above.
    consumerInterface: config.enableKeyboard || config.touchpadMouse !== 0 || mouseRemaps,
  };
}

function usbEffectiveConfigChanged(current: UsbEffectiveConfig, next: UsbEffectiveConfig): boolean {
  return (Object.keys(current) as Array<keyof UsbEffectiveConfig>).some((key) => current[key] !== next[key]);
}

// The config reply is too short or carries another config version.
function isUnsupportedFirmware(cause: unknown): cause is ConfigDecodeError {
  return cause instanceof ConfigDecodeError && (cause.code === "invalidBytes" || cause.code === "versionMismatch");
}

function errorMessage(cause: unknown, t: (key: string, values?: Record<string, unknown>) => string): string {
  if (cause instanceof ButtonProtocolError) {
    return t(`errors.${cause.code}`, cause.values);
  }

  if (cause instanceof ConfigDecodeError) {
    if (cause.code === "invalidConfig") {
      const fields = Array.isArray(cause.values.issues) ? cause.values.issues : [];
      const issues = fields.map((field) => t(`validation.${String(field)}`)).join("; ");

      return t("errors.invalidConfig", { issues });
    }

    if (cause.code === "versionMismatch") {
      return t("errors.configVersionMismatch", cause.values);
    }

    return t("errors.invalidBytes", cause.values);
  }

  if (cause instanceof Error) {
    if (cause.message === NO_DEVICE_SELECTED_ERROR) {
      return t("errors.noDeviceSelected");
    }

    if (cause.message === WEBHID_UNAVAILABLE_ERROR) {
      return t("errors.webHidUnavailable");
    }

    return cause.message;
  }

  return t("errors.unexpectedWebHid");
}

function cloneShortcut(shortcut: ShortcutSlot): ShortcutSlot {
  return {
    ...shortcut,
    payload: [...shortcut.payload] as [number, number, number],
  };
}
