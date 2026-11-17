import { ChevronDown } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { TouchpadMouseMode } from "../../protocol/config";
import { ConfigHelpButton } from "./ConfigHelpButton";

interface TouchpadMouseControlProps {
  label: string;
  value: TouchpadMouseMode;
  helpContent?: string;
  disabled?: boolean;
  onChange: (value: TouchpadMouseMode) => void;
}

export function TouchpadMouseControl({
  label,
  value,
  helpContent,
  disabled = false,
  onChange,
}: TouchpadMouseControlProps) {
  const { t } = useTranslation();

  return (
    <div className="control-row toggle-row audio-device-select-row" aria-disabled={disabled}>
      <span className="control-label">
        <strong>{label}</strong>
        {helpContent && <ConfigHelpButton title={label} content={helpContent} />}
      </span>
      <span className="audio-device-select-wrapper touchpad-mouse-select-wrapper">
        <select
          className="audio-device-select touchpad-mouse-select"
          value={String(value)}
          disabled={disabled}
          aria-label={label}
          onChange={(event) => onChange(Number(event.target.value) as TouchpadMouseMode)}
        >
          <option value="0">{t("config.touchpadMouseOptions.off")}</option>
          <option value="1">{t("config.touchpadMouseOptions.on")}</option>
          <option value="2">{t("config.touchpadMouseOptions.hideTouch")}</option>
        </select>
        <ChevronDown className="audio-device-select-chevron" size={14} aria-hidden="true" />
      </span>
    </div>
  );
}
