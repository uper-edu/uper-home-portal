import { createContext, useContext } from "react";
import type { PublicCourse } from "./publicDiscovery";
import type { PublicEnrollmentClass } from "./enrollmentCatalog";
import type { PublicEnrollmentAppointment } from "../services/enrollmentClassDetails";
import type { PublicHomeContent } from "./publicHomeContent";
export type PublicDiscoveryData = {
  path: string;
  lang: "id" | "en" | "zh";
  courses: PublicCourse[];
  home?: PublicHomeContent;
  classes?: PublicEnrollmentClass[];
  appointments?: PublicEnrollmentAppointment[];
  unavailable?: boolean;
  notFound?: boolean;
};
export const PublicDiscoveryContext = createContext<
  PublicDiscoveryData | undefined
>(undefined);
export const usePublicDiscovery = () => useContext(PublicDiscoveryContext);
export function readPublicDiscoveryDocument(): PublicDiscoveryData | undefined {
  if (typeof document === "undefined") return;
  try {
    const item = JSON.parse(
      document.getElementById("uper-public-data")?.textContent || "null",
    );
    return item &&
      typeof item.path === "string" &&
      ["id", "en", "zh"].includes(item.lang) &&
      Array.isArray(item.courses)
      ? item
      : undefined;
  } catch {
    return;
  }
}
