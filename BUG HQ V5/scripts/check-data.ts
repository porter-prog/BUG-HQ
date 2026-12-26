// Проверка данных штаба. Запуск: node scripts/check-data.ts         (проверить)
//                              node scripts/check-data.ts --seal  (зафиксировать НОВЫЕ записи в реестре)
import fs from "node:fs";
import { compareLedger, ledgerOf, type Ledger } from "../src/core/ledger.ts";
import { applyPatch, emptyDev } from "../src/core/dev.ts";
import { BUG_ID, mergePacks, records } from "../src/core/merge.ts";
import { missingReviews } from "../src/core/rules.ts";
import { validatePack } from "../src/core/validate.ts";
import type { Flag, Pack } from "../src/core/types.ts";

const read = <T>(f: string, d: T): T => (fs.existsSync(f) ? (JSON.parse(fs.readFileSync(f, "utf8")) as T) : d);
const errors: string[] = [];
const notes: string[] = [];

const packs: Pack[] = [];
for (const name of fs.readdirSync("data/packs").sort()) {
  let p: Pack;
  try { p = read<Pack>(`data/packs/${name}`, null as never); } catch (e) { errors.push(`${name}: не JSON (${String(e)})`); continue; }
  const bad = validatePack(p);
  if (bad.length) errors.push(`${name}: ${bad.join("; ")}`);
  else if (name !== "developer.json") packs.push(p);
}
packs.sort((a, b) => (a.agent?.index ?? 0) - (b.agent?.index ?? 0));

const data = mergePacks(packs, read<{ flags: Flag[] }>("data/notes.json", { flags: [] }).flags);
errors.push(...data.warnings);

const seen = new Set<string>();
for (const p of packs) {
  const me = p.agent!.index;
  for (const [k] of records(p)) { if (seen.has(k)) errors.push(`дубликат записи ${k} (агент №${me})`); seen.add(k); }
  for (const b of p.bugs ?? []) if (!BUG_ID.test(b.id)) errors.push(`неверный номер бага ${b.id}: только B-NN`);
  for (const v of p.solutionVotes ?? []) if (v.byAgent !== me || v.ofAgent === me) errors.push(`агент №${me}: голос ${v.bugId} должен быть от своего имени и не за себя`);
  for (const r of p.reviews ?? []) if (data.bugs.find((b) => b.id === r.bugId)?.authorIndex === me) errors.push(`агент №${me}: отзыв на собственный баг ${r.bugId}`);
  for (const s of p.shots ?? []) if (!fs.existsSync(`public/screenshots/${s.file}`) && !s.dataUrl) errors.push(`нет файла public/screenshots/${s.file}`);
}

const aliases = read<Record<string, string>>("data/aliases.json", {});
const dev = applyPatch(emptyDev(), read<Pack>("data/packs/developer.json", { format: "sonic-qa-pack/1" }).developer ?? {}, aliases);
const ids = new Set(data.bugs.map((b) => b.id));
for (const id of [...Object.keys(dev.marks), ...Object.keys(dev.devSeverity), ...dev.comments.map((c) => c.bugId), ...dev.submitted, ...Object.keys(dev.solutions).map((k) => k.split("|")[0])])
  if (!ids.has(id)) errors.push(`developer.json ссылается на несуществующий баг ${id}`);

const ledger = read<Ledger>("data/ledger.json", {});
const current = ledgerOf(packs);
const diff = compareLedger(ledger, current);
errors.push(...diff.removed.map((k) => `УДАЛЕНА запись ${k} — верните её (git)`), ...diff.changed.map((k) => `ИЗМЕНЕНА запись ${k} — верните оригинал, своё мнение пишите новым отзывом`));

if (process.argv.includes("--seal") && !errors.length) {
  fs.writeFileSync("data/ledger.json", JSON.stringify({ ...ledger, ...Object.fromEntries(diff.added.map((k) => [k, current[k]])) }, null, 1) + "\n");
  notes.push(`В реестр добавлено записей: ${diff.added.length}`);
} else if (diff.added.length) errors.push(`${diff.added.length} новых записей не в реестре: выполните node scripts/check-data.ts --seal`);

for (const a of data.agents) {
  const miss = missingReviews({ ...data, dev }, a.index);
  if (miss.length) notes.push(`Агент №${a.index} не оценил открытые баги: ${miss.join(", ")}`);
}
console.log(`Агентов: ${data.agents.length} · багов: ${data.bugs.length} · отзывов: ${data.reviews.length} · голосов: ${data.solutionVotes.length} · тестов: ${data.tests.length} · скриншотов: ${data.shots.length}`);
for (const n of notes) console.log("ℹ " + n);
if (errors.length) {
  console.error("\nОШИБКИ:\n" + errors.map((e) => "  ✖ " + e).join("\n"));
  process.exit(1);
}
console.log("✔ Данные целы");
