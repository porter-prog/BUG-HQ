// Правила штаба: серьёзность, вердикт, голоса, финальное решение, закрытие, порядок карточек.
import { SEV_TO_LEVEL, agentOf } from "./labels.ts";
import type { Data, Db, DevState, Exists, FixVerdict, Mark, MergedBug, MergedReview, MergedTest } from "./types.ts";

export const weight = (db: Db, agent: number) => {
  const s = db.dev.agents[agent]?.score ?? agentOf(db.agents, agent).score;
  return typeof s === "number" && s >= 1 ? Math.min(10, s) : 5;
};
/** Баг, к которому относится тест. Агент №3 в 16 тестах указал id теста агента №2 (R01…) вместо бага. */
export function testBug(db: Data, t: MergedTest): string | undefined {
  if (!t.bug || /^B-\d{2,}$/.test(t.bug)) return t.bug;
  return db.tests.find((x) => x.id === t.bug && /^B-\d{2,}$/.test(x.bug ?? ""))?.bug;
}
export const reviewsOf = (db: Db, bugId: string) => db.reviews.filter((r) => r.bugId === bugId);
/** Учитываемые отзывы: не автор и не помеченные как несамостоятельные */
export const counted = (db: Db, bug: MergedBug) => reviewsOf(db, bug.id).filter((r) => r.agentIndex !== bug.authorIndex && !r.flag);

export interface Sev { value: number; raw: number; fixed: boolean; reopened: boolean; votes: { agent: number; sev: number }[] }

export function severityOf(db: Db, bug: MergedBug): Sev {
  const votes = [{ agent: bug.authorIndex, sev: SEV_TO_LEVEL[bug.severity] },
    ...counted(db, bug).filter((r) => typeof r.sev === "number").map((r) => ({ agent: r.agentIndex, sev: r.sev! }))];
  const avg = (l: typeof votes) => l.reduce((s, v) => s + v.sev * weight(db, v.agent), 0) / l.reduce((s, v) => s + weight(db, v.agent), 0);
  const raw = avg(votes);
  const dev = db.dev.devSeverity[bug.id];
  if (dev !== undefined) {
    if (dev !== 0) return { value: dev, raw, fixed: true, reopened: false, votes };
    // 0 от разработчика открывает обратно только агент, пришедший ПОСЛЕ этого решения.
    const later = votes.filter((v) => v.agent > (db.dev.zeroAt[bug.id] ?? 0) && v.sev > 0);
    return later.length
      ? { value: Math.max(1, Math.round(avg(later))), raw, fixed: false, reopened: true, votes }
      : { value: 0, raw, fixed: true, reopened: false, votes };
  }
  let value = Math.round(raw);
  let reopened = false;
  // Общий 0 тоже открывается любым следующим агентом, который повысил серьёзность.
  const last = votes.reduce((a, v) => (v.agent > a.agent ? v : a), votes[0]);
  if (value === 0 && last.sev > 0) { value = last.sev; reopened = true; }
  return { value, raw, fixed: false, reopened, votes };
}

export interface Verdict { exists: Exists; fix: FixVerdict; count: number; agents: number[] }
export function verdictOf(db: Db, bug: MergedBug): Verdict | null {
  const list = counted(db, bug);
  if (!list.length) return null;
  const total = list.reduce((s, r) => s + weight(db, r.agentIndex), 0);
  const avg = (f: (r: MergedReview) => number) => list.reduce((s, r) => s + f(r) * weight(db, r.agentIndex), 0) / total;
  const e = avg((r) => ({ yes: 2, doubt: 1, no: 0 })[r.exists]);
  const f = avg((r) => ({ ok: 2, alt: 1, harm: 0 })[r.fix]);
  return {
    exists: e >= 1.5 ? "yes" : e >= 0.5 ? "doubt" : "no",
    fix: f >= 1.5 ? "ok" : f >= 0.5 ? "alt" : "harm",
    count: list.length,
    agents: list.map((r) => r.agentIndex),
  };
}

export interface Voter { agent: number; value: 1 | -1; how: "author" | "vote" | "review" }
export interface Solution {
  agent: number; isCard: boolean; fix: string; before?: string; after?: string; cause: string; steps: string[];
  voters: Voter[]; score: number; decision?: "accept" | "reject";
}
export const solKey = (bugId: string, agent: number) => `${bugId}|${agent}`;
export const hasSolution = (r: MergedReview) => !!r.detail?.fix?.trim();

/**
 * Решения по багу. Голоса: автор решения = +1; явные 👍/👎 агентов;
 * для решения из карточки, если агент не голосовал явно: отзыв «решение верное» = +1, «есть лучше/навредит» = −1.
 */
