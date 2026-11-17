import { useEffect, useMemo, useState, type CSSProperties } from "react";
import { ArrowRight, Crosshair, Gamepad2, RefreshCw, RotateCcw, Save } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DualSenseArtwork } from "@/components/remap/DualSenseArtwork";
import type { UseDs5BridgeResult } from "@/hooks/useDs5Bridge";
import type { ControllerModel } from "@/protocol/ds5BridgeHid";
import {
  BUTTON_DISABLE_ID,
  BUTTON_L2_ID,
  BUTTON_LAYER_COUNT,
  BUTTON_LAYER_HOLD_MIN,
  BUTTON_LEFT_FUNCTION_ID,
  BUTTON_LEFT_PADDLE_ID,
  BUTTON_R2_ID,
  BUTTON_RIGHT_FUNCTION_ID,
  BUTTON_RIGHT_PADDLE_ID,
  BUTTON_SOURCE_COUNT,
  BUTTON_TRANSLATION_KEYS,
  DEFAULT_BUTTON_REMAP,
  DUALSENSE_BUTTON_SOURCE_COUNT,
  MOUSE_TARGET_IDS,
  buttonRemapsEqual,
  holdSetsEqual,
  isMouseTarget,
  layerHoldButtons,
} from "@/protocol/buttons";
import { supportsTouchpadMouse } from "@/protocol/config";

interface RemapPageProps {
  bridge: UseDs5BridgeResult;
}

// "base", or the 0-based layer index as a string ("0", "1", "2").
type RemapTable = string;
const LAYER_TABS = Array.from({ length: BUTTON_LAYER_COUNT }, (_, index) => String(index));

type DpadDirection =
  | "up"
  | "up-right"
  | "right"
  | "down-right"
  | "down"
  | "down-left"
  | "left"
  | "up-left";

interface ControllerHotspot {
  source: number;
  x: number;
  y: number;
  compact?: boolean;
  shape?: "wide" | "ps" | "touchpad" | "mute" | "paddle" | "dpad";
  direction?: DpadDirection;
  span?: number;
  arm?: number;
}

const DPAD_DIRECTIONS: readonly DpadDirection[] = [
  "up",
  "up-right",
  "right",
  "down-right",
  "down",
  "down-left",
  "left",
  "up-left",
];

// Sources 0-7 are the eight d-pad directions. Every wedge covers the same square
// centred on the pad and clips itself to the arm or corner it owns, so the pad is
// tiled without gaps or overlap and a click can never land on a neighbour.
// `span` is the square's width in % of the artwork, `arm` the arm strip edge in %
// of that square.
function dpadHotspots(x: number, y: number, span: number, arm: number): ControllerHotspot[] {
  return DPAD_DIRECTIONS.map((direction, source) => ({
    source,
    x,
    y,
    span,
    arm,
    direction,
    shape: "dpad" as const,
  }));
}

const DUALSENSE_HOTSPOTS: readonly ControllerHotspot[] = [
  ...dpadHotspots(16, 40.1, 20.8, 35),
  { source: 8, x: 77.4, y: 40.1 },
  { source: 9, x: 83.6, y: 48 },
  { source: 10, x: 89.9, y: 40.1 },
  { source: 11, x: 83.6, y: 32.3 },
  { source: 12, x: 17.7, y: 17.6, shape: "wide" },
  { source: 13, x: 82.4, y: 17.6, shape: "wide" },
  { source: 14, x: 17.7, y: 7.2, shape: "wide" },
  { source: 15, x: 82.4, y: 7.2, shape: "wide" },
  { source: 16, x: 24.2, y: 25.5, compact: true },
  { source: 17, x: 75.8, y: 25.5, compact: true },
  { source: 18, x: 31.5, y: 59.2, shape: "wide" },
  { source: 19, x: 68.3, y: 59.2, shape: "wide" },
  { source: 20, x: 50, y: 58, shape: "ps" },
  { source: 21, x: 50, y: 30, shape: "touchpad" },
  { source: 22, x: 50, y: 66.2, shape: "mute" },
];

