import { parseEnrollmentCourseIntroduction } from "../src/utils/enrollmentCourseIntroduction.ts";
import {
  publicCourseLevels,
  type PublicCourse,
} from "../src/utils/publicDiscovery.ts";
export type PublicReader = {
  query: (sql: string, params?: unknown[]) => Promise<{ rows: any[] }>;
};
/** Deliberate whitelist: no internal prices, course configuration, account or customer fields. */
export async function readPublicCourses(
  db: PublicReader,
): Promise<PublicCourse[]> {
  const { rows } = await db.query(
    "SELECT value FROM crm_courses WHERE JSON_EXTRACT(value,'$.active')=true ORDER BY id",
  );
  const courses = new Map<string, PublicCourse>();
  for (const { value } of rows) {
    const data = typeof value === "string" ? JSON.parse(value) : value;
    const level = publicCourseLevels.find(
      (level) => data?.teaching?.level === "HSK " + level,
    );
    if (!level || courses.has(level) || !data.teaching.introduction) continue;
    const introduction = parseEnrollmentCourseIntroduction(
      data.teaching.introduction,
    );
    if (Object.keys(introduction).length)
      courses.set(level, { level, introduction });
  }
  return publicCourseLevels.flatMap((level) =>
    courses.has(level) ? [courses.get(level)!] : [],
  );
}
