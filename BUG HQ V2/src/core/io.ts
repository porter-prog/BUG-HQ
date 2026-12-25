// Импорт, экспорт и хранение в браузере.
import { CATEGORIES, EXISTS_ICON, FIX_ICON, MARKS, PROJECT, SEVERITIES, SEV_LABEL, CAT_LABEL, agentTitle, needsReview } from "./labels";
import { emptyDev, verdictOf } from "./merge";
import type { Db, DevState, MergedBug, Pack } from "./types";

const DEV_KEY = "sonic-qa-dev";
const PACKS_KEY = "sonic-qa-packs";
const OLD_SUBMITTED_KEY = "sonic-qa-report-submitted";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}
function write(key: string, value: unknown): boolean {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function loadDev(): DevState {
  const d = read<Partial<DevState>>(DEV_KEY, {});
  const old = read<unknown>(OLD_SUBMITTED_KEY, []);
  return {
    ...emptyDev(),
    ...d,
    submitted: d.submitted ?? (Array.isArray(old) ? old.filter((x): x is string => typeof x === "string") : []),
  };
}
export const saveDev = (d: DevState) => write(DEV_KEY, d);
export const loadImported = (): Pack[] => read<unknown[]>(PACKS_KEY, []).filter((p): p is Pack => validatePack(p).length === 0);
export const saveImported = (p: Pack[]) => write(PACKS_KEY, p);

const isStr = (x: unknown): x is string => typeof x === "string";
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);

/** Возвращает список ошибок; пустой список — пакет корректен. */
export function validatePack(p: unknown): string[] {
  if (!isObj(p)) return ["пакет не является объектом"];
  const err: string[] = [];
  if (p.format !== "sonic-qa-pack/1") err.push('нет "format": "sonic-qa-pack/1"');
  const hasData = ["bugs", "reviews", "tests"].some((k) => list(p[k]).length > 0);
  if (hasData && !(isObj(p.agent) && Number.isInteger(p.agent.index))) err.push("для багов/отзывов нужен agent.index (целое число)");
  for (const k of ["bugs", "reviews", "tests"]) if (p[k] !== undefined && !Array.isArray(p[k])) err.push(`${k} должен быть массивом`);
  list(p.bugs).forEach((b, i) => {
    const ok =
      isObj(b) && isStr(b.id) && isStr(b.title) && isStr(b.summary) && isStr(b.cause) && isStr(b.fix) && isStr(b.expected) && isStr(b.actual) &&
      SEVERITIES.includes(b.severity as never) && CATEGORIES.includes(b.category as never) && Array.isArray(b.steps) && Array.isArray(b.files) && Array.isArray(b.verify);
    if (!ok) err.push(`bugs[${i}]: неполная или неверная структура`);
  });
  list(p.reviews).forEach((r, i) => {
    const ok = isObj(r) && isStr(r.bugId) && isStr(r.text) && ["yes", "doubt", "no"].includes(r.exists as string) && ["ok", "alt", "harm"].includes(r.fix as string) &&
      (r.detail === undefined || (isObj(r.detail) && isStr(r.detail.fix)));
    if (!ok) err.push(`reviews[${i}]: нужны bugId, exists (yes|doubt|no), fix (ok|alt|harm), text`);
  });
  list(p.tests).forEach((t, i) => {
    if (!(isObj(t) && isStr(t.id) && isStr(t.name) && isStr(t.detail) && ["PASS", "FAIL", "INFO"].includes(t.status as string))) err.push(`tests[${i}]: неверная структура`);
  });
  if (p.developer !== undefined) {
    const d = p.developer;
    const marks = MARKS.map((m) => m.id as string);
    if (!isObj(d)) err.push("developer должен быть объектом");
    else {
      if (d.marks !== undefined && !(isObj(d.marks) && Object.values(d.marks).every((m) => marks.includes(m as string)))) err.push("developer.marks: неизвестная отметка");
      if (d.comments !== undefined && !list(d.comments).every((c) => isObj(c) && isStr(c.id) && isStr(c.bugId) && isStr(c.text) && isStr(c.date))) err.push("developer.comments: неверная структура");
      if (d.submitted !== undefined && !list(d.submitted).every(isStr)) err.push("developer.submitted: нужен массив строк");
      if (d.agents !== undefined && !isObj(d.agents)) err.push("developer.agents: нужен объект");
    }
  }
  return err;
}

