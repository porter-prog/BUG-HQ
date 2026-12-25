// Проверка пакетов агентов: node scripts/check-data.mjs
import { readFileSync, readdirSync, rmSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { build } from "vite";

// Берём ту же валидацию и слияние, что и интерфейс, чтобы правила не расходились.
const out = "node_modules/.qa-check";
await build({
  configFile: false,
  logLevel: "error",
  build: { ssr: true, outDir: out, emptyOutDir: true, rollupOptions: { input: { merge: "src/core/merge.ts", io: "src/core/io.ts" } } },
});
const load = (name) => import(pathToFileURL(`${out}/${name}.js`).href);
const { mergePacks } = await load("merge");
const { validatePack } = await load("io");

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
const marks = db.developer.marks;
const deep = db.bugs.filter((b) => marks[b.id] === "deep").map((b) => b.id);
// Каждый агент обязан оценить все открытые баги, найденные агентами с меньшим номером.
for (const agent of db.agents) {
  const missing = db.bugs
    .filter((b) => b.authorIndex < agent.index && !["done", "rejected", "paused"].includes(marks[b.id]) && (!deep.length || deep.includes(b.id)))
    .filter((b) => !db.reviews.some((r) => r.agentIndex === agent.index && r.bugId === b.id));
  if (missing.length) problems.push(`Агент №${agent.index}: нет отзыва по ${missing.map((b) => b.id).join(", ")}`);
}

rmSync(out, { recursive: true, force: true });
console.log(`агентов ${db.agents.length}, багов ${db.bugs.length}, отзывов ${db.reviews.length}, тестов ${db.tests.length}`);
if (problems.length) {
  console.error(problems.join("\n"));
  process.exit(1);
}
console.log("OK");
