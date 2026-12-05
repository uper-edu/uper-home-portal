import { useEffect, useState } from "react";
export function CrmOperationalIssues({ lang, isLight = true }: any) {
  const [issues, setIssues] = useState<{
    configuration:number;
    failed: number;
    review: number;
  } | null>({ configuration:0,failed: 0, review: 0 });
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        const response=await fetch('/api/crm/notification-issues');
        if(!response.ok)throw Error();
        const report=await response.json();
        if(active)setIssues({configuration:report.configuration.length,failed:report.failed,review:report.unknown});
      } catch {
        if (active) setIssues(null);
      }
    };
    load();
    const timer = setInterval(load, 10000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, []);
  const t = (en: string, id: string, zh: string) =>
    lang === "zh" ? zh : lang === "id" ? id : en;
  if (issues && issues.configuration===0&&issues.failed === 0 && issues.review === 0) return null;
  const failed = Boolean(issues?.failed);
  return (
    <p
      role={failed ? "alert" : "status"}
      className="crm-operation-status"
      data-theme={isLight ? "light" : "dark"}
      data-tone={failed ? "failed" : "review"}
    >
      {issues ? (
        <>
          {t('Configuration issues','Masalah konfigurasi','通知配置问题')} {issues.configuration} ·{' '}
          {t("Failures today", "Gagal hari ini", "当日明确失败")}{" "}
          {issues.failed} ·{" "}
          {t("Outcome unknown", "Hasil tidak diketahui", "结果待核实")}{" "}
          {issues.review}.{" "}
          {t(
            "Review Troubleshooting in Sales Operations.",
            "Tinjau Penelusuran masalah di Operasional Penjualan.",
            "请在销售运营的异常排查中核对。",
          )}
        </>
      ) : (
        t(
          "Notification status unavailable; refresh to retry.",
          "Status notifikasi tidak tersedia; segarkan untuk mencoba lagi.",
          "通知状态暂不可查询，请刷新重试。",
        )
      )}
    </p>
  );
}
