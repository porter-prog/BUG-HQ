// Тексты для GitHub и для агентов.
import { CAT_LABEL, EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, MARKS, PROJECT, agentOf, level } from "./labels.ts";
import { activeAlerts, closedReason, finalSolution, severityOf, verdictOf, type Solution } from "./rules.ts";
import { diffDev } from "./dev.ts";
import type { Db, DevPatch, DevState, Exists, FixVerdict, Group, MergedBug } from "./types.ts";

const code = (s?: string) => (s ? `\n\`\`\`ts\n${s}\n\`\`\`` : "");
const agent = (db: Db, i: number) => {
  const base = agentOf(db.agents, i);
  return { ...base, name: db.dev.agents[i]?.name ?? base.name, score: db.dev.agents[i]?.score ?? base.score };
};
const named = (db: Db, i: number) => [`№${i}`, agent(db, i).name].filter(Boolean).join(" ");

/** Вердикт по тому решению, которое реально уходит в issue */
export function issueVerdict(db: Db, bug: MergedBug, sol: Solution | null): { exists: Exists; fix: FixVerdict; note: string; count: number; agents: number[] } | null {
  const v = verdictOf(db, bug);
  if (!v) return null;
  let fix = v.fix;
  let note: string = FIX_TEXT[fix];
  if (!sol) { fix = "alt"; note = "нужно новое решение"; }
  else if (sol.decision === "accept" || (!sol.isCard && sol.score >= 2)) { fix = "ok"; note = FIX_TEXT.ok; }
  else if (!sol.isCard) { fix = "alt"; note = "предложено новое решение, ещё не подтверждено другими агентами"; }
  return { exists: v.exists, fix, note, count: v.count, agents: v.agents };
}

function head(db: Db, bug: MergedBug, sol: Solution | null): string[] {
  const out = [`**Категория:** ${CAT_LABEL[bug.category]}`, `**Нашёл:** агент ${named(db, bug.authorIndex)}`];
  const v = issueVerdict(db, bug, sol);
  if (v) {
    out.push(`**Вердикт ${v.count} ${v.count === 1 ? "агента" : "агентов"}:** ${EXISTS_ICON[v.exists]}${FIX_ICON[v.fix]} ${EXISTS_TEXT[v.exists]}, ${v.note}.`);
    out.push(`**Голосовали:** ${v.agents.map((i) => named(db, i)).join(", ")}.`);
  }
  return out;
}

function body(db: Db, bug: MergedBug, sol: Solution | null): string[] {
  const out = [
    `**Суть:** ${bug.summary}`,
    `**Где:** ${bug.files.map((f) => `\`${f}\``).join(", ")}`,
    `**Шаги воспроизведения:**\n${(sol?.steps ?? bug.steps).map((s, i) => `${i + 1}. ${s}`).join("\n")}`,
    `**Ожидаемое:** ${bug.expected}`,
    `**Фактически:** ${bug.actual}`,
    `**Причина:** ${sol?.cause ?? bug.cause}${code(sol?.before ?? bug.before)}`,
    sol ? `**Исправление от агента ${named(db, sol.agent)}:** ${sol.fix}${code(sol.after)}` : "**Исправление:** прежние варианты отклонены, нужно новое решение.",
  ];
  const picked = (db.dev.issueReviews[bug.id] ?? []).map((i) => db.reviews.find((r) => r.bugId === bug.id && r.agentIndex === i)).filter((r) => !!r);
  for (const r of picked) out.push(`**Отзыв агента ${named(db, r.agentIndex)}:** ${r.text}`);
  return out;
}

export const issueTitle = (db: Db, bug: MergedBug) => `[${level(severityOf(db, bug).value).title}] ${bug.id} ${bug.title}`;

/** withTitle=false — для ссылки New issue, где заголовок передаётся отдельно */
export function bugIssue(db: Db, bug: MergedBug, withTitle = true): string {
  const sol = finalSolution(db, bug);
  return [...(withTitle ? [`## ${issueTitle(db, bug)}`] : []), head(db, bug, sol).join("\n"), ...body(db, bug, sol)].join("\n\n");
}

export const groupSolution = (db: Db, g: Group) => {
  const key = [...g.members].sort().join("+");
  return db.groupSolutions.filter((s) => [...s.members].sort().join("+") === key).sort((a, b) => (b.agent ?? 0) - (a.agent ?? 0))[0];
};
export const groupTitle = (db: Db, g: Group, bugs: MergedBug[]) =>
  `[${level(Math.max(...bugs.map((b) => severityOf(db, b).value))).title}] ${g.members.join(" + ")} ${g.title}`;

