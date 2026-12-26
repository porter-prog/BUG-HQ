// Самотест правил штаба: если он падает, изменение в src/core нарушило требования DESIGN.md.
//   node scripts/selftest.ts
import assert from "node:assert/strict";
import { applyOp, applyPatch, diffDev, emptyDev } from "../src/core/dev.ts";
import { buildExport, PARTS } from "../src/core/exchange.ts";
import { bugIssue, developerReport } from "../src/core/issue.ts";
import { mergePacks, preparePacks } from "../src/core/merge.ts";
import { closedReason, finalSolution, isRedLine, severityOf, solutionsOf } from "../src/core/rules.ts";
import { parsePacks } from "../src/core/validate.ts";
import type { Bug, Db, DevState, Pack, Review } from "../src/core/types.ts";

const bug = (id: string, title = id): Bug => ({ id, severity: "med", category: "ui", verify: ["code"], title, summary: "s", files: ["a.ts:1"], steps: ["1"], expected: "e", actual: "a", cause: "c", fix: "fix-author", after: "code-author" });
const rev = (bugId: string, over: Partial<Review> = {}): Review => ({ bugId, exists: "yes", fix: "ok", sev: 2, text: "t", ...over });
const pack = (index: number, over: Partial<Pack> = {}): Pack => ({ format: "sonic-qa-pack/1", agent: { index, name: `m${index}`, score: 5 }, ...over });
const base: Pack[] = [
  pack(1, { bugs: [bug("B-01", "один"), bug("B-02", "два")] }),
  pack(2, { reviews: [rev("B-01", { fix: "alt", detail: { fix: "fix-two", after: "code-two" } }), rev("B-02")] }),
  pack(3, { reviews: [rev("B-01", { fix: "alt" })], solutionVotes: [{ bugId: "B-01", ofAgent: 2, byAgent: 3, value: 1 }] }),
];
const make = (dev: DevState = emptyDev(), packs = base): Db => ({ ...mergePacks(packs), dev });
const one = (db: Db, id = "B-01") => db.bugs.find((b) => b.id === id)!;
let n = 0;
const test = (name: string, fn: () => void) => { fn(); n++; console.log("  ✔", name); };

