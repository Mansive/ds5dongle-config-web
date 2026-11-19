import { AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface NoticeListProps {
  supported: boolean;
  firmwareErrorText: string | null;
}

export function NoticeList({ supported, firmwareErrorText }: NoticeListProps) {
  const { t } = useTranslation();

  return (
    <>
      {!supported && (
        <div className="notice warning">
          <AlertCircle size={18} />
          <span>{t("notice.webHidUnsupported")}</span>
        </div>
      )}
      {firmwareErrorText && (
        <div className="notice warning" role="alert">
          <AlertCircle size={18} />
          <span className="notice-lines">{firmwareErrorText}</span>
        </div>
      )}
    </>
  );
}
