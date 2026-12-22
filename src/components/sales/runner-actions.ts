// sales — the TS face of runner_cmd.rs: this computer's own sending of school emails.
import { invoke } from "@tauri-apps/api/core"

import type { SalesRunner } from "./runner-types"

export const salesRunner = (): Promise<SalesRunner> => invoke<SalesRunner>("plugin:sales|sales_runner")

export const salesRunnerSet = (on: boolean): Promise<SalesRunner> => invoke<SalesRunner>("plugin:sales|sales_runner_set", { on })