export function solutionsOf(db: Db, bug: MergedBug): Solution[] {
  const revs = reviewsOf(db, bug.id);
  const explicit = db.solutionVotes.filter((v) => v.bugId === bug.id);
  const make = (agent: number, isCard: boolean, s: { fix: string; before?: string; after?: string; cause?: string; steps?: string[] }): Solution => {
    const voters: Voter[] = [{ agent, value: 1, how: "author" }];
    for (const v of explicit) if (v.ofAgent === agent && v.byAgent !== agent) voters.push({ agent: v.byAgent, value: v.value, how: "vote" });
    if (isCard) for (const r of revs) {
      if (r.agentIndex === agent || r.flag || voters.some((v) => v.agent === r.agentIndex)) continue;
      const likedOther = explicit.some((v) => v.byAgent === r.agentIndex && v.value === 1);
      if (r.fix === "ok" && likedOther) continue;
      voters.push({ agent: r.agentIndex, value: r.fix === "ok" ? 1 : -1, how: "review" });
    }
    voters.sort((a, b) => a.agent - b.agent);
    return {
      agent, isCard, fix: s.fix, before: s.before ?? bug.before, after: s.after, cause: s.cause ?? bug.cause, steps: s.steps ?? bug.steps,
      voters, score: voters.reduce((n, v) => n + v.value, 0), decision: db.dev.solutions[solKey(bug.id, agent)],
    };
  };
  return [make(bug.authorIndex, true, bug),
    ...revs.filter((r) => r.agentIndex !== bug.authorIndex && hasSolution(r)).map((r) => make(r.agentIndex, false, r.detail!)),
    ...db.solutions.filter((s) => s.bugId === bug.id && s.agentIndex !== bug.authorIndex && !revs.some((r) => r.agentIndex === s.agentIndex)).map((s) => make(s.agentIndex, false, s))];
}

/** Финальное решение: подтверждённое разработчиком, иначе самое залайканное (отклонённые исключены). */
export function finalSolution(db: Db, bug: MergedBug): Solution | null {
  const all = solutionsOf(db, bug).filter((s) => s.decision !== "reject");
  const accepted = all.find((s) => s.decision === "accept");
  if (accepted) return accepted;
  const w = (s: Solution) => s.voters.reduce((n, v) => n + v.value * weight(db, v.agent), 0);
  return all.sort((a, b) => b.score - a.score || w(b) - w(a) || Number(b.isCard) - Number(a.isCard) || a.agent - b.agent)[0] ?? null;
}

/** Отметки, при которых фикс уже в main, но работа по багу продолжается */
export const KEEP_OPEN: Mark[] = ["details", "deep", "recheck", "more"];

export function closedReason(db: Db, bug: MergedBug): string | null {
  const m = db.dev.marks[bug.id] ?? [];
  // RED LINE: принятый фикс надо отозвать — баг снова в открытых, пока тревогу не снимут
  if (isRedLine(db, bug.id)) return null;
  if (m.includes("done")) return "фикс принят";
  if (m.includes("rejected")) return "фикс отклонён";
  if (m.includes("paused")) return "пауза";
  if (db.dev.submitted.includes(bug.id) && !m.some((x) => KEEP_OPEN.includes(x))) return "фикс уже в main на GitHub";
  const s = severityOf(db, bug);
  return s.value === 0 ? (s.fixed ? "серьёзность 0 от разработчика" : "общая серьёзность 0") : null;
}

export const activeAlerts = (db: Db, bugId?: string) =>
  db.alerts.filter((a) => (!bugId || a.bugId === bugId) && !db.dev.ignoredAlerts.includes(solKey(a.bugId, a.agent)));
/** Красная подсветка: тревога по фиксу, который принят или уже отправлен на GitHub */
export const isRedLine = (db: Db, bugId: string) =>
  activeAlerts(db, bugId).length > 0 && ((db.dev.marks[bugId] ?? []).includes("done") || db.dev.submitted.includes(bugId));

export const marksOfMany = (dev: DevState, ids: string[]): Mark[] => [...new Set(ids.flatMap((id) => dev.marks[id] ?? []))];

/** Чем меньше, тем выше в списке. closed всегда внизу. */
export function sortScore(db: Db, bugs: MergedBug[]): number {
  if (bugs.every((b) => closedReason(db, b))) return 100;
  const m = marksOfMany(db.dev, bugs.map((b) => b.id));
  if (m.includes("deep")) return 0;
  if (m.includes("recheck")) return 1;
  return 6 - Math.max(...bugs.map((b) => severityOf(db, b).value));
}

/** Какие открытые чужие баги агент обязан был оценить, но не оценил */
export function missingReviews(db: Db, agent: number): string[] {
  const open = db.bugs.filter((b) => b.authorIndex < agent && !closedReason(db, b));
  const deep = open.filter((b) => db.dev.marks[b.id]?.includes("deep"));
  return (deep.length ? deep : open).filter((b) => !db.reviews.some((r) => r.agentIndex === agent && r.bugId === b.id)).map((b) => b.id);
}
