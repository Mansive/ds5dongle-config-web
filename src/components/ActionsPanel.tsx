import { Download, HardDrive, Power, RefreshCw, RotateCcw, Save } from "lucide-react";
import toast from "react-hot-toast";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { UseDs5BridgeResult } from "../hooks/useDs5Bridge";

interface ActionsPanelProps {
  bridge: UseDs5BridgeResult;
  isBusy: boolean;
}

export function ActionsPanel({ bridge, isBusy }: ActionsPanelProps) {
  const { t } = useTranslation();
  const hasUnsavedChanges =
    bridge.isDirty || bridge.isButtonRemapDirty || bridge.isButtonLayerDirty || bridge.areShortcutsDirty;

  const rebootToBootloader = async () => {
    const message = [
      t("actions.bootloaderConfirm"),
      hasUnsavedChanges ? t("actions.bootloaderUnsaved") : null,
    ]
      .filter(Boolean)
      .join("\n\n");
    if (!window.confirm(message)) {
      return;
    }
    if (await bridge.rebootToBootloader()) {
      toast.success(t("actions.bootloaderStarted"), { duration: 10_000 });
    }
  };

  return (
    <Card className="panel side-panel">
      <CardHeader className="p-0">
        <CardTitle className="panel-title">
          <Download size={18} />
          <h2>{t("actions.title")}</h2>
        </CardTitle>
      </CardHeader>

      <CardContent className="action-stack p-0">
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={bridge.readConfig}
          disabled={!bridge.isConnected || isBusy}
          title={t("actions.readTitle")}
        >
          <RefreshCw size={17} />
          {t("actions.read")}
        </Button>
        <Button
          type="button"
          className="w-full bg-blue-600 text-white hover:bg-blue-700"
          onClick={bridge.saveToFlash}
          disabled={!bridge.isConnected || isBusy || bridge.isDirty}
          title={bridge.isDirty ? t("actions.saveDirtyTitle") : t("actions.saveTitle")}
        >
          <Save size={17} />
          {t("actions.save")}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full"
          onClick={bridge.reconnectUsb}
          disabled={!bridge.isConnected || isBusy}
          title={t("actions.reconnectTitle")}
        >
          <Power size={17} />
          {t("actions.reconnect")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={bridge.resetToDefaults}
          disabled={!bridge.isConnected || isBusy || bridge.isDefaultConfig}
          title={t("actions.resetTitle")}
        >
          <RotateCcw size={17} />
          {t("actions.reset")}
        </Button>
        <Button
          type="button"
          variant="ghost"
          className="w-full"
          onClick={rebootToBootloader}
          disabled={!bridge.client || isBusy}
          title={t("actions.bootloaderTitle")}
        >
          <HardDrive size={17} />
          {t("actions.bootloader")}
        </Button>
      </CardContent>

      <CardContent className="p-0">
        <div className="state-box">
          <div className="label">{t("actions.state")}</div>
          <strong>{bridge.statusText}</strong>
          {bridge.issues.length > 0 && (
            <ul>
              {bridge.issues.map((issue) => (
                <li key={issue.field}>{t(`validation.${issue.field}`)}</li>
              ))}
            </ul>
          )}
          {bridge.needsUsbReconnect && <div className="state-warning">{t("actions.reconnectRequired")}</div>}
        </div>
      </CardContent>
    </Card>
  );
}