const DUALSENSE_EDGE_HOTSPOTS: readonly ControllerHotspot[] = [
  ...dpadHotspots(21.9, 40.4, 16.6, 34.3),
  { source: 8, x: 71.5, y: 40.5 },
  { source: 9, x: 78.1, y: 48.9 },
  { source: 10, x: 84.8, y: 40.5 },
  { source: 11, x: 78.1, y: 32 },
  { source: 12, x: 21.8, y: 20.8, shape: "wide" },
  { source: 13, x: 78.3, y: 20.8, shape: "wide" },
  { source: 14, x: 22, y: 10.5, shape: "wide" },
  { source: 15, x: 78.1, y: 10.5, shape: "wide" },
  { source: 16, x: 28.6, y: 27.8, compact: true },
  { source: 17, x: 71, y: 27.8, compact: true },
  { source: 18, x: 35.6, y: 56.1, shape: "wide" },
  { source: 19, x: 64.4, y: 56.1, shape: "wide" },
  { source: 20, x: 50, y: 55.5, shape: "ps" },
  { source: 21, x: 50, y: 32.5, shape: "touchpad" },
  { source: 22, x: 50, y: 62.2, shape: "mute" },
  { source: 23, x: 35.6, y: 70.6, shape: "wide" },
  { source: 24, x: 64.4, y: 70.6, shape: "wide" },
  { source: 25, x: 32.5, y: 89, shape: "paddle" },
  { source: 26, x: 67.5, y: 89, shape: "paddle" },
];

