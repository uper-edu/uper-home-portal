import { Link } from "react-router-dom";
import { ChevronRight } from "lucide-react";
import type { MouseEventHandler } from "react";
import type { PublicEnrollmentAppointment } from "../services/enrollmentClassDetails";
import { EnrollmentClassName } from "./EnrollmentClassName";
import { EnrollmentTeacherLabel } from "./EnrollmentTeacherLabel";
import { EnrollmentPriceSaving } from "./EnrollmentRecordLayout";
import {
  enrollmentCopy,
  enrollmentPrivateLessonTitle,
  enrollmentFixedLessonDuration,
} from "../utils/enrollmentCatalog";
import { formatCurrency } from "../utils/currency";
export function EnrollmentAppointmentPreview({
  item,
  language,
  to,
  navigationState: chatReturnState,
  onNavigate: onClick,
}: {
  item: PublicEnrollmentAppointment;
  language: "id" | "en" | "zh";
  to: string;
  navigationState?: unknown;
  onNavigate?: MouseEventHandler<HTMLAnchorElement>;
}) {
  const t = (zh: string, en: string, id: string) =>
    enrollmentCopy(language, [zh, en, id]);
  return (
    <article className="enrollment-class-card enrollment-appointment-card">
      <Link
        className="enrollment-card-heading"
        id={`appointment:${item.id}`}
        to={to}
        state={chatReturnState}
        onClick={onClick}
      >
        <div className="enrollment-card-identity">
          <h2>
            <EnrollmentClassName
              title={enrollmentPrivateLessonTitle(item.level, language)}
            />
          </h2>
          {item.teacherType === "foreign" && (
            <EnrollmentTeacherLabel
              teacherType={item.teacherType}
              language={language}
            />
          )}
        </div>
        <ChevronRight size={15} aria-hidden="true" />
      </Link>
      <p className="enrollment-schedule">
        {t(
          "时间与顾问确认",
          "Schedule with an advisor",
          "Atur jadwal dengan konsultan",
        )}
      </p>
      <p>
        {enrollmentFixedLessonDuration(item.lessons, item.minutes, language)}
      </p>
      <div className="enrollment-class-bottom">
        <div className="enrollment-prices">
          <strong>{formatCurrency(item.price * item.lessons, language)}</strong>
          {item.standardPrice > item.price && (
            <div className="enrollment-class-saving">
              <del className="enrollment-reference-price">
                <span className="sr-only">
                  {enrollmentCopy(language, [
                    "标准价",
                    "Standard price",
                    "Harga standar",
                  ])}{" "}
                </span>
                {formatCurrency(item.standardPrice * item.lessons, language)}
              </del>
              <EnrollmentPriceSaving
                amount={item.price * item.lessons}
                standardPrice={item.standardPrice * item.lessons}
                language={language}
              />
            </div>
          )}
        </div>
        <Link
          className="enrollment-primary"
          to={to}
          state={chatReturnState}
          onClick={onClick}
        >
          {t("查看课程", "View course", "Lihat kursus")}
        </Link>
      </div>
    </article>
  );
}
