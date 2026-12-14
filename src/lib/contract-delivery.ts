/**
 * `GET /api/machine/delivery` — per databayt repo, whether `main` is green or red and a few delivery numbers over the
 * last `windowDays` days. Read only; the Rust `delivery` feature mirrors these shapes with serde (camelCase), so a
 * change to one side needs the other. Unknown fields are ignored on the machine's side.
 */
export type FlowKind = "main-only" | "pull-request";
export type MainState = "green" | "red" | "running" | "none";

export interface DeliveryReport {
  generatedAt: string; // ISO 8601
  windowDays: number; // 30
  repos: RepoDelivery[];
}

export interface RepoDelivery {
  repo: string;
  flow: FlowKind;
  main: MainVerdict;
  pulls: PullStats;
  dora: Dora | null;
  error: string | null;
}

export interface MainVerdict {
  workflow: string | null;
  state: MainState;
  since: string | null; // ISO
  url: string | null;
  runs: number;
  passed: number;
  passRate: number | null; // 0..1
  hoursRed: number;
}

export interface PullStats {
  merged: number;
  medianLines: number | null;
  over400: number | null; // 0..1
  medianOpenToMergeMinutes: number | null;
  open: number;
  oldestOpenHours: number | null;
  tiers: { ship: number; show: number; ask: number; none: number };
}

export interface Dora {
  source: "deployments" | "releases";
  deployments: number;
  perWeek: number;
  leadTimeHoursMedian: number | null;
  changeFailRate: number | null;
  recoveryHoursMedian: number | null;
  reworkRate: number | null;
}
