export const enrollmentCatalogLevelKeys = ['1', '2', '3', '4'] as const;
export type EnrollmentCatalogLevel = typeof enrollmentCatalogLevelKeys[number];

export function normalizeEnrollmentLevels(input: unknown): EnrollmentCatalogLevel[] | undefined {
  if (!Array.isArray(input) || input.length > enrollmentCatalogLevelKeys.length) return;
  const levels = enrollmentCatalogLevelKeys.filter(level => input.includes(level));
  return input.every(level => levels.includes(level)) ? levels : undefined;
}

export function readEnrollmentLevelFilter(params: URLSearchParams): EnrollmentCatalogLevel[] {
  return normalizeEnrollmentLevels(params.get('level')?.split(',')) ?? [];
}
