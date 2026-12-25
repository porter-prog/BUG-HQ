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
const { mergePacks, severityOf } = await import(pathToFileURL(`${out}/merge.js`).href);
const { validatePack } = await import(pathToFileURL(`${out}/io.js`).href);
const { sealOf } = await import(pathToFileURL(`${out}/labels.js`).href);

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
const isOpen = (b) => !sealOf(dev.marks[b.id], sev(b).value).closed;
const open = db.bugs.filter(isOpen);
const deep = open.filter((b) => (dev.marks[b.id] ?? []).includes("deep")).map((b) => b.id);

// Каждый агент обязан оценить все открытые баги, найденные агентами с меньшим номером.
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
}
// Голоса и alert'ы не могут ссылаться на несуществующих агентов.
for (const v of db.solutionVotes) if (!db.agents.some((a) => a.index === v.byAgent)) problems.push(`Голос от неизвестного агента №${v.byAgent} (${v.bugId})`);
for (const a of db.alerts) {
  const closed = !isOpen(db.bugs.find((b) => b.id === a.bugId) ?? { id: "", mark: [] });
  if (closed) console.log(`Примечание: RED LINE ALERT по ${a.bugId} относится к закрытому багу (нормально: алерт — про принятый фикс).`);
}
// Скриншоты должны существовать.
let shotFiles = [];
try { shotFiles = readdirSync("src/data/screenshots"); } catch { /* нет папки */ }
for (const s of db.shots) if (!shotFiles.includes(s.file)) problems.push(`Скриншот ${s.file} (${s.bugId}) не найден в src/data/screenshots`);

const cnt = (m) => db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes(m)).length;
console.log(`агентов ${db.agents.length}, багов ${db.bugs.length}, отзывов ${db.reviews.length}, тестов ${db.tests.length}, голосов ${db.solutionVotes.length}, алертов ${db.alerts.length}, скриншотов ${db.shots.length}`);
console.log(`открытых ${open.length} (🔬 ${deep.length}, пауза ${cnt("paused")}, ✔️ ${cnt("done")}, ❌ ${cnt("rejected")}, 0️⃣ ${db.bugs.filter((b) => sev(b).value === 0).length})`);
const roster = db.agents.map((a) => `№${a.index} ${a.name ?? "—"} ${a.score ?? "—"}/10`).join("; ");
console.log("модели: " + roster);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("OK");
