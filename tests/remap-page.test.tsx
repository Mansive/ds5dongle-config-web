import { expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { createInstance } from "i18next";
import { I18nextProvider } from "react-i18next";
import { RemapPage } from "../src/components/remap/RemapPage";
import { resources } from "../src/i18n/locales";
import {
  BUTTON_LEFT_PADDLE_ID,
  BUTTON_RIGHT_PADDLE_ID,
  DEFAULT_BUTTON_REMAP,
  createDefaultButtonLayers,
} from "../src/protocol/buttons";
import type { UseDs5BridgeResult } from "../src/hooks/useDs5Bridge";

async function render(language: string, holds: number[][]) {
  const i18n = createInstance();
  await i18n.init({ resources, lng: language, fallbackLng: false });
  const buttonLayers = createDefaultButtonLayers();
  holds.forEach((hold, index) => {
    buttonLayers[index].hold = hold;
  });
  const bridge = {
    buttonLayerSupported: true,
    buttonLayers,
    buttonRemap: [...DEFAULT_BUTTON_REMAP],
    operation: null,
    isConnected: true,
    client: {},
    config: null,
    controllerModel: "dualsense-edge",
    isButtonRemapDirty: false,
    isButtonLayerDirty: true,
  } as unknown as UseDs5BridgeResult;
  const html = renderToStaticMarkup(
    <I18nextProvider i18n={i18n}><RemapPage bridge={bridge} /></I18nextProvider>,
  );
  return { html, i18n };
}

const SAVE_DISABLED = /<button[^>]*disabled=""[^>]*><svg[^>]*class="[^"]*lucide-save/;

for (const language of ["en", "zh", "fr", "ru"]) {
  test(`${language}: two layers with the same hold set block Save and say why`, async () => {
    const { html, i18n } = await render(language, [[BUTTON_LEFT_PADDLE_ID], [BUTTON_RIGHT_PADDLE_ID], [BUTTON_LEFT_PADDLE_ID]]);
    const warning = i18n.t("remap.layerHoldDuplicate", { first: 1, second: 3 });
    expect(warning).not.toContain("remap.");
    expect(html).toContain(warning);
    expect(html).toMatch(SAVE_DISABLED);
    // Layers 1 and 3 are marked, layer 2 is not.
    expect(html.match(/remap-tab-conflict/g)?.length).toBe(2);
  });

  test(`${language}: distinct hold sets save normally`, async () => {
    const { html, i18n } = await render(language, [
      [BUTTON_LEFT_PADDLE_ID],
      [BUTTON_RIGHT_PADDLE_ID],
      [BUTTON_LEFT_PADDLE_ID, BUTTON_RIGHT_PADDLE_ID],
    ]);
    expect(html).not.toContain(i18n.t("remap.layerHoldDuplicate", { first: 1, second: 3 }));
    expect(html).not.toMatch(SAVE_DISABLED);
    expect(html).not.toContain("remap-tab-conflict");
  });
}
