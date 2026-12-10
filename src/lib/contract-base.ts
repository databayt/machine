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

export const API_BASE_DEFAULT = "https://kun.databayt.org";
