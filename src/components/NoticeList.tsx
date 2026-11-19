import { AlertCircle } from "lucide-react";
import { useTranslation } from "react-i18next";

interface NoticeListProps {
  supported: boolean;
  firmwareTooOld: boolean;
}

export function NoticeList({ supported, firmwareTooOld }: NoticeListProps) {
  const { t } = useTranslation();

  return (
    <>
      {!supported && (
        <div className="notice warning">
          <AlertCircle size={18} />
          <span>{t("notice.webHidUnsupported")}</span>
        </div>
      )}
      {firmwareTooOld && (
        <div className="notice warning" role="alert">
          <AlertCircle size={18} />
          <span>{t("notice.firmwareTooOld")}</span>
        </div>
      )}
    </>
  );
}
