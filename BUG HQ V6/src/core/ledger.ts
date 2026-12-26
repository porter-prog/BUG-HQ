// Реестр data/ledger.json: отпечаток каждой записи агентов. Удаление или изменение записи = ошибка.
import { createHash } from "node:crypto";
import { canon, records } from "./merge.ts";
import type { Pack } from "./types.ts";

export type Ledger = Record<string, string>;

export function ledgerOf(packs: Pack[]): Ledger {
  const out: Ledger = {};
  for (const p of packs) for (const [k, v] of records(p)) if (!out[k]) out[k] = createHash("sha256").update(canon(v)).digest("hex").slice(0, 16);
  return out;
}

export function compareLedger(ledger: Ledger, current: Ledger) {
  return {
    removed: Object.keys(ledger).filter((k) => !current[k]),
    changed: Object.keys(ledger).filter((k) => current[k] && current[k] !== ledger[k]),
    added: Object.keys(current).filter((k) => !ledger[k]),
  };
}
