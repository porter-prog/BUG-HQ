// Импорт, экспорт и хранение в браузере.
import { ALL_MARKS, CATEGORIES, CAT_LABEL, PROJECT, agentName, levelLabel, verdictPhrase } from "./labels";
import { alertKey, emptyDev, hasSolution, mergeDev, pickSolution, sealOf, severityOf, solutionKey, stampOf, verdictOf } from "./merge";
import type { Db, DevState, MergedBug, MergedGroup, MergedReview, Pack } from "./types";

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
  return { ...mergeDev(emptyDev(), d), submitted: d.submitted ?? (Array.isArray(old) ? old.filter((x): x is string => typeof x === "string") : []) };
}
export const saveDev = (d: DevState) => write(DEV_KEY, d);
export const loadImported = (): Pack[] => read<unknown[]>(PACKS_KEY, []).filter((p): p is Pack => validatePack(p).length === 0);
export const saveImported = (p: Pack[]) => write(PACKS_KEY, p);

const isStr = (x: unknown): x is string => typeof x === "string";
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === "object" && !Array.isArray(x);
const list = (x: unknown): unknown[] => (Array.isArray(x) ? x : []);
const inLevel = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 4;
const STAMP_KEYS = ["marks", "devSeverity", "comments", "submitted", "solutions", "ignoredAlerts", "agents", "groups"];
const SOL_KEY = /^[^|]+\|\d+$/;

/** Возвращает список ошибок; пустой список — пакет корректен. */
export function validatePack(p: unknown): string[] {
  if (!isObj(p)) return ["пакет не является объектом"];
  const err: string[] = [];
  if (p.format !== "sonic-qa-pack/1") err.push('нет "format": "sonic-qa-pack/1"');
  const hasData = ["bugs", "reviews", "tests", "solutionVotes", "alerts", "shots"].some((k) => list(p[k]).length > 0);
  if (hasData && !(isObj(p.agent) && Number.isInteger(p.agent.index))) err.push("для данных нужен agent.index (целое число)");
  for (const k of ["bugs", "reviews", "tests", "solutionVotes", "alerts", "shots"]) if (p[k] !== undefined && !Array.isArray(p[k])) err.push(`${k} должен быть массивом`);
  list(p.bugs).forEach((b, i) => {
    const ok =
      isObj(b) && isStr(b.id) && isStr(b.title) && isStr(b.summary) && isStr(b.cause) && isStr(b.fix) && isStr(b.expected) && isStr(b.actual) &&
      ["crit", "high", "med", "low"].includes(b.severity as string) && (CATEGORIES as string[]).includes(b.category as string) && Array.isArray(b.steps) && Array.isArray(b.files) && Array.isArray(b.verify);
    if (!ok) err.push(`bugs[${i}]: неполная или неверная структура`);
  });
  list(p.reviews).forEach((r, i) => {
    const ok = isObj(r) && isStr(r.bugId) && isStr(r.text) && ["yes", "doubt", "no"].includes(r.exists as string) && ["ok", "alt", "harm"].includes(r.fix as string) &&
      (r.sev === undefined || inLevel(r.sev)) && (r.detail === undefined || (isObj(r.detail) && isStr(r.detail.fix)));
    if (!ok) err.push(`reviews[${i}]: нужны bugId, exists, fix, text; sev — целое 0..4; detail.fix — строка`);
  });
  list(p.tests).forEach((t, i) => {
    if (!(isObj(t) && isStr(t.id) && isStr(t.name) && isStr(t.detail) && ["PASS", "FAIL", "INFO"].includes(t.status as string))) err.push(`tests[${i}]: неверная структура`);
  });
  list(p.solutionVotes).forEach((v, i) => {
    if (!(isObj(v) && isStr(v.bugId) && Number.isInteger(v.ofAgent) && Number.isInteger(v.byAgent) && (v.value === 1 || v.value === -1))) err.push(`solutionVotes[${i}]: нужны bugId, ofAgent, byAgent, value (1|-1)`);
  });
  list(p.alerts).forEach((a, i) => {
    if (!(isObj(a) && isStr(a.bugId) && isStr(a.text) && Number.isInteger(a.agent))) err.push(`alerts[${i}]: нужны bugId, agent, text`);
  });
  list(p.shots).forEach((s, i) => {
    if (!(isObj(s) && isStr(s.bugId) && isStr(s.file) && isStr(s.label) && Number.isInteger(s.agent))) err.push(`shots[${i}]: нужны bugId, agent, label, file`);
  });
  if (p.developer !== undefined) {
    const d = p.developer;
    const ids = ALL_MARKS as string[];
    const okMarks = (m: unknown) => (isStr(m) && ids.includes(m)) || (Array.isArray(m) && m.every((x) => isStr(x) && ids.includes(x)));
    if (!isObj(d)) err.push("developer должен быть объектом");
    else {
      if (d.marks !== undefined && !(isObj(d.marks) && Object.values(d.marks).every(okMarks))) err.push("developer.marks: неизвестная отметка");
      if (d.devSeverity !== undefined && !(isObj(d.devSeverity) && Object.values(d.devSeverity).every(inLevel))) err.push("developer.devSeverity: уровни 0..4");
      if (d.comments !== undefined && !list(d.comments).every((c) => isObj(c) && isStr(c.id) && isStr(c.bugId) && isStr(c.text) && isStr(c.date))) err.push("developer.comments: неверная структура");
      if (d.submitted !== undefined && !list(d.submitted).every(isStr)) err.push("developer.submitted: нужен массив строк");
      if (d.agents !== undefined && !isObj(d.agents)) err.push("developer.agents: нужен объект вида { \"4\": { \"name\": \"...\", \"score\": 8 } }");
      if (d.solutions !== undefined && !(isObj(d.solutions) && Object.entries(d.solutions).every(([k, v]) => SOL_KEY.test(k) && (v === "accept" || v === "reject")))) err.push('developer.solutions: ключи "bugId|номер агента", значения accept|reject');
      if (d.ignoredAlerts !== undefined && !list(d.ignoredAlerts).every((k) => isStr(k) && SOL_KEY.test(k))) err.push("developer.ignoredAlerts: ключи вида bugId|номер агента");
      if (d.unset !== undefined && !list(d.unset).every(isStr)) err.push("developer.unset: нужен массив строк");
      if (d.groups !== undefined && !list(d.groups).every((g) => isObj(g) && isStr(g.id) && isStr(g.title) && list(g.members).length >= 2 && list(g.members).every(isStr))) err.push("developer.groups: нужны { id, title, members: [id, id, ...] } (не меньше двух багов)");
      if (d.issueReview !== undefined && !(isObj(d.issueReview) && Object.values(d.issueReview).every((v) => Number.isInteger(v) && (v as number) >= 1))) err.push("developer.issueReview: { bugId: номер агента }");
      if (d.issueSkip !== undefined && !list(d.issueSkip).every((k) => isStr(k) && SOL_KEY.test(k))) err.push("developer.issueSkip: ключи вида bugId|номер агента");
      if (d.exportedAt !== undefined && !(typeof d.exportedAt === "number" && Number.isFinite(d.exportedAt))) err.push("developer.exportedAt: число");
      if (d.base !== undefined && !(isObj(d.base) && STAMP_KEYS.every((k) => isObj((d.base as Record<string, unknown>)[k])))) err.push("developer.base: неверный снимок данных проекта");
    }
  }
  return err;
}

