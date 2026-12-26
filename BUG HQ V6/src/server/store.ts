// Сервер: пакеты из data/ (файлы) + импортированные (БД) + состояние разработчика (БД).
import fs from "node:fs";
import path from "node:path";
import { asc, eq } from "drizzle-orm";
import { db } from "@/db";
import { devHistory, devState, importedPacks } from "@/db/schema";
import { applyOp, applyPatch, diffDev, emptyDev } from "@/core/dev";
import { compareLedger, ledgerOf, type Ledger } from "@/core/ledger";
import { mergePacks, preparePacks } from "@/core/merge";
import { parsePacks, validatePack } from "@/core/validate";
import type { DevOp, DevState, Flag, Pack, Snapshot } from "@/core/types";

const root = () => path.join(process.cwd(), "data");
const json = <T>(file: string, fallback: T): T => {
  try { return JSON.parse(fs.readFileSync(path.join(root(), file), "utf8")) as T; } catch { return fallback; }
};

function filePacks() {
  const packs: Pack[] = [];
  const errors: string[] = [];
  for (const name of fs.readdirSync(path.join(root(), "packs")).filter((n) => /^agent-.*\.json$/.test(n)).sort()) {
    const p = json<unknown>(`packs/${name}`, null);
    const e = validatePack(p);
    if (e.length) errors.push(`data/packs/${name} не загружен: ${e.slice(0, 3).join("; ")}`);
    else packs.push(p as Pack);
  }
  return { packs: packs.sort((a, b) => (a.agent?.index ?? 0) - (b.agent?.index ?? 0)), errors };
}
const aliases = () => json<Record<string, string>>("aliases.json", {});
const flags = () => json<{ flags: Flag[] }>("notes.json", { flags: [] }).flags;
const lastAgentOf = (packs: Pack[]) => Math.max(0, ...packs.map((p) => p.agent?.index ?? 0));
const seedDev = () => applyPatch(emptyDev(), json<Pack>("packs/developer.json", { format: "sonic-qa-pack/1" }).developer ?? {}, aliases(), lastAgentOf(filePacks().packs));

type Tx = Pick<typeof db, "select" | "insert" | "update">;

/** Читает строку состояния; при первом запуске наполняет из data/packs/developer.json */
async function devRow(tx: Tx, lock = false) {
  const q = tx.select().from(devState).where(eq(devState.id, 1));
  let [row] = lock ? await q.for("update") : await q;
  if (!row) {
    const seed = seedDev();
    await tx.insert(devState).values({ id: 1, data: { state: seed, exported: seed } }).onConflictDoNothing();
    const again = tx.select().from(devState).where(eq(devState.id, 1));
    [row] = lock ? await again.for("update") : await again;
  }
  return row.data;
}

async function allPacks(tx: Tx) {
  const files = filePacks();
  const imported = (await tx.select().from(importedPacks).orderBy(asc(importedPacks.id))).map((r) => r.payload);
  return { files, imported, packs: [...files.packs, ...imported] };
}

export async function snapshot(): Promise<Snapshot> {
  const { files, imported, packs } = await allPacks(db);
  const row = await devRow(db);
  const data = mergePacks(packs, flags());
  const diff = compareLedger(json<Ledger>("ledger.json", {}), ledgerOf(files.packs));
  const integrity = [...files.errors,
    ...diff.removed.map((k) => `УДАЛЕНА запись из data/packs: ${k}`),
    ...diff.changed.map((k) => `ИЗМЕНЕНА запись в data/packs: ${k}`)];
  const suitesDir = path.join(root(), "suites");
  const suites = fs.readdirSync(suitesDir).sort().flatMap((agent) => fs.readdirSync(path.join(suitesDir, agent)).sort().map((file) => ({ agent, file })));
  return { data, dev: row.state, exported: row.exported, canUndoExport: !!row.previous, integrity, suites, importedPacks: imported.length };
}

export async function runOps(ops: DevOp[]) {
  await db.transaction(async (tx) => {
    const row = await devRow(tx, true);
    const { packs } = await allPacks(tx);
    const lastAgent = lastAgentOf(packs);
    let { state, exported, previous } = row;
    for (const op of ops) {
      if (op.type === "markExported") { previous = exported; exported = state; }
      else if (op.type === "undoExported") { if (previous) { exported = previous; previous = undefined; } }
      else state = applyOp(state, op, lastAgent);
    }
    await tx.update(devState).set({ data: { state, exported, previous }, updatedAt: new Date() }).where(eq(devState.id, 1));
    await tx.insert(devHistory).values({ entry: { ops, change: diffDev(row.state, state) } });
  });
  return snapshot();
}

export interface ImportResult { ok: boolean; applied: boolean; errors: string[]; lines: string[] }

export async function importText(text: string, dryRun: boolean): Promise<ImportResult> {
  const { packs: incoming, errors } = parsePacks(text);
  if (errors.length || !incoming.length) return { ok: false, applied: false, errors: errors.length ? errors : ["пакетов не найдено"], lines: [] };
  const lines: string[] = [];
  await db.transaction(async (tx) => {
    const row = await devRow(tx, true); // блокировка: параллельные импорты идут по очереди
    const { packs } = await allPacks(tx);
    const res = preparePacks(incoming, mergePacks(packs, flags()), packs, aliases(), row.state.agents);
    lines.push(...res.lines);
    for (const p of res.packs) {
      packs.push(p);
      if (!dryRun) await tx.insert(importedPacks).values({ payload: p });
    }
    // Полученные данные разработчика кладутся и в точку отсчёта: «экспорт изменённого» их не повторяет
    let { state, exported } = row;
    for (const d of res.developer) {
      const next = applyPatch(state, d.patch, d.aliases, lastAgentOf(packs));
      const changed = Object.keys(diffDev(state, next));
      lines.push(changed.length ? `Данные разработчика: изменятся ${changed.join(", ")}` : "Данные разработчика: без изменений");
      state = next;
      exported = applyPatch(exported, d.patch, d.aliases, lastAgentOf(packs));
    }
    if (!dryRun) {
      await tx.update(devState).set({ data: { ...row, state, exported }, updatedAt: new Date() }).where(eq(devState.id, 1));
      await tx.insert(devHistory).values({ entry: { import: lines, change: diffDev(row.state, state) } });
    }
  });
  if (!lines.length) lines.push("Новых данных нет — всё уже есть в штабе");
  return { ok: true, applied: !dryRun, errors: [], lines };
}

export async function importedList(): Promise<Pack[]> {
  return (await db.select().from(importedPacks).orderBy(asc(importedPacks.id))).map((r) => r.payload);
}
