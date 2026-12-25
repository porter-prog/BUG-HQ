// Импорт, экспорт и хранение в браузере.
import { ALL_MARKS, type Db, type DevState, type MergedBug, type Pack, type Review } from "./types";
import { CAT_LABEL, PROJECT, agentShort, agentTitle, levelLabel, markOf, sealOf, verdictIcons, verdictPhrase } from "./labels";
import { alertKey, emptyDev, severityOf, solutionKey, verdictOf, voteScore, votesFor } from "./merge";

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
const inLevel = (x: unknown) => typeof x === "number" && Number.isInteger(x) && x >= 0 && x <= 4;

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
      ["crit", "high", "med", "low"].includes(b.severity as string) && ["save", "stability", "ui", "gameplay", "audio", "perf", "code"].includes(b.category as string) &&
      Array.isArray(b.steps) && Array.isArray(b.files) && Array.isArray(b.verify);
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
    if (!isObj(d)) err.push("developer должен быть объектом");
    else {
      if (d.marks !== undefined && !(isObj(d.marks) && Object.values(d.marks).every((m) => (isStr(m) && ids.includes(m)) || (Array.isArray(m) && m.every((x) => isStr(x) && ids.includes(x)))))) err.push("developer.marks: неизвестная отметка");
      if (d.devSeverity !== undefined && !(isObj(d.devSeverity) && Object.values(d.devSeverity).every(inLevel))) err.push("developer.devSeverity: уровни 0..4");
      if (d.comments !== undefined && !list(d.comments).every((c) => isObj(c) && isStr(c.id) && isStr(c.bugId) && isStr(c.text) && isStr(c.date))) err.push("developer.comments: неверная структура");
      if (d.submitted !== undefined && !list(d.submitted).every(isStr)) err.push("developer.submitted: нужен массив строк");
      if (d.agents !== undefined && !isObj(d.agents)) err.push("developer.agents: нужен объект");
      if (d.solutions !== undefined && !(isObj(d.solutions) && Object.values(d.solutions).every((v) => v === "accept" || v === "reject"))) err.push("developer.solutions: значения accept|reject");
      if (d.ignoredAlerts !== undefined && !list(d.ignoredAlerts).every(isStr)) err.push("developer.ignoredAlerts: нужен массив строк");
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

const code = (s?: string) => (s ? "\n```ts\n" + s + "\n```\n" : "");

/** Текст issue для GitHub: вердикт словами, серьёзность, отметки, RED LINE, отзывы. */
export function bugToMarkdown(b: MergedBug, db: Db): string {
  const dev = db.developer;
  const v = verdictOf(b, db.reviews, db.agents);
  const sev = severityOf(b, db.reviews, db.agents, dev);
  const marks = dev.marks[b.id] ?? [];
  const author = db.agents.find((a) => a.index === b.authorIndex);
  const nameOf = (i: number) => { const a = db.agents.find((x) => x.index === i); return a ? `${agentTitle(a)} (${agentShort(a)})` : `№${i}`; };
  const out = [`## [${levelLabel(sev.value).icon} ${levelLabel(sev.value).label}] ${b.id}: ${b.title}`, ""];
  out.push(`**Категория:** ${CAT_LABEL[b.category]} · **Нашёл:** агент ${author ? agentTitle(author) : b.authorIndex}`);
  out.push(`**Серьёзность:** ${sev.fixed ? "зафиксирована разработчиком — " : "средняя по оценкам — "}${sev.value}/4 (${levelLabel(sev.value).label}). Оценки: ${sev.votes.map((x) => `№${x.agent} ${x.sev}`).join(", ")}`);
  if (marks.length) out.push(`**Отметки разработчика:** ${marks.map((m) => `${markOf(m)?.icon} ${markOf(m)?.short}`).join(" · ")}`);
  for (const a of db.alerts.filter((x) => x.bugId === b.id && !dev.ignoredAlerts.includes(alertKey(b.id, x.agent)))) out.push("", `> ☎️ **RED LINE ALERT** (${nameOf(a.agent)}): ${a.text}`);
  out.push("");
  if (v) out.push(`**Вердикт ${v.count} агентов:** ${verdictIcons(v.exists, v.fix)} ${verdictPhrase(v.exists, v.fix)} Голосовали: ${db.reviews.filter((r) => r.bugId === b.id && r.agentIndex !== b.authorIndex).map((r) => `${nameOf(r.agentIndex)} ${verdictIcons(r.exists, r.fix)}`).join(", ")}.`, "");
  out.push(b.summary, "", "**Где:** " + b.files.map((f) => "`" + f + "`").join(", "), "", "### Шаги воспроизведения", ...b.steps.map((s, i) => `${i + 1}. ${s}`), "");
  out.push("**Ожидаемое:** " + b.expected, "", "**Фактически:** " + b.actual, "", "### Причина", b.cause, code(b.before), "### Исправление (автор бага)", b.fix, code(b.after));
  const voteLine = (list: typeof db.solutionVotes) => `${voteScore(list) > 0 ? "👍" : "👎"} ${voteScore(list)} (${list.map((x) => `${agentShort(db.agents.find((a) => a.index === x.byAgent))} ${x.value > 0 ? "↑" : "↓"}`).join(", ")})`;
  const av = votesFor(b.id, b.authorIndex, db.solutionVotes);
  if (av.length) out.push(`**Оценка решения автора агентами:** ${voteLine(av)}`, "");
  for (const r of db.reviews.filter((x) => x.bugId === b.id && x.agentIndex !== b.authorIndex)) {
    const votes = votesFor(b.id, r.agentIndex, db.solutionVotes);
    out.push(`### Отзыв агента ${nameOf(r.agentIndex)} ${verdictIcons(r.exists, r.fix)} · критичность ${r.sev}/4`, r.text);
    if (r.evidence) out.push("", "Проверка: " + r.evidence);
    const dec = dev.solutions[solutionKey(b.id, r.agentIndex)];
    if (dec) out.push("", `Решение разработчика: ${dec === "accept" ? "✅ подтверждено" : "❌ отклонено — агенты ищут новое решение"}`);
    if (votes.length) out.push("", `Голоса за это решение: ${voteLine(votes)}`);
    if (r.detail) out.push("", "**Своё решение:** " + r.detail.fix, code(r.detail.after));
  }
  return out.join("\n");
}

/** Текст «Экспорт оценки» для следующего агента. */
export function developerReport(db: Db, dev: DevState, withJson: boolean): string {
  const bugTitle = (id: string) => db.bugs.find((b) => b.id === id)?.title ?? "(неизвестный баг)";
  const commentsFor = (id: string) => dev.comments.filter((c) => c.bugId === id).map((c) => `    💬 ${c.text.replace(/\n/g, "\n       ")}`);
  const idsWith = (m: string) => db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes(m as never)).map((b) => b.id);
  const out = [`=== ОЦЕНКА ГЛАВНОГО РАЗРАБОТЧИКА ===`, `Проект: ${PROJECT.repo} @ ${PROJECT.commit}`, `Дата: ${new Date().toLocaleString("ru-RU")}`, ""];
  const listed = new Set<string>();
  const block = (title: string, ids: string[]) => {
    if (!ids.length) return;
    out.push(`${title} (${ids.length}):`);
    for (const id of ids) {
      listed.add(id);
      const sev = severityOf(db.bugs.find((b) => b.id === id)!, db.reviews, db.agents, dev);
      out.push(`  - ${id} — ${bugTitle(id)} [серьёзность ${sev.value}${sev.fixed ? ", зафиксирована" : ""}]`, ...commentsFor(id));
    }
    out.push("");
  };
  block("🔬 ТОЛЬКО ЭТОТ БАГ: МАКСИМАЛЬНО КОМПЛЕКСНОЕ ИССЛЕДОВАНИЕ", idsWith("deep"));
  block("👁️‍🗨️ НУЖНО БОЛЕЕ ТЩАТЕЛЬНОЕ ИССЛЕДОВАНИЕ", idsWith("details"));
  block("👓 ЗАМЕЧЕН РАЗРАБОТЧИКОМ (существование подтверждено)", idsWith("seen"));
  block("🕶️ НЕ ОБНАРУЖЕН РАЗРАБОТЧИКОМ (существование под вопросом)", idsWith("unseen"));
  block("📷 НУЖНЫ СКРИНШОТЫ ОТ ВСЕХ АГЕНТОВ", idsWith("shots"));
  block("💬 РАЗРАБОТЧИК ЖДЁТ БОЛЬШЕ ОТЗЫВОВ", idsWith("more"));
  block("✔️ ФИКС ПРИНЯТ И ОТПРАВЛЕН НА GITHUB (закрыто)", idsWith("done"));
  block("❌ ФИКС ОТКЛОНЁН (закрыто)", idsWith("rejected"));
  block("⏸️ ПАУЗА (отзывы не требуются)", idsWith("paused"));
  block("0️⃣ СЕРЬЁЗНОСТЬ 0 — ПРОБЛЕМЫ НЕТ / ОТЛОЖЕНО (закрыто)", db.bugs.filter((b) => severityOf(b, db.reviews, db.agents, dev).value === 0 && !listed.has(b.id)).map((b) => b.id));
  const sevFixed = Object.entries(dev.devSeverity).filter(([, v]) => v !== 0).map(([id, v]) => `${id} → ${v}`);
  if (sevFixed.length) out.push("Зафиксированная серьёзность: " + sevFixed.join(", "), "");
  const dec = Object.entries(dev.solutions).map(([k, v]) => `${k.replace("|", " / агент ")} → ${v === "accept" ? "подтверждено" : "отклонено"}`);
  if (dec.length) out.push("Решения по предложениям агентов:", ...dec.map((d) => "  - " + d), "");
  const alerts = db.alerts.filter((a) => !dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent))).map((a) => `${a.bugId} (№${a.agent}): ${a.text}`);
  if (alerts.length) out.push("☎️ Активные RED LINE ALERT:", ...alerts.map((a) => "  - " + a), "");
  if (dev.submitted.length) out.push("Уже на GitHub: " + dev.submitted.join(", "), "");
  const agents = Object.entries(dev.agents).filter(([, a]) => a.name || a.score).map(([i, a]) => `№${i}: ${a.name ?? "без имени"}${a.score ? `, ${a.score}/10` : ""}`);
  if (agents.length) out.push("Модели: " + agents.join("; "), "");
  const commented = db.bugs.filter((b) => dev.comments.some((c) => c.bugId === b.id) && !listed.has(b.id));
  if (commented.length) {
    out.push("💬 ОТЗЫВЫ БЕЗ ОТМЕТКИ:");
    for (const b of commented) out.push(`  - ${b.id} — ${b.title}`, ...commentsFor(b.id));
    out.push("");
  }
  if (!Object.keys(dev.marks).length && !dev.comments.length) out.push("Отметок и отзывов пока нет.", "");
  const open = db.bugs.filter((b) => !sealOf(dev.marks[b.id], severityOf(b, db.reviews, db.agents, dev).value).closed).length;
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

export type { Review };