export function RemapPage({ bridge }: RemapPageProps) {
  const { t } = useTranslation();
  const [selectedSource, setSelectedSource] = useState(8);
  const [highlightedSource, setHighlightedSource] = useState<number | null>(null);
  const [isPickingTarget, setIsPickingTarget] = useState(false);
  const [controllerModel, setControllerModel] = useState<ControllerModel>("dualsense");
  const [table, setTable] = useState<RemapTable>("base");
  const isDualSenseEdge = controllerModel === "dualsense-edge";
  const controllerHotspots = isDualSenseEdge ? DUALSENSE_EDGE_HOTSPOTS : DUALSENSE_HOTSPOTS;
  const visibleSourceCount = isDualSenseEdge ? BUTTON_SOURCE_COUNT : DUALSENSE_BUTTON_SOURCE_COUNT;
  // Layers work like keyboard modifiers: each has its own set of hold buttons,
  // and a layer applies while exactly its hold buttons are held. An entry left
  // at identity inherits the base mapping, so "default" means "same as base".
  const layerIndex = bridge.buttonLayerSupported && table !== "base" ? Number(table) : null;
  const editingLayer = layerIndex !== null;
  const layers = bridge.buttonLayers;
  // Every layer's hold buttons are consumed, so none of them has a layer mapping.
  const layerButtons = layerHoldButtons(layers);
  const currentHold = layerIndex !== null ? layers[layerIndex].hold : [];
  const activeTable = layerIndex !== null ? layers[layerIndex].remap : bridge.buttonRemap;
  const effectiveTarget = (source: number) => {
    const target = activeTable[source] ?? source;
    return editingLayer && target === source ? (bridge.buttonRemap[source] ?? source) : target;
  };
  const selectedTarget = activeTable[selectedSource] ?? selectedSource;
  const isModifierSelected = editingLayer && layerButtons.includes(selectedSource);
  const isBusy = bridge.operation !== null;
  const canEdit = bridge.isConnected && !isBusy;
  const canEditSelected = canEdit && !isModifierSelected;
  const isIdentity = editingLayer
    ? buttonRemapsEqual(activeTable, DEFAULT_BUTTON_REMAP)
    : buttonRemapsEqual(
        bridge.buttonRemap.slice(0, visibleSourceCount),
        DEFAULT_BUTTON_REMAP.slice(0, visibleSourceCount),
      );
  const targetButtons = useMemo(
    () => [...Array.from({ length: visibleSourceCount }, (_, target) => target), BUTTON_DISABLE_ID],
    [visibleSourceCount],
  );
  // Mouse clicks need firmware with touchpad mouse support. Keep a stored
  // mouse target selectable even if support detection fails.
  const mouseTargetsAvailable = supportsTouchpadMouse(bridge.config) || isMouseTarget(selectedTarget);
  // The mouse report shares the keyboard/media interface, which the firmware
  // only exposes when something needs it; the first mouse mapping then needs
  // a USB reconnect before clicks reach the computer.
  const mouseInterfaceMissing =
    bridge.config !== null &&
    bridge.config.touchpadMouse === 0 &&
    !bridge.config.enableKeyboard &&
    !bridge.config.enableWake &&
    !bridge.config.sleepOnDock;
  const holdOptions = useMemo(() => {
    const paddles = isDualSenseEdge ? [BUTTON_LEFT_PADDLE_ID, BUTTON_RIGHT_PADDLE_ID] : [];
    const others = Array.from(
      { length: DUALSENSE_BUTTON_SOURCE_COUNT - BUTTON_LAYER_HOLD_MIN },
      (_, index) => BUTTON_LAYER_HOLD_MIN + index,
    );
    const functions = isDualSenseEdge ? [BUTTON_LEFT_FUNCTION_ID, BUTTON_RIGHT_FUNCTION_ID] : [];
    const options = [...paddles, ...others, ...functions];
    // Keep hold buttons the current model view does not show (e.g. a paddle on the DualSense view).
    return [...currentHold.filter((button) => !options.includes(button)), ...options];
  }, [currentHold, isDualSenseEdge]);
  // One dropdown per hold button, plus an empty one to add another.
  // Shown in dropdown order (paddles first) rather than ButtonId order.
  const shownHold = holdOptions.filter((button) => currentHold.includes(button));
  const holdSlots: (number | null)[] = [...shownHold, ...(shownHold.length < holdOptions.length ? [null] : [])];
  // The hold set after choosing `button` (null = none) in dropdown `slot`.
  const holdWithChoice = (slot: number, button: number | null) =>
    [...new Set([...shownHold.filter((_, index) => index !== slot), ...(button === null ? [] : [button])])].sort(
      (a, b) => a - b,
    );
  // The other layer that already uses `hold`, if any; two layers cannot share a hold set.
  const holdTakenBy = (hold: number[]) => {
    if (hold.length === 0) {
      return null;
    }
    const other = layers.findIndex((layer, index) => index !== layerIndex && holdSetsEqual(layer.hold, hold));
    return other >= 0 ? other : null;
  };
  const changedMappings = useMemo(
    () =>
      activeTable
        .slice(0, visibleSourceCount)
        .map((target, source) => ({ source, target }))
        .filter(({ source, target }) => source !== target),
    [activeTable, visibleSourceCount],
  );
  const isRemapDirty = bridge.isButtonRemapDirty || bridge.isButtonLayerDirty;
  const setTarget = (source: number, target: number) =>
    layerIndex !== null ? bridge.setButtonLayerRemap(layerIndex, source, target) : bridge.setButtonRemap(source, target);
  const usesTrigger =
    editingLayer &&
    [selectedSource, selectedTarget].some((button) => button === BUTTON_L2_ID || button === BUTTON_R2_ID);

  useEffect(() => {
    if (!bridge.buttonLayerSupported) {
      setTable("base");
    }
  }, [bridge.buttonLayerSupported]);

  useEffect(() => {
    setIsPickingTarget(false);
  }, [table]);

  useEffect(() => {
    if (bridge.isConnected && bridge.controllerModel) {
      setControllerModel(bridge.controllerModel);
    }
  }, [bridge.controllerModel, bridge.isConnected]);

  useEffect(() => {
    setHighlightedSource(null);
    setIsPickingTarget(false);
    setSelectedSource((current) => (current < visibleSourceCount ? current : 8));
  }, [visibleSourceCount]);

  // Picking writes straight to the device, so a disconnect or a pending
  // operation leaves the mode instead of swallowing clicks on the artwork.
  useEffect(() => {
    if (!canEdit) {
      setIsPickingTarget(false);
    }
  }, [canEdit]);

  useEffect(() => {
    if (!isPickingTarget) {
      return;
    }
    const cancelOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsPickingTarget(false);
      }
    };
    window.addEventListener("keydown", cancelOnEscape);
    return () => window.removeEventListener("keydown", cancelOnEscape);
  }, [isPickingTarget]);

  const buttonLabel = (button: number) =>
    t(`buttons.${BUTTON_TRANSLATION_KEYS[button] ?? BUTTON_TRANSLATION_KEYS[0]}`);

  const selectSource = (source: number) => {
    setIsPickingTarget(false);
    setSelectedSource(source);
  };

  // While picking, a hotspot chooses the mapped output for the source being
  // edited rather than switching which source is being edited.
  const handleHotspotClick = (source: number) => {
    if (!isPickingTarget) {
      setSelectedSource(source);
      return;
    }
    setTarget(selectedSource, source);
    setIsPickingTarget(false);
  };

  const targetOptionLabel = (target: number) => {
    if (target !== selectedSource) {
      return buttonLabel(target);
    }
    if (editingLayer) {
      return `${buttonLabel(bridge.buttonRemap[selectedSource] ?? selectedSource)} · ${t("remap.layerInherit")}`;
    }
    return `${buttonLabel(target)} · ${t("remap.default")}`;
  };

  return (
    <Card className="panel feature-page remap-page">
      <div className="feature-page-header">
        <div className="feature-page-title">
          <span className="feature-page-icon" aria-hidden="true">
            <Gamepad2 size={20} />
          </span>
          <div>
            <h2>{t("remap.title")}</h2>
            <p>{t("remap.description")}</p>
          </div>
        </div>
        <div className="feature-page-actions">
          <Button
            type="button"
            variant="outline"
            onClick={bridge.readButtonSettings}
            disabled={!bridge.client || isBusy}
          >
            <RefreshCw size={16} />
            {t("common.read")}
          </Button>
          <Button
            type="button"
            variant="ghost"
            onClick={layerIndex !== null ? () => bridge.resetButtonLayer(layerIndex) : bridge.resetButtonRemap}
            disabled={!bridge.isConnected || isBusy || isIdentity}
          >
            <RotateCcw size={16} />
            {t(editingLayer ? "remap.layerResetAll" : "remap.resetAll")}
          </Button>
          <Button
            type="button"
            onClick={bridge.saveButtonRemap}
            disabled={!bridge.isConnected || isBusy || !isRemapDirty}
          >
            <Save size={16} />
            {t("common.save")}
          </Button>
        </div>
      </div>

      <CardContent className="feature-page-content p-0">
        <div className="remap-workspace">
          <section className="controller-card" aria-labelledby="controller-visual-title">
            <div className="controller-card-heading">
              <div>
                <h3 id="controller-visual-title">
                  {t(isDualSenseEdge ? "remap.controllerTitleEdge" : "remap.controllerTitle")}
                </h3>
                <p>
                  {isPickingTarget
                    ? t("remap.pickTargetPrompt", { button: buttonLabel(selectedSource) })
                    : t("remap.controllerHint")}
                </p>
              </div>
              <div className="controller-card-tools">
                {bridge.buttonLayerSupported ? (
                  <Tabs
                    className="controller-model-switch"
                    value={table}
                    onValueChange={(value) => setTable(value as RemapTable)}
                  >
                    <TabsList className="controller-model-tabs" aria-label={t("remap.tableLabel")}>
                      <TabsTrigger value="base">{t("remap.tableBase")}</TabsTrigger>
                      {LAYER_TABS.map((key) => (
                        <TabsTrigger key={key} value={key}>
                          {t("remap.tableLayerNumber", { number: Number(key) + 1 })}
                        </TabsTrigger>
                      ))}
                    </TabsList>
                  </Tabs>
                ) : null}
                <Tabs
                  className="controller-model-switch"
                  value={controllerModel}
                  onValueChange={(value) => setControllerModel(value as ControllerModel)}
                >
                  <TabsList className="controller-model-tabs" aria-label={t("remap.controllerModel")}>
                    <TabsTrigger value="dualsense">DualSense</TabsTrigger>
                    <TabsTrigger value="dualsense-edge">DualSense Edge</TabsTrigger>
                  </TabsList>
                </Tabs>
                <span className="mapping-count">
                  {t("remap.changedCount", { count: changedMappings.length })}
                </span>
              </div>
            </div>

            <div
              className={`controller-visual${isDualSenseEdge ? " dualsense-edge" : ""}${isPickingTarget ? " picking" : ""}`}
            >
              <DualSenseArtwork
                model={controllerModel}
                selectedSource={selectedSource}
                highlightedSource={highlightedSource}
                targetSource={isPickingTarget && !isMouseTarget(selectedTarget) ? selectedTarget : null}
                layerSources={currentHold}
              />
              {controllerHotspots.map(({ source, x, y, compact, shape, direction, span, arm }) => {
                const changed = activeTable[source] !== source;
                const isEdgeTouchpad = isDualSenseEdge && source === 21;
                const hasHitArea = isEdgeTouchpad || shape === "dpad";
                return (
                  <button
                    key={source}
                    type="button"
                    className={`controller-hotspot${compact ? " compact" : ""}${shape ? ` ${shape}` : ""}${direction ? ` dpad-${direction}` : ""}${isEdgeTouchpad ? " edge-touchpad" : ""}${changed ? " modified" : ""}`}
                    style={
                      {
                        left: `${x}%`,
                        top: `${y}%`,
                        ...(span === undefined
                          ? null
                          : { "--dpad-span": `${span}%`, "--dpad-arm": `${arm}%` }),
                      } as CSSProperties
                    }
                    data-source={source}
                    aria-label={t(
                      isPickingTarget ? "remap.pickTargetButton" : "remap.selectButton",
                      { button: buttonLabel(source) },
                    )}
                    aria-pressed={
                      isPickingTarget ? selectedTarget === source : selectedSource === source
                    }
                    title={buttonLabel(source)}
                    onClick={() => handleHotspotClick(source)}
                    onPointerEnter={() => setHighlightedSource(source)}
                    onPointerLeave={() => setHighlightedSource(null)}
                    onFocus={() => setHighlightedSource(source)}
                    onBlur={() => setHighlightedSource(null)}
                  >
                    {hasHitArea ? (
                      <span className="controller-hotspot-hit-area" aria-hidden="true" />
                    ) : null}
                  </button>
                );
              })}
            </div>
            <p className="controller-artwork-credit">
              {t("remap.modelCredit")}{" "}
              <a
                href="https://github.com/daidr/dualsense-tester"
                target="_blank"
                rel="noopener noreferrer"
              >
                dualsense-tester
              </a>
            </p>
          </section>

          <aside
            className="remap-editor"
            aria-label={`${t("remap.sourceButton")}: ${buttonLabel(selectedSource)}`}
          >
            {editingLayer ? (
              <div className="remap-layer-settings">
                <div className="remap-layer-hold">
                  {holdSlots.map((current, slot) => {
                    const labelId = `remap-layer-hold-${slot}`;
                    const noneTakenBy = current === null ? null : holdTakenBy(holdWithChoice(slot, null));
                    return (
                      <label key={current ?? "add"}>
                        <span id={labelId}>{t("remap.layerHoldSlot", { number: slot + 1 })}</span>
                        <span className="select-shell">
                          <select
                            aria-labelledby={labelId}
                            value={current ?? ""}
                            disabled={!canEdit}
                            onChange={(event) =>
                              layerIndex !== null &&
                              bridge.setButtonLayerHold(
                                layerIndex,
                                holdWithChoice(slot, event.target.value === "" ? null : Number(event.target.value)),
                              )
                            }
                          >
                            <option value="" disabled={noneTakenBy !== null}>
                              {t("remap.layerHoldNone")}
                            </option>
                            {holdOptions
                              .filter((button) => button === current || !currentHold.includes(button))
                              .map((button) => {
                                const takenBy = button === current ? null : holdTakenBy(holdWithChoice(slot, button));
                                return (
                                  <option key={button} value={button} disabled={takenBy !== null}>
                                    {takenBy === null
                                      ? buttonLabel(button)
                                      : t("remap.layerHoldTakenOption", {
                                          button: buttonLabel(button),
                                          number: takenBy + 1,
                                        })}
                                  </option>
                                );
                              })}
                          </select>
                        </span>
                      </label>
                    );
                  })}
                </div>
                {currentHold.length === 0 && changedMappings.length > 0 ? (
                  <p className="remap-layer-warning">{t("remap.layerNoModifier")}</p>
                ) : null}
                {currentHold.some(
                  (button) => button === BUTTON_LEFT_FUNCTION_ID || button === BUTTON_RIGHT_FUNCTION_ID,
                ) ? (
                  <p className="remap-layer-warning">{t("remap.layerFunctionWarning")}</p>
                ) : null}
                {currentHold
                  .filter((button) => bridge.buttonRemap[button] !== button)
                  .map((button) => (
                    <p key={button} className="remap-layer-warning">
                      {t("remap.layerModifierBaseIgnored", { button: buttonLabel(button) })}
                    </p>
                  ))}
              </div>
            ) : null}

            <div className="mapping-flow" aria-label={t("remap.mappingPreview")}>
              <strong>{buttonLabel(selectedSource)}</strong>
              <ArrowRight size={18} aria-hidden="true" />
              <strong>
                {isModifierSelected ? t("remap.layerButton") : buttonLabel(effectiveTarget(selectedSource))}
              </strong>
            </div>

            <label className="field-label" htmlFor="remap-target">
              {t(editingLayer ? "remap.layerTargetButton" : "remap.targetButton")}
            </label>
            <div className="remap-target-field">
              <div className="select-shell">
                <select
                  id="remap-target"
                  value={selectedTarget}
                  disabled={!canEditSelected}
                  onChange={(event) => setTarget(selectedSource, Number(event.target.value))}
                >
                  {mouseTargetsAvailable ? (
                    <>
                      <optgroup label={t("remap.controllerTargets")}>
                        {targetButtons.map((target) => (
                          <option key={target} value={target}>
                            {targetOptionLabel(target)}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={t("remap.mouseTargets")}>
                        {MOUSE_TARGET_IDS.map((target) => (
                          <option key={target} value={target}>
                            {buttonLabel(target)}
                          </option>
                        ))}
                      </optgroup>
                    </>
                  ) : (
                    targetButtons.map((target) => (
                      <option key={target} value={target}>
                        {targetOptionLabel(target)}
                      </option>
                    ))
                  )}
                </select>
              </div>
              <Button
                type="button"
                variant={isPickingTarget ? "default" : "outline"}
                aria-pressed={isPickingTarget}
                disabled={!canEditSelected}
                onClick={() => setIsPickingTarget((current) => !current)}
              >
                <Crosshair size={16} />
                {t(isPickingTarget ? "remap.pickTargetCancel" : "remap.pickTarget")}
              </Button>
            </div>
            {isPickingTarget ? (
              <p className="remap-pick-hint">
                {t("remap.pickTargetHint", { button: buttonLabel(selectedSource) })}
              </p>
            ) : null}
            {isModifierSelected ? (
              <p className="remap-layer-hint">{t("remap.layerModifierSelected")}</p>
            ) : null}
            {usesTrigger ? <p className="remap-layer-hint">{t("remap.layerTriggerHint")}</p> : null}
            {isMouseTarget(selectedTarget) && mouseInterfaceMissing ? (
              <p className="remap-layer-hint">{t("remap.mouseReconnectHint")}</p>
            ) : null}

            <Button
              type="button"
              variant="outline"
              className="w-full"
              disabled={!canEditSelected || selectedTarget === selectedSource}
              onClick={() => setTarget(selectedSource, selectedSource)}
            >
              <RotateCcw size={16} />
              {t(editingLayer ? "remap.layerRestoreButton" : "remap.restoreButton")}
            </Button>

            <div className="mapping-list-section">
              <div className="mapping-list-heading">
                <h3>{t(editingLayer ? "remap.layerModifiedTitle" : "remap.modifiedTitle")}</h3>
                <span>{changedMappings.length}</span>
              </div>
              {changedMappings.length === 0 ? (
                <p className="empty-copy">{t(editingLayer ? "remap.layerNoChanges" : "remap.noChanges")}</p>
              ) : (
                <div className="mapping-list">
                  {changedMappings.map(({ source, target }) => (
                    <button key={source} type="button" onClick={() => selectSource(source)}>
                      <span>{buttonLabel(source)}</span>
                      <ArrowRight size={14} aria-hidden="true" />
                      <strong>{buttonLabel(target)}</strong>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </aside>
        </div>
      </CardContent>
    </Card>
  );
}
