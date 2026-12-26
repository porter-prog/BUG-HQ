// Проверка целостности данных штаба.  node scripts/check-data.ts [--seal]
// --seal добавляет в data/ledger.json отпечатки НОВЫХ записей (удалённые/изменённые не принимает).
import fs from "node:fs";
import { applyPatch, emptyDev } from "../src/core/dev.ts";
import { compareLedger, ledgerOf, type Ledger } from "../src/core/ledger.ts";
import { mergePacks } from "../src/core/merge.ts";
import { closedReason, missingReviews, testBug } from "../src/core/rules.ts";
import { validatePack } from "../src/core/validate.ts";
import type { Flag, Pack } from "../src/core/types.ts";

const read = <T>(f: string): T => JSON.parse(fs.readFileSync(f, "utf8")) as T;
const errors: string[] = [];
const packs: Pack[] = [];
for (const name of fs.readdirSync("data/packs").filter((n) => n.endsWith(".json")).sort()) {
  let p: Pack;
  try { p = read<Pack>(`data/packs/${name}`); } catch { errors.push(`data/packs/${name}: синтаксическая ошибка JSON`); continue; }
  const e = validatePack(p);
  if (e.length) errors.push(`data/packs/${name}: ${e.join("; ")}`);
  else if (/^agent-\d+\.json$/.test(name)) packs.push(p);
  else if (name !== "developer.json") errors.push(`data/packs/${name}: имя должно быть agent-NN.json`);
}
packs.sort((a, b) => (a.agent?.index ?? 0) - (b.agent?.index ?? 0));

const data = mergePacks(packs, read<{ flags: Flag[] }>("data/notes.json").flags);
errors.push(...data.warnings);
for (const s of data.shots) if (!s.dataUrl && !fs.existsSync(`public/screenshots/${s.file}`)) errors.push(`ПОТЕРЯН скриншот public/screenshots/${s.file} (${s.bugId}, агент №${s.agent})`);
for (const f of ["public/hero.jpg", "data/aliases.json", "data/packs/developer.json"]) if (!fs.existsSync(f)) errors.push(`ПОТЕРЯН файл ${f}`);
for (const v of data.solutionVotes) {
  const bug = data.bugs.find((b) => b.id === v.bugId);
  if (bug && bug.authorIndex !== v.ofAgent && !data.reviews.some((r) => r.bugId === v.bugId && r.agentIndex === v.ofAgent && r.detail) && !data.solutions.some((s) => s.bugId === v.bugId && s.agentIndex === v.ofAgent))
    errors.push(`Голос №${v.byAgent} за несуществующее решение №${v.ofAgent} по ${v.bugId}`);
}

for (const t of data.tests) if (t.bug && !data.bugs.some((b) => b.id === testBug(data, t))) errors.push(`Тест №${t.agentIndex}·${t.id} ссылается на неизвестный баг ${t.bug}`);

const ledger = read<Ledger>("data/ledger.json");
const current = ledgerOf(packs);
const diff = compareLedger(ledger, current);
errors.push(...diff.removed.map((k) => `УДАЛЕНА запись: ${k}`), ...diff.changed.map((k) => `ИЗМЕНЕНА запись: ${k}`));
const seal = process.argv.includes("--seal");

const dev = applyPatch(emptyDev(), read<Pack>("data/packs/developer.json").developer ?? {}, read("data/aliases.json"), data.agents.at(-1)?.index ?? 0);
const db = { ...data, dev };
const open = data.bugs.filter((b) => !closedReason(db, b));
console.log(`Багов ${data.bugs.length} (открыто ${open.length}), отзывов ${data.reviews.length}, голосов ${data.solutionVotes.length}, тестов ${data.tests.length}, скриншотов ${data.shots.length}`);
for (const a of data.agents) {
  const miss = missingReviews(db, a.index);
  if (miss.length) console.log(`  №${a.index}: не оценил ${miss.join(", ")}`);
}

if (errors.length) {
  console.error(`\n✖ Ошибки (${errors.length}):\n` + errors.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
if (seal && diff.added.length) {
  fs.writeFileSync("data/ledger.json", JSON.stringify({ ...ledger, ...Object.fromEntries(diff.added.map((k) => [k, current[k]])) }, null, 1) + "\n");
  console.log(`Запечатано новых записей: ${diff.added.length}`);
} else if (diff.added.length) console.log(`Не запечатано новых записей: ${diff.added.length} (запустите с --seal)`);
console.log("✔ Данные целы");
