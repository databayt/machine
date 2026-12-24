// queue — the IPC to sales' five queue commands. Outside the app each one rejects.
import { invoke, isTauri } from "@tauri-apps/api/core"

import type { EmailQueue, EmailQueueRow } from "../sales/email-queue-types"

function ask<T>(command: string, args?: Record<string, unknown>): Promise<T> {
  if (!isTauri()) return Promise.reject(new Error("not in the machine app"))
  return invoke<T>(`plugin:sales|${command}`, args)
}

export const emailQueue = (): Promise<EmailQueue> => ask<EmailQueue>("sales_email_queue")

export const emailSave = (id: string, subject: string, body: string): Promise<EmailQueueRow> => ask<EmailQueueRow>("sales_email_save", { id, subject, body })

export type Move = "hold" | "release" | "top"

export const emailMove = (move: Move, id: string): Promise<EmailQueueRow> => ask<EmailQueueRow>(`sales_email_${move}`, { id })