/** Принимает чистый JSON (объект или массив пакетов) либо любой текст с блоками ```json. */
export function parsePacks(text: string): { packs: Pack[]; errors: string[] } {
  const chunks: unknown[] = [];
  const errors: string[] = [];
  const tryJson = (s: string) => {
    try {
      const j = JSON.parse(s);
      chunks.push(...(Array.isArray(j) ? j : [j]));
      return true;
    } catch (e) {
      return String(e);
    }
  };
  const src = text.trim();
  if (!src) return { packs: [], errors: ["пустой ввод"] };
  const whole = tryJson(src);
  if (whole !== true) {
    // Ограждения ``` должны стоять с начала строки: внутри JSON-строк код пакета их не разорвёт.
    const blocks = [...src.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)].map((m) => m[1]);
    if (!blocks.length) errors.push("это не JSON и в тексте нет блока ```json: " + whole);
    for (const b of blocks) {
      const r = tryJson(b);
      if (r !== true) errors.push("ошибка в блоке ```json: " + r);
    }
  }
  const packs: Pack[] = [];
  chunks.forEach((c, i) => {
    const e = validatePack(c);
    if (e.length) errors.push(`пакет ${i + 1}: ${e.slice(0, 4).join("; ")}`);
    else packs.push(c as Pack);
  });
  return { packs, errors };
}

const code = (s?: string) => (s ? "\n```ts\n" + s + "\n```\n" : "");

export function bugToMarkdown(b: MergedBug, db: Db): string {
  const v = verdictOf(b, db.reviews, db.agents);
  const author = db.agents.find((a) => a.index === b.authorIndex);
  const out = [
    `## [${SEV_LABEL[b.severity]}] ${b.id}: ${b.title}`,
    "",
    `**Категория:** ${CAT_LABEL[b.category]} · **Нашёл:** агент ${author ? agentTitle(author) : b.authorIndex}${v ? ` · **Вердикт агентов:** ${EXISTS_ICON[v.exists]}${FIX_ICON[v.fix]} (${v.count})` : ""}`,
    "",
    b.summary,
    "",
    "**Где:** " + b.files.map((f) => "`" + f + "`").join(", "),
    "",
    "### Шаги воспроизведения",
    ...b.steps.map((s, i) => `${i + 1}. ${s}`),
    "",
    "**Ожидаемое:** " + b.expected,
    "",
    "**Фактически:** " + b.actual,
    "",
    "### Причина",
    b.cause,
    code(b.before),
    "### Исправление (автор бага)",
    b.fix,
    code(b.after),
  ];
  for (const r of db.reviews.filter((x) => x.bugId === b.id && x.agentIndex !== b.authorIndex)) {
    const a = db.agents.find((x) => x.index === r.agentIndex);
    out.push(`### Отзыв агента ${a ? agentTitle(a) : r.agentIndex} ${EXISTS_ICON[r.exists]}${FIX_ICON[r.fix]}`, r.text);
    if (r.evidence) out.push("", "Проверка: " + r.evidence);
    if (r.detail) out.push("", "**Своё решение:** " + r.detail.fix, code(r.detail.after));
  }
  return out.join("\n");
}

export function developerReport(db: Db, dev: DevState, withJson: boolean): string {
  const bugTitle = (id: string) => db.bugs.find((b) => b.id === id)?.title ?? "(неизвестный баг)";
  const commentsFor = (id: string) => dev.comments.filter((c) => c.bugId === id).map((c) => `    💬 ${c.text.replace(/\n/g, "\n       ")}`);
  const out = [`=== ОЦЕНКА ГЛАВНОГО РАЗРАБОТЧИКА ===`, `Проект: ${PROJECT.repo} @ ${PROJECT.commit}`, `Дата: ${new Date().toLocaleString("ru-RU")}`, ""];
  const listed = new Set<string>();
  for (const m of [MARKS[4], MARKS[2], MARKS[0], MARKS[1], MARKS[3]]) {
    const ids = db.bugs.filter((b) => dev.marks[b.id] === m.id).map((b) => b.id);
    if (!ids.length) continue;
    out.push(`${m.icon} ${m.label.toUpperCase()} (${ids.length}):`);
    for (const id of ids) {
      listed.add(id);
      out.push(`  - ${id} — ${bugTitle(id)}`, ...commentsFor(id));
    }
    out.push("");
  }
  const rest = [...new Set(dev.comments.map((c) => c.bugId))].filter((id) => !listed.has(id));
  if (rest.length) {
    out.push("💬 ОТЗЫВЫ БЕЗ ОТМЕТКИ:");
    for (const id of rest) out.push(`  - ${id} — ${bugTitle(id)}`, ...commentsFor(id));
    out.push("");
  }
  if (dev.submitted.length) out.push("Уже на GitHub: " + dev.submitted.join(", "), "");
  const agents = Object.entries(dev.agents).map(([i, a]) => `№${i}: ${a.name ?? "без имени"}${a.score ? `, ${a.score}/10` : ""}`);
  if (agents.length) out.push("Модели: " + agents.join("; "), "");
  if (!Object.keys(dev.marks).length && !dev.comments.length) out.push("Отметок и отзывов пока нет.", "");
  const open = db.bugs.filter((b) => needsReview(dev.marks[b.id])).length;
  out.push(`Открытых багов, требующих отзыва следующего агента: ${open} из ${db.bugs.length}.`);
  if (withJson) out.push("", "```json", JSON.stringify({ format: "sonic-qa-pack/1", developer: dev }), "```");
  return out.join("\n");
}

export function download(name: string, text: string, type = "text/plain;charset=utf-8") {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
