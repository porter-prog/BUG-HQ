import { ALL_MARKS, CATEGORIES, SEVERITIES } from "./labels.ts";
import type { DevPatch, Pack } from "./types.ts";

const isStr = (x: unknown): x is string => typeof x === "string";
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const isAgent = (x: unknown) => Number.isInteger(x) && (x as number) >= 1 && (x as number) <= 999;
const isLevel = (x: unknown) => Number.isInteger(x) && (x as number) >= 0 && (x as number) <= 4;
const strs = (x: unknown) => Array.isArray(x) && x.every(isStr);
const DATA_KEYS = ["bugs", "reviews", "tests", "solutionVotes", "alerts", "shots", "groupSolutions", "solutions"] as const;

/** Пустой список ошибок = пакет корректен. */
export function validatePack(p: unknown): string[] {
  if (!isObj(p)) return ["пакет не является объектом"];
  const err: string[] = [];
  if (p.format !== "sonic-qa-pack/1") err.push('нет "format": "sonic-qa-pack/1"');
  for (const k of DATA_KEYS) if (p[k] !== undefined && !Array.isArray(p[k])) err.push(`${k} должен быть массивом`);
  if (err.length) return err;
  const list = (k: string) => (p[k] ?? []) as unknown[];
  if (DATA_KEYS.some((k) => list(k).length) && !(isObj(p.agent) && isAgent(p.agent.index))) err.push("для данных нужен agent.index (целое ≥ 1)");
  const each = (k: string, ok: (x: Record<string, unknown>) => boolean, hint: string) =>
    list(k).forEach((x, i) => { if (!isObj(x) || !ok(x)) err.push(`${k}[${i}]: ${hint}`); });
  each("bugs", (b) => ["id", "title", "summary", "cause", "fix", "expected", "actual"].every((f) => isStr(b[f]) && b[f] !== "") &&
    (SEVERITIES as string[]).includes(b.severity as string) && (CATEGORIES as string[]).includes(b.category as string) &&
    strs(b.steps) && strs(b.files) && strs(b.verify), "нужны id, title, summary, cause, fix, expected, actual, severity, category, steps[], files[], verify[]");
  each("reviews", (r) => isStr(r.bugId) && isStr(r.text) && r.text !== "" && ["yes", "doubt", "no"].includes(r.exists as string) &&
    ["ok", "alt", "harm"].includes(r.fix as string) && isLevel(r.sev) &&
    (r.detail === undefined || (isObj(r.detail) && isStr(r.detail.fix))), "нужны bugId, exists(yes|doubt|no), fix(ok|alt|harm), sev(0..4), text; detail.fix — строка");
  each("tests", (t) => isStr(t.id) && isStr(t.name) && isStr(t.detail) && ["PASS", "FAIL", "INFO"].includes(t.status as string), "нужны id, name, status, detail");
  each("solutionVotes", (v) => isStr(v.bugId) && isAgent(v.ofAgent) && isAgent(v.byAgent) && (v.value === 1 || v.value === -1), "нужны bugId, ofAgent, byAgent, value(1|-1)");
  each("alerts", (a) => isStr(a.bugId) && isStr(a.text) && isAgent(a.agent), "нужны bugId, agent, text");
  each("shots", (s) => isStr(s.bugId) && isStr(s.label) && isStr(s.file) && /^[\w.-]+\.(png|jpe?g|webp)$/i.test(s.file as string) &&
    (s.dataUrl === undefined || (isStr(s.dataUrl) && /^data:image\/(png|jpeg|webp);base64,/.test(s.dataUrl))), "нужны bugId, label, file (имя картинки), опционально dataUrl");
  each("groupSolutions", (g) => strs(g.members) && isStr(g.cause) && isStr(g.fix), "нужны members[], cause, fix");
  each("solutions", (s) => isStr(s.bugId) && isStr(s.fix) && s.fix !== "", "нужны bugId, fix");
  if (p.titles !== undefined && !(isObj(p.titles) && Object.values(p.titles).every(isStr))) err.push("titles: нужен объект id → название");
  if (p.developer !== undefined) err.push(...validateDev(p.developer));
  return err.slice(0, 12);
}

export function validateDev(d: unknown): string[] {
  if (!isObj(d)) return ["developer должен быть объектом"];
  const err: string[] = [];
  const rec = (k: string, ok: (v: unknown) => boolean) => {
    if (d[k] !== undefined && !(isObj(d[k]) && Object.values(d[k] as object).every(ok))) err.push(`developer.${k}: неверное значение`);
  };
  rec("marks", (m) => Array.isArray(m) && m.every((x) => (ALL_MARKS as string[]).includes(x as string)));
  rec("devSeverity", (v) => v === null || isLevel(v));
  rec("zeroAt", (v) => Number.isInteger(v));
  rec("solutions", (v) => v === null || v === "accept" || v === "reject");
  rec("issueReviews", (v) => Array.isArray(v) && v.every(isAgent));
  rec("agents", (v) => isObj(v));
  for (const k of ["submitted", "unsubmitted", "ignoredAlerts", "restoredAlerts", "deletedComments", "deletedGroups"])
    if (d[k] !== undefined && !strs(d[k])) err.push(`developer.${k}: нужен массив строк`);
  if (d.comments !== undefined && !(Array.isArray(d.comments) && d.comments.every((c) => isObj(c) && isStr(c.id) && isStr(c.bugId) && isStr(c.text) && isStr(c.date)))) err.push("developer.comments: неверная структура");
  if (d.groups !== undefined && !(Array.isArray(d.groups) && d.groups.every((g) => isObj(g) && isStr(g.id) && isStr(g.title) && strs(g.members)))) err.push("developer.groups: нужны id, title, members[]");
  return err;
}

/** Чистый JSON (объект/массив) либо любой текст с блоками ```json (например «Экспорт оценки»). */
export function parsePacks(text: string): { packs: Pack[]; errors: string[] } {
  const chunks: unknown[] = [];
  const errors: string[] = [];
  const add = (s: string) => {
    try { const j = JSON.parse(s); chunks.push(...(Array.isArray(j) ? j : [j])); return true; } catch { return false; }
  };
  const src = text.trim();
  if (!src) return { packs: [], errors: ["пустой ввод"] };
  if (!add(src)) {
    const blocks = [...src.matchAll(/^```json[ \t]*\r?\n([\s\S]*?)^```[ \t]*$/gm)].map((m) => m[1]);
    if (!blocks.length) errors.push("это не JSON и в тексте нет блока ```json");
    for (const b of blocks) if (!add(b)) errors.push("ошибка синтаксиса в блоке ```json");
  }
  const packs: Pack[] = [];
  chunks.forEach((c, i) => {
    const e = validatePack(c);
    if (e.length) errors.push(`пакет ${i + 1}: ${e.slice(0, 5).join("; ")}`);
    else packs.push(c as Pack);
  });
  return { packs, errors };
}

export type { DevPatch };