test("решение автора имеет 👍1, согласие +1, несогласие −1", () => {
  const db = make(emptyDev(), [base[0]]);
  assert.equal(solutionsOf(db, one(db))[0].score, 1);
  assert.equal(solutionsOf(make(), one(make()))[0].score, -1);
});
test("самое залайканное решение заменяет решение в карточке и в issue", () => {
  const db = make();
  assert.equal(finalSolution(db, one(db))!.agent, 2);
  const text = bugIssue(db, one(db));
  assert.match(text, /fix-two/);
  assert.doesNotMatch(text, /fix-author|code-author|👍/);
  assert.match(text, /\*\*Вердикт 2 агентов:\*\* ✅/);
});
test("решение разработчика сильнее голосов", () => {
  const db = make(applyOp(emptyDev(), { type: "solution", bugId: "B-01", agent: 2, value: "reject" }, 3));
  assert.equal(finalSolution(db, one(db))!.agent, 1);
});
test("✔️ ❌ ⏸️ и «Уже на GitHub» закрывают, 👁️‍🗨️ держит открытым", () => {
  for (const mark of ["done", "rejected", "paused"] as const) assert.ok(closedReason(make(applyOp(emptyDev(), { type: "mark", bugId: "B-01", mark, on: true }, 3)), one(make())));
  let dev = applyOp(emptyDev(), { type: "submitted", bugId: "B-01" }, 3);
  assert.ok(closedReason(make(dev), one(make())));
  dev = applyOp(dev, { type: "mark", bugId: "B-01", mark: "details", on: true }, 3);
  assert.equal(closedReason(make(dev), one(make())), null);
});
test("RED LINE подсвечивает принятый фикс и возвращает баг в открытые", () => {
  const dev = applyOp(emptyDev(), { type: "mark", bugId: "B-01", mark: "done", on: true }, 3);
  const db = make(dev, [...base, pack(4, { alerts: [{ bugId: "B-01", agent: 4, text: "плохой код" }] })]);
  assert.ok(isRedLine(db, "B-01"));
  assert.equal(closedReason(db, one(db)), null);
});
test("0️⃣ от разработчика закрывает; открывает только более поздний агент", () => {
  const dev = applyOp(emptyDev(), { type: "severity", bugId: "B-01", value: 0 }, 3);
  assert.equal(severityOf(make(dev), one(make())).value, 0);
  const later = make(dev, [...base, pack(4, { reviews: [rev("B-01", { sev: 3 })] })]);
  assert.equal(severityOf(later, one(later)).value, 3);
});
test("копирование issue: заголовок, шаги и финальное исправление", () => {
  const text = bugIssue(make(), one(make()));
  for (const part of ["[Средний] B-01", "**Нашёл:**", "**Суть:**", "**Где:**", "**Шаги воспроизведения:**", "**Ожидаемое:**", "**Фактически:**", "**Причина:**", "**Исправление от агента №2 m2:**"]) assert.ok(text.includes(part), part);
});
test("экспорт «только изменённое» не повторяет старое", () => {
  const old = applyOp(emptyDev(), { type: "mark", bugId: "B-01", mark: "seen", on: true }, 3);
  const db = make(applyOp(old, { type: "mark", bugId: "B-02", mark: "more", on: true }, 3));
  const patch = diffDev(old, db.dev);
  assert.deepEqual(Object.keys(patch.marks!), ["B-02"]);
  assert.doesNotMatch(developerReport(db, old, "delta").text, /B-01|Модели:/);
});
test("полный экспорт данных восстанавливается в пустой копии без потерь", () => {
  const dev = applyOp(emptyDev(), { type: "mark", bugId: "B-01", mark: "seen", on: true }, 3);
  const db = make(dev);
  const out = buildExport(db, { bugs: db.bugs.map((b) => b.id), agents: [1, 2, 3], parts: PARTS.map((p) => p.id) });
  const { packs, errors } = parsePacks(JSON.stringify(out));
  assert.deepEqual(errors, []);
  const res = preparePacks(packs, mergePacks([]), [], {});
  const copy = mergePacks(res.packs);
  assert.deepEqual(copy, mergePacks(base));
  assert.deepEqual(applyPatch(emptyDev(), res.developer[0].patch, res.developer[0].aliases).marks, dev.marks);
  assert.equal(preparePacks(packs, copy, res.packs, {}).packs.length, 0, "повторный импорт ничего не добавляет");
});
test("перенос по частям: сначала отзыв, потом решение", () => {
  const db = make();
  const get = (parts: ("reviews" | "solutions")[]) => buildExport(db, { bugs: ["B-01"], agents: [2], parts });
  const have = [base[0]];
  const a = preparePacks(get(["reviews"]), mergePacks(have), have, {}).packs;
  const b = preparePacks(get(["solutions"]), mergePacks([...have, ...a]), [...have, ...a], {}).packs;
  assert.equal(mergePacks([...have, ...a, ...b]).reviews[0].detail?.fix, "fix-two");
});
test("параллельные копии: одинаковые номера разных багов и моделей не смешиваются", () => {
  const other: Pack[] = [pack(1, { bugs: [bug("B-02", "чужой")] }), pack(2, { agent: { index: 2, name: "другая", score: 7 }, reviews: [rev("B-02")] })];
  other[1].titles = { "B-02": "чужой" };
  const res = preparePacks(other, mergePacks(base), base, {});
  const all = mergePacks([...base, ...res.packs]);
  assert.equal(all.bugs.find((b) => b.title === "чужой")!.id, "B-03");
  assert.ok(all.reviews.some((r) => r.bugId === "B-03" && r.agentIndex === 4));
  assert.ok(all.reviews.some((r) => r.bugId === "B-02" && r.agentIndex === 2));
});
test("импорт только добавляет: переписать чужой отзыв нельзя", () => {
  const res = preparePacks([pack(2, { reviews: [rev("B-02", { text: "подмена" })] })], mergePacks(base), base, {});
  const all = mergePacks([...base, ...res.packs]);
  assert.equal(all.reviews.find((r) => r.agentIndex === 2 && r.bugId === "B-02")!.text, "t");
});
test("тест со ссылкой на чужой тест вместо бага не теряется при переносе", () => {
  const packs = [...base.slice(0, 1), pack(2, { tests: [{ id: "R01", name: "n", status: "FAIL", detail: "d", bug: "B-01" }] }), pack(3, { tests: [{ id: "R01", name: "n", status: "FAIL", detail: "d", bug: "R01" }] })];
  const db = make(emptyDev(), packs);
  const out = buildExport(db, { bugs: db.bugs.map((b) => b.id), agents: [1, 2, 3], parts: PARTS.map((p) => p.id) });
  assert.equal(mergePacks(preparePacks(out, mergePacks([]), [], {}).packs).tests.length, 2);
});
console.log(`✔ Самотест пройден: ${n}`);