/** Один общий issue: общая причина и решение (если агенты его дали), иначе полные разделы по каждой части. */
export function groupIssue(db: Db, g: Group): string {
  const bugs = g.members.map((id) => db.bugs.find((b) => b.id === id)).filter((b): b is MergedBug => !!b);
  if (!bugs.length) return "";
  const common = groupSolution(db, g);
  const parts = [`## ${groupTitle(db, g, bugs)}`];
  if (common) {
    parts.push(`**Общая причина:** ${common.cause}`, `**Общее решение${common.agent ? ` от агента ${named(db, common.agent)}` : ""}:** ${common.fix}${code(common.after)}`);
  }
  for (const b of bugs) {
    const sol = finalSolution(db, b);
    parts.push(`---\n### ${b.id} ${b.title}`, head(db, b, sol).join("\n"), ...body(db, b, sol));
  }
  return parts.join("\n\n");
}

export function fullReport(db: Db): string {
  const ordered = [...db.bugs].sort((a, b) => Number(!!closedReason(db, a)) - Number(!!closedReason(db, b)) || severityOf(db, b).value - severityOf(db, a).value);
  return [`# Bug report ${PROJECT.repo} @ ${PROJECT.commit}`, ...ordered.map((b) => {
    const closed = closedReason(db, b);
    return bugIssue(db, b) + (closed ? `\n\n_Статус: закрыт (${closed})_` : "");
  })].join("\n\n---\n\n");
}

/** Текст «Экспорт оценки». mode=delta — только изменённое с прошлого экспорта. */
export function developerReport(db: Db, exported: DevState, mode: "full" | "delta"): { text: string; empty: boolean } {
  const empty = !Object.keys(diffDev(exported, db.dev)).length;
  const full: DevPatch = { ...db.dev, replace: true };
  const p: DevPatch = mode === "delta" ? diffDev(exported, db.dev) : full;
  const title = (id: string) => db.bugs.find((b) => b.id === id)?.title ?? "(неизвестный баг)";
  const out = ["=== ОЦЕНКА ГЛАВНОГО РАЗРАБОТЧИКА ===", `Проект: ${PROJECT.repo} @ ${PROJECT.commit}`,
    mode === "delta" ? "Режим: только изменённое с прошлого экспорта" : "Режим: полный экспорт", ""];
  const section = (name: string, lines: string[]) => { if (lines.length) out.push(name, ...lines.map((l) => `  - ${l}`), ""); };
  const marks = Object.entries(p.marks ?? {});
  for (const m of MARKS) section(`${m.icon} ${m.label}:`, marks.filter(([, l]) => l.includes(m.id)).map(([id]) => `${id} — ${title(id)}`));
  if (mode === "delta") section("Изменённый набор отметок по багам:", marks.map(([id, l]) => `${id}: ${l.length ? l.map((x) => MARKS.find((m) => m.id === x)!.icon).join(" ") : "все отметки сняты"}`));
  section("Зафиксированная серьёзность:", Object.entries(p.devSeverity ?? {}).map(([id, v]) => `${id} → ${v === null ? "фиксация снята" : `${level(v).icon} ${level(v).label}`}`));
  section("Решения по предложениям агентов:", Object.entries(p.solutions ?? {}).map(([k, v]) => {
    const [id, a] = k.split("|");
    return `${id} / решение ${named(db, Number(a))} → ${v === "accept" ? "подтверждено" : v === "reject" ? "отклонено, искать новое" : "решение снято"}`;
  }));
  section("💬 Отзывы разработчика:", (p.comments ?? []).map((c) => `${c.bugId}: ${c.text}`));
  section("🔗 Объединённые карточки (решать проблему целиком):", (p.groups ?? []).map((g) => `${g.id} «${g.title}»: ${g.members.join(", ")}`));
  section("Разъединённые карточки:", p.deletedGroups ?? []);
  section("Отзывы агентов, выбранные в issue:", Object.entries(p.issueReviews ?? {}).map(([id, l]) => `${id}: ${l.length ? l.map((i) => named(db, i)).join(", ") : "ни одного"}`));
  section("✔ Уже на GitHub (фикс применён в main):", p.submitted ?? []);
  section("Снята галочка «Уже на GitHub»:", p.unsubmitted ?? []);
  // В «изменённом» — только то, что поменял разработчик: без повторной отправки всех тревог и моделей
  if (mode === "full") section("☎️ Активные RED LINE ALERT:", activeAlerts(db).map((a) => `${a.bugId} (${named(db, a.agent)})`));
  section("Снятые тревоги:", p.ignoredAlerts ?? []);
  section("Возвращённые тревоги:", p.restoredAlerts ?? []);
  section("Удалённые отзывы разработчика:", p.deletedComments ?? []);
  const indices = [...new Set([...(mode === "full" ? db.agents.map((a) => a.index) : []), ...Object.keys((mode === "full" ? db.dev.agents : p.agents) ?? {}).map(Number)])].sort((a, b) => a - b);
  section("Модели:", indices.map((i) => `${named(db, i)}, ${agent(db, i).score ?? "—"}/10`));
  if (mode === "delta" && empty) out.push("Изменений с прошлого экспорта нет.", "");
  out.push(`Открытых багов: ${db.bugs.filter((b) => !closedReason(db, b)).length} из ${db.bugs.length}.`, "", "```json", JSON.stringify({ format: "sonic-qa-pack/1", developer: p }), "```");
  return { text: out.join("\n"), empty };
}
