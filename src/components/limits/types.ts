// limits — what `plugin:limits|limits` answers (mirrors queries.rs).
export interface LimitWindow {
  /** 0 to 100. */
  used_percentage: number
  /** Unix seconds; absent when the statusline did not know it. */
  resets_at?: number | null
}

export interface Limits {
  /** Unix seconds: when the statusline wrote the file. */
  updated_at: number
  five_hour?: LimitWindow | null
  seven_day?: LimitWindow | null
}