/** Принимает чистый JSON (объект или массив пакетов) либо любой текст с блоками ```json. */
export function parsePacks(text: string): { packs: Pack[]; errors: string[] } {
  const chunks: unknown[] = [];
  const errors: string[] = [];
  const tryJson = (s: string): true | string => {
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
    // Ограждения ``` должны стоять с начала строки: внутри JSON-строки код пакета их не разорвёт.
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

// ---------------------------------------------------------------------------------------------
// Текст issue для GitHub: только самое важное
// ---------------------------------------------------------------------------------------------

const code = (s?: string) => (s ? "\n```ts\n" + s + "\n```\n" : "");
const stripDot = (s: string) => s.trim().replace(/\.+$/, "");

/** Какой отзыв агента попадёт в issue: выбранный разработчиком, иначе отзыв автора финального решения (если он написал своё решение). Хлам не отправляется. */
export function issueReviews(bug: MergedBug, db: Db): MergedReview[] {
  const dev = db.developer;
  const pick = dev.issueReview[bug.id];
  if (pick) {
    const r = db.reviews.find((x) => x.bugId === bug.id && x.agentIndex === pick);
    return r ? [r] : [];
  }
  const sol = pickSolution(bug, db).best;
  if (sol && sol.agent !== bug.authorIndex && !dev.issueSkip.includes(solutionKey(bug.id, sol.agent))) {
    const r = db.reviews.find((x) => x.bugId === bug.id && x.agentIndex === sol.agent);
    if (r && hasSolution(r)) return [r];
  }
  return [];
}

/** Короткий отзыв для issue: «Отзыв агента №3 deepseek-v4.1-flash: <вывод>» и своё решение, если оно выбрано. */
function reviewLines(r: MergedReview, db: Db, showSolution: boolean): string[] {
  const a = db.agents.find((x) => x.index === r.agentIndex);
  const first = r.text.trim().split(/\n\n/)[0].replace(/\n/g, " ");
  const out = [`Отзыв агента №${r.agentIndex}${a?.name ? ` ${a.name}` : ""}: ${first}`];
  if (showSolution && r.detail && hasSolution(r)) {
    out.push(`Исправление агента ${agentName(a)}:`, r.detail.fix);
    if (r.detail.before && r.detail.after) out.push(code(`// Сейчас\n${r.detail.before}\n\n// После исправления\n${r.detail.after}`).trim());
    else if (r.detail.after) out.push(code(r.detail.after).trim());
  }
  return out;
}

export function bugToMarkdown(b: MergedBug, db: Db): string {
  const dev = db.developer;
  const sev = severityOf(b, db.reviews, db.agents, dev);
  const v = verdictOf(b, db.reviews, db.agents);
  const sol = pickSolution(b, db);
  const lv = levelLabel(sev.value);
  const out = [`[${lv.label.charAt(0).toUpperCase() + lv.label.slice(1)}] ${b.id} ${b.title}`, ""];
  out.push(`Категория: ${CAT_LABEL[b.category]}`);
  out.push(`Нашёл: агент №${b.authorIndex}${agentName(db.agents.find((a) => a.index === b.authorIndex)).startsWith("№") ? "" : " " + agentName(db.agents.find((a) => a.index === b.authorIndex))}`);
  if (v) {
    const voters = db.reviews.filter((r) => r.bugId === b.id && r.agentIndex !== b.authorIndex).map((r) => `№${r.agentIndex} ${agentName(db.agents.find((a) => a.index === r.agentIndex))}`);
    out.push(`Вердикт ${v.count} агентов: ${verdictPhrase(v.exists, v.fix)}`);
    out.push(`Голосовали: ${voters.join(" ")}.`);
  }
  out.push("");
  out.push("Суть:", b.summary, "", `Где: ${b.files.map((f) => f).join(", ")}`, "", "Шаги воспроизведения:", ...b.steps.map((s, i) => `${i + 1}. ${s}`), "");
  out.push(`Ожидаемое: ${b.expected}`, "", `Фактически: ${b.actual}`, "", "Причина:", b.cause, "");
  if (sol.best) {
    out.push(`Исправление агента ${sol.best.name ?? `№${sol.best.agent}`}:`, sol.best.fix);
    if (sol.best.before && sol.best.after) out.push(code(`// Сейчас\n${sol.best.before}\n\n// После исправления\n${sol.best.after}`).trim());
    else if (sol.best.after) out.push(code(sol.best.after).trim());
  } else out.push("Исправление: новое решение требуется, прежнее отклонено.");
  out.push("");
  for (const r of issueReviews(b, db)) out.push(...reviewLines(r, db, false), "");
  const alerts = db.alerts.filter((a) => a.bugId === b.id && !dev.ignoredAlerts.includes(alertKey(b.id, a.agent)));
  for (const a of alerts) out.push(`☎️ RED LINE ALERT (агент №${a.agent}): ${a.text}`, "");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

/** Issue для объединённых карточек: одна общая проблема — полное решение, а не куски. */
export function groupToMarkdown(g: MergedGroup, db: Db): string {
  const members = g.members.map((id) => db.bugs.find((b) => b.id === id)).filter((b): b is MergedBug => !!b);
  const dev = db.developer;
  const sev = Math.max(...members.map((b) => severityOf(b, db.reviews, db.agents, dev).value));
  const lv = levelLabel(sev);
  const ids = members.map((b) => b.id).join(", ");
  const voters = new Set<string>();
  let yes = 0, fixOk = 0, total = 0;
  for (const b of members) {
    const v = verdictOf(b, db.reviews, db.agents);
    if (v) { total++; if (v.exists === "yes") yes++; if (v.fix === "ok") fixOk++; }
    db.reviews.filter((r) => r.bugId === b.id && r.agentIndex !== b.authorIndex).forEach((r) => voters.add(`№${r.agentIndex} ${agentName(db.agents.find((a) => a.index === r.agentIndex))}`));
  }
  const out = [`[${lv.label.charAt(0).toUpperCase() + lv.label.slice(1)}] ${ids}: ${g.title}`, ""];
  out.push("Категория: " + [...new Set(members.map((b) => CAT_LABEL[b.category]))].join(", "));
  out.push(`Объединены карточки: ${members.map((b) => `${b.id} (${b.title})`).join("; ")}`);
  if (total) {
    out.push(`Вердикт по карточкам: ${yes === total ? "баг существует во всех" : `существует в ${yes} из ${total}`}, ${fixOk === total ? "решения верные" : `решение верное в ${fixOk} из ${total}`}.`);
    out.push(`Голосовали: ${[...voters].join(" ")}.`);
  }
  out.push("", "Суть:");
  for (const b of members) out.push(`- ${b.id}: ${stripDot(b.summary)}`);
  out.push("", "Где: " + [...new Set(members.flatMap((b) => b.files))].join(", "), "", "Шаги воспроизведения:");
  let n = 1;
  for (const b of members) for (const s of b.steps) out.push(`${n++}. ${b.id}: ${s}`);
  out.push("", "Ожидаемое: " + [...new Set(members.map((b) => stripDot(b.expected)))].join(". ") + ".", "");
  out.push("Фактически:");
  for (const b of members) out.push(`- ${b.id}: ${stripDot(b.actual)}`);
  out.push("", "Причина:");
  for (const b of members) out.push(`- ${b.id}: ${stripDot(b.cause)}`);
  out.push("", "Исправление:");
  for (const b of members) {
    const sol = pickSolution(b, db);
    if (!sol.best) { out.push(`- ${b.id}: новое решение требуется, прежнее отклонено.`); continue; }
    out.push(`- ${b.id} (агент ${sol.best.name ?? `№${sol.best.agent}`}): ${sol.best.fix}`);
    if (sol.best.before && sol.best.after) out.push(code(`// Сейчас\n${sol.best.before}\n\n// После исправления\n${sol.best.after}`).trim());
    else if (sol.best.after) out.push(code(sol.best.after).trim());
  }
  out.push("");
  for (const b of members) for (const r of issueReviews(b, db)) out.push(`${b.id}. `, ...reviewLines(r, db, false), "");
  return out.join("\n").replace(/\n{3,}/g, "\n\n").trim();
}

// ---------------------------------------------------------------------------------------------
// Экспорт оценки разработчика: полный и только изменённый
// ---------------------------------------------------------------------------------------------

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
const keysOf = (o: Record<string, unknown> | undefined) => Object.keys(o ?? {});
const except = <T>(a: T[], b: T[]) => a.filter((x) => !b.includes(x));

/** Открытые баги, требующие отзыва следующего агента */
export const openBugs = (db: Db) => db.bugs.filter((b) => !sealOf(db.developer.marks[b.id], severityOf(b, db.reviews, db.agents, db.developer)).closed);

export interface DevDelta {
  marks: Record<string, ReturnType<typeof devWithMarks>>;
  devSeverity: Record<string, number>;
  newComments: DevState["comments"];
  submittedAdded: string[];
  solutions: Record<string, "accept" | "reject">;
  ignoredAdded: string[];
  agents: DevState["agents"];
  groups: DevState["groups"];
  unset: string[];
  issueReview: Record<string, number>;
  issueSkipAdded: string[];
  counts: { marks: number; sev: number; comments: number; submitted: number; solutions: number; alerts: number; agents: number; groups: number };
  empty: boolean;
}
function devWithMarks(d: DevState, id: string) { return d.marks[id] ?? []; }

/**
 * Что изменилось по сравнению с тем, что агент уже получил: с данными проекта и с моментом последнего экспорта.
 * «Полный» экспорт передаёт fromProject = false и since = 0.
 */
export function devDelta(dev: DevState, fromProject: boolean, since: number): DevDelta {
  const base = fromProject && dev.base ? dev.base : undefined;
  const t = since || dev.exportedAt || 0;
  const marks: Record<string, ReturnType<typeof devWithMarks>> = {};
  for (const id of keysOf(dev.marks)) if (!base || !same(dev.marks[id], base.marks[id])) marks[id] = dev.marks[id];
  const devSeverity: Record<string, number> = {};
  for (const id of keysOf(dev.devSeverity)) if (!base || dev.devSeverity[id] !== base.devSeverity[id]) devSeverity[id] = dev.devSeverity[id];
  const commentIds = base?.comments ?? [];
  const newComments = dev.comments.filter((c) => !commentIds.includes(c.id) && (fromProject || parseIdTime(c.id) > t));
  const submittedAdded = except(dev.submitted, base?.submitted ?? []);
  const solutions: Record<string, "accept" | "reject"> = {};
  for (const k of keysOf(dev.solutions)) if (!base || dev.solutions[k] !== base.solutions[k]) solutions[k] = dev.solutions[k];
  const ignoredAdded = except(dev.ignoredAlerts, base?.ignoredAlerts ?? []);
  const agents: DevState["agents"] = {};
  for (const [k, a] of Object.entries(dev.agents)) if (!base || !same(a, base.agents[k])) agents[k] = a;
  const groups = dev.groups.filter((g) => !(base?.groups ?? []).includes(g.id));
  const unset = base ? dev.unset : [];
  const issueReview: Record<string, number> = {};
  for (const id of keysOf(dev.issueReview)) if (!base || dev.issueReview[id] !== (base as unknown as { issueReview?: Record<string, number> }).issueReview?.[id]) issueReview[id] = dev.issueReview[id];
  const issueSkipAdded = except(dev.issueSkip, (base as unknown as { issueSkip?: string[] })?.issueSkip ?? []);
  const counts = { marks: keysOf(marks).length, sev: keysOf(devSeverity).length, comments: newComments.length, submitted: submittedAdded.length, solutions: keysOf(solutions).length, alerts: ignoredAdded.length, agents: keysOf(agents).length, groups: groups.length };
  return { marks, devSeverity, newComments, submittedAdded, solutions, ignoredAdded, agents, groups, unset, issueReview, issueSkipAdded, counts, empty: Object.values(counts).every((n) => n === 0) && !unset.length && !issueSkipAdded.length };
}
function parseIdTime(id: string): number {
  const m = /-([0-9a-z]+)$/.exec(id);
  return m ? parseInt(m[1], 36) || 0 : 0;
}

const solLabel = (k: string) => k.replace("|", " / агент ");

export function developerReport(db: Db, dev: DevState, opts: { withJson: boolean; delta: boolean; bugFilter?: (id: string) => boolean }): string {
  const { withJson, delta } = opts;
  const bugTitle = (id: string) => db.bugs.find((b) => b.id === id)?.title ?? "(неизвестный баг)";
  const has = (id: string) => !opts.bugFilter || opts.bugFilter(id);
  const d = devDelta(dev, delta, 0);
  const pick = <T>(rec: Record<string, T>) => Object.fromEntries(Object.entries(rec).filter(([id]) => has(id))) as Record<string, T>;
  const marks = pick(d.marks), sevs = pick(d.devSeverity), solutions = pick(d.solutions);
  const newComments = d.newComments.filter((c) => has(c.bugId));
  const out = ["=== ОЦЕНКА ГЛАВНОГО РАЗРАБОТЧИКА ===", `Проект: ${PROJECT.repo} @ ${PROJECT.commit}`, `Дата: ${new Date().toLocaleString("ru-RU")}`, delta ? "Режим: только изменённое с прошлого экспорта (без того, что агенты уже получили)" : "Режим: полная оценка", ""];
  const listed = new Set<string>();
  const block = (title: string, ids: string[]) => {
    const list = ids.filter((id) => has(id) && !listed.has(id));
    if (!list.length) return;
    out.push(`${title} (${list.length}):`);
    for (const id of list) {
      listed.add(id);
      out.push(`  - ${id} — ${bugTitle(id)}`);
    }
    out.push("");
  };
  const idsWith = (m: string) => keysOf(marks).filter((id) => marks[id].includes(m as never));
  block("🔬 ТОЛЬКО ЭТОТ БАГ: МАКСИМАЛЬНО КОМПЛЕКСНОЕ ИССЛЕДОВАНИЕ", idsWith("deep"));
  block("👁️‍🗨️ НУЖНО БОЛЕЕ ТЩАТЕЛЬНОЕ ИССЛЕДОВАНИЕ", idsWith("details"));
  block("📝 ПОВТОРНАЯ ПРОВЕРКА: ГОТОВО ЛИ РЕШЕНИЕ К ОТПРАВКЕ", idsWith("recheck"));
  block("👓 ЗАМЕЧЕН РАЗРАБОТЧИКОМ (существование подтверждено)", idsWith("seen"));
  block("🕶️ НЕ ОБНАРУЖЕН РАЗРАБОТЧИКОМ (существование под вопросом)", idsWith("unseen"));
  block("📷 НУЖНЫ СКРИНШОТЫ ОТ ВСЕХ АГЕНТОВ", idsWith("shots"));
  block("💬 РАЗРАБОТЧИК ЖДЁТ БОЛЬШЕ ОТЗЫВОВ", idsWith("more"));
  block("✔️ ФИКС ПРИНЯТ И ОТПРАВЛЕН НА GITHUB (закрыто)", idsWith("done"));
  block("❌ ФИКС ОТКЛОНЁН (закрыто)", idsWith("rejected"));
  block("⏸️ ПАУЗА (отзывы не требуются)", idsWith("paused"));
  if (keysOf(sevs).length) {
    out.push("Зафиксированная серьёзность (0 закрывает баг, но агент может открыть его обратно, оценив выше 0):");
    for (const [id, v] of Object.entries(sevs)) out.push(`  - ${id} → ${v}`);
    out.push("");
  }
  if (Object.keys(solutions).length) {
    out.push("Решения по предложениям агентов:");
    for (const [k, v] of Object.entries(solutions)) out.push(`  - ${solLabel(k)} → ${v === "accept" ? "подтверждено" : "отклонено, нужно новое решение"}`);
    out.push("");
  }
  const commented = [...new Set(newComments.map((c) => c.bugId))];
  if (commented.length) {
    out.push("💬 НОВЫЕ ОТЗЫВЫ РАЗРАБОТЧИКА:");
    for (const id of commented) for (const c of newComments.filter((x) => x.bugId === id)) out.push(`  - ${id}: ${c.text.replace(/\n/g, "\n      ")}`);
    out.push("");
  }
  if (d.groups.length) {
    out.push("Объединённые карточки (решать проблему целиком и дать полное решение):");
    for (const g of d.groups) out.push(`  - ${g.id} «${g.title}»: ${g.members.join(", ")}`);
    out.push("");
  }
  const reviewPicks = pick(d.issueReview as Record<string, number>);
  if (keysOf(reviewPicks).length) out.push("Отзыв в issue выбран разработчиком: " + Object.entries(reviewPicks).map(([id, a]) => `${id} → №${a}`).join(", "), "");
  const alerts = delta ? [] : db.alerts.filter((a) => !dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent)));
  if (alerts.length) out.push("☎️ Активные RED LINE ALERT:", ...alerts.map((a) => `  - ${a.bugId} (№${a.agent}): ${a.text}`), "");
  if (d.ignoredAdded.length) out.push("Снятые RED LINE ALERT: " + d.ignoredAdded.map(solLabel).join(", "), "");
  if (d.submittedAdded.length) out.push("Уже на GitHub: " + d.submittedAdded.filter(has).join(", "), "");
  const agents = Object.entries(d.agents).map(([i, a]) => `№${i}: ${a.name ?? "без имени"}${a.score ? `, ${a.score}/10` : ""}`);
  if (agents.length) out.push("Модели: " + agents.join("; "), "");
  if (d.unset.length) out.push("Снято разработчиком: " + d.unset.join(", "), "");
  const nothing = !out.some((l) => l && !l.startsWith("===") && !l.startsWith("Проект") && !l.startsWith("Дата") && !l.startsWith("Режим"));
  if (nothing) out.push(delta ? "Изменений с прошлого экспорта нет." : "Отметок и отзывов пока нет.", "");
  out.push(`Открытых багов, требующих отзыва следующего агента: ${openBugs(db).length} из ${db.bugs.length}.`);
  if (withJson) {
    const developer: Partial<DevState> = delta
      ? { marks, devSeverity: sevs, comments: newComments, submitted: d.submittedAdded.filter(has), solutions, ignoredAlerts: d.ignoredAdded, agents: d.agents, groups: d.groups, unset: d.unset, issueReview: reviewPicks, issueSkip: d.issueSkipAdded, exportedAt: Date.now() }
      : { ...dev, comments: dev.comments.filter((c) => has(c.bugId)), base: undefined };
    out.push("", "```json", JSON.stringify({ format: "sonic-qa-pack/1", developer }), "```");
  }
  return out.join("\n");
}

/** Отметка времени «последнего экспорта» (для режима «только изменённое»). */
export const stampNow = (dev: DevState): DevState => ({ ...dev, exportedAt: Date.now(), base: dev.base ?? stampOf(dev) });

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

