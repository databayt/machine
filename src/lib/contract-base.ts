// The contract, part: departments, sub-departments and the default API base. contract.ts re-exports every name, so `@/lib/contract` is unchanged.

/** The eight departments, in menu order. */
export const DEPARTMENTS = [
  "tech",
  "business",
  "sales",
  "marketing",
  "video",
  "image",
  "support",
  "rnd",
] as const;
export type Department = (typeof DEPARTMENTS)[number];

/** Sub-departments: each sits under one of the eight (the first line). An issue carries `dept:<parent>` plus `sub:<name>`; a sub lead accepts that sub only. Source: kun departments/<parent>/pack.json → subs. */
export const SUBDEPARTMENTS = {
  social: "marketing",
  copywriting: "marketing",
  campaigns: "marketing",
  analytics: "marketing",
  translation: "marketing",
  relations: "marketing",
  voiceover: "video",
  vision: "business",
  coordination: "business",
} as const satisfies Record<string, Department>;
export type SubDepartment = keyof typeof SUBDEPARTMENTS;

export const API_BASE_DEFAULT = "https://kun.databayt.org";
