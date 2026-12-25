// Проверка пакетов агентов: node scripts/check-data.mjs
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "vite";

// Берём ту же валидацию, слияние и вердикты, что и интерфейс, чтобы правила не расходились.
const out = "node_modules/.qa-check";
await build({
  configFile: false,
  logLevel: "error",
  build: { ssr: true, outDir: out, emptyOutDir: true, rollupOptions: { input: { merge: "src/core/merge.ts", io: "src/core/io.ts", labels: "src/core/labels.ts" } } },
});
const { mergePacks, severityOf, pickSolution, hasSolution } = await import(pathToFileURL(`${out}/merge.js`).href);
const { validatePack } = await import(pathToFileURL(`${out}/io.js`).href);
const { verdictPhrase } = await import(pathToFileURL(`${out}/labels.js`).href);

const problems = [];
const packs = [];
for (const file of readdirSync("src/data/packs").filter((f) => f.endsWith(".json")).sort()) {
  try {
    const pack = JSON.parse(readFileSync(`src/data/packs/${file}`, "utf8"));
    const errors = validatePack(pack);
    problems.push(...errors.map((e) => `${file}: ${e}`));
    if (!errors.length) packs.push(pack);
  } catch (e) {
    problems.push(`${file}: ${e.message}`);
  }
}

const db = mergePacks(packs);
problems.push(...db.warnings);
const dev = db.developer;
const sev = (b) => severityOf(b, db.reviews, db.agents, dev);
const seal = (b) => { const m = dev.marks[b.id] ?? []; const s = sev(b).value; return m.includes("done") || m.includes("rejected") || m.includes("paused") || s === 0; };
const open = db.bugs.filter((b) => !seal(b));
const ids = db.bugs.map((b) => b.id);
if (new Set(ids).size !== ids.length) problems.push("повторяющиеся id багов");
for (const id of ids) if (!/^B-\d+$/.test(id)) console.log(`Примечание: id ${id} вне общей нумерации B-NN`);
const deep = open.filter((b) => (dev.marks[b.id] ?? []).includes("deep")).map((b) => b.id);

for (const agent of db.agents) {
  const mine = db.reviews.filter((r) => r.agentIndex === agent.index);
  const older = open.filter((b) => b.authorIndex < agent.index);
  const need = deep.length ? older.filter((b) => deep.includes(b.id)) : older;
  const missing = need.filter((b) => !mine.some((r) => r.bugId === b.id));
  if (missing.length) problems.push(`Агент №${agent.index}: нет отзыва по ${missing.map((b) => b.id).join(", ")}`);
  if (agent.index >= 2) {
    const noSev = mine.filter((r) => typeof r.sev !== "number").map((r) => r.bugId);
    if (noSev.length) problems.push(`Агент №${agent.index}: в отзывах нет критичности 0–4: ${noSev.join(", ")}`);
  }
  // Голосовать можно только за существующее решение: авторское (автор считает его годным) или своё решение другого рецензента.
  for (const v of db.solutionVotes.filter((x) => x.byAgent === agent.index)) {
    const bug = db.bugs.find((b) => b.id === v.bugId);
    if (!bug) continue;
    const sol = pickSolution(bug, db).all.find((s) => s.agent === v.ofAgent);
    if (!sol) problems.push(`Агент №${agent.index}: голос по ${v.bugId} за решение агента №${v.ofAgent}, которого нет`);
    if (v.ofAgent === agent.index) problems.push(`Агент №${agent.index}: голос за собственное решение (${v.bugId})`);
  }
  const own = mine.filter(hasSolution).map((r) => r.bugId);
  if (own.length) console.log(`Агент №${agent.index}: своё решение в ${own.length} отзывах (${own.join(", ")})`);
}
for (const a of db.alerts) if (!db.agents.some((x) => x.index === a.agent)) problems.push(`RED LINE ALERT от неизвестного агента №${a.agent}`);

let shotFiles = [];
try { shotFiles = readdirSync("src/data/screenshots"); } catch { /* нет папки */ }
for (const s of db.shots) if (!shotFiles.includes(s.file)) problems.push(`Скриншот ${s.file} (${s.bugId}) не найден в src/data/screenshots`);
for (const g of db.groups) for (const m of g.members) if (!db.bugs.some((b) => b.id === m)) problems.push(`Группа ${g.id}: нет бага ${m}`);

const cnt = (m) => db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes(m)).length;
console.log(`агентов ${db.agents.length}, багов ${db.bugs.length}, отзывов ${db.reviews.length}, тестов ${db.tests.length}, голосов ${db.solutionVotes.length}, алертов ${db.alerts.length}, скриншотов ${db.shots.length}, групп ${db.groups.length}`);
console.log(`открытых ${open.length} (🔬 ${deep.length}, 📝 ${cnt("recheck")}, пауза ${cnt("paused")}, ✔️ ${cnt("done")}, ❌ ${cnt("rejected")}, 0️⃣ ${db.bugs.filter((b) => sev(b).value === 0).length})`);
console.log("модели: " + db.agents.map((a) => `№${a.index} ${a.name ?? "—"} ${a.score ?? "—"}/10`).join("; "));
void verdictPhrase;
rmSync(out, { recursive: true, force: true });
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("OK");
