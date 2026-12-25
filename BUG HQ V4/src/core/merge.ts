// Слияние пакетов агентов в одну базу. Чистые функции без DOM — используются и в UI, и в scripts/check-data.mjs.
import { ALL_MARKS } from "./types";
import { SEV_TO_LEVEL } from "./labels";
import type { AgentInfo, Db, DevStamp, DevState, Exists, FixVerdict, Mark, MergedBug, MergedGroup, MergedReview, MergedTest, Pack, SolutionVote } from "./types";

export const emptyDev = (): DevState => ({
  marks: {}, devSeverity: {}, comments: [], submitted: [], agents: {}, solutions: {}, ignoredAlerts: [], unset: [], groups: [], issueReview: {}, issueSkip: [], exportedAt: 0,
});

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);
const has = (o: object | undefined, k: string) => !!o && Object.prototype.hasOwnProperty.call(o, k);

export function normMarks(x: unknown): Mark[] {
  const list = Array.isArray(x) ? x : typeof x === "string" ? [x] : [];
  return list.filter((m): m is Mark => ALL_MARKS.includes(m as Mark));
}

export function stampOf(d: DevState): DevStamp {
  return {
    marks: d.marks, devSeverity: d.devSeverity, comments: d.comments.map((c) => c.id), submitted: d.submitted,
    solutions: d.solutions, ignoredAlerts: d.ignoredAlerts, agents: d.agents, groups: d.groups.map((g) => g.id),
  };
}

const keyRecord = <T>(rec: Record<string, T> | undefined, prefix: string, off: Set<string>): Record<string, T> => {
  const out: Record<string, T> = {};
  for (const [k, v] of Object.entries(rec ?? {})) if (!off.has(prefix + k)) out[k] = v;
  return out;
};
const keyList = (list: string[] | undefined, prefix: string, off: Set<string>) => (list ?? []).filter((k) => !off.has(prefix + k));

export function mergeDev(base: DevState, extra?: Partial<DevState>): DevState {
  if (!extra) return base;
  const off = new Set(extra.unset ?? []);
  const marks: Record<string, Mark[]> = keyRecord(base.marks, "mark:", off);
  for (const [id, v] of Object.entries(extra.marks ?? {})) marks[id] = normMarks(v);
  const devSeverity: Record<string, number> = keyRecord(base.devSeverity, "sev:", off);
  for (const [id, v] of Object.entries(extra.devSeverity ?? {})) if (num(v)) devSeverity[id] = v;
  const kept = base.comments.filter((c) => !off.has("com:" + c.id));
  const seen = new Set(kept.map((c) => c.id));
  const solutions: DevState["solutions"] = keyRecord(base.solutions, "sol:", off);
  for (const [k, v] of Object.entries(extra.solutions ?? {})) if (!off.has("sol:" + k)) solutions[k] = v;
  const gseen = new Set(base.groups.map((g) => g.id));
  const issueReview: Record<string, number> = keyRecord(base.issueReview, "rev:", off);
  for (const [k, v] of Object.entries(extra.issueReview ?? {})) if (!off.has("rev:" + k) && num(v)) issueReview[k] = v;
  return {
    marks,
    devSeverity,
    comments: [...kept, ...(extra.comments ?? []).filter((c) => !seen.has(c.id) && !off.has("com:" + c.id))],
    submitted: [...new Set([...keyList(base.submitted, "sub:", off), ...(extra.submitted ?? [])])],
    agents: { ...base.agents, ...(extra.agents ?? {}) },
    solutions,
    ignoredAlerts: [...new Set([...keyList(base.ignoredAlerts, "ign:", off), ...(extra.ignoredAlerts ?? [])])],
    groups: [...base.groups.filter((g) => !off.has("grp:" + g.id)), ...(extra.groups ?? []).filter((g) => !gseen.has(g.id))],
    issueReview,
    issueSkip: [...new Set([...keyList(base.issueSkip, "skip:", off), ...(extra.issueSkip ?? [])])],
    exportedAt: extra.exportedAt ?? base.exportedAt,
    unset: [...new Set([...(base.unset ?? []), ...off])],
  };
}

/**
 * Новое локальное состояние: помечает, что из зафиксированного в проекте разработчик снял.
 * Ключи unset: "mark:<bugId>", "sev:<bugId>", "com:<id>", "sub:<bugId>", "sol:<bugId>|<agent>", "ign:<bugId>|<agent>", "grp:<id>", "rev:<bugId>", "skip:<bugId>|<agent>".
 */
export function withUnset(base: DevState, next: DevState): DevState {
  const off = new Set(next.unset ?? []);
  const flag = (key: string, present: boolean) => (present ? off.delete(key) : off.add(key));
  for (const id of Object.keys(base.marks)) flag("mark:" + id, id in next.marks);
  for (const id of Object.keys(base.devSeverity)) flag("sev:" + id, has(next.devSeverity, id));
  for (const c of base.comments) flag("com:" + c.id, next.comments.some((x) => x.id === c.id));
  for (const id of base.submitted) flag("sub:" + id, next.submitted.includes(id));
  for (const k of Object.keys(base.solutions)) flag("sol:" + k, k in next.solutions);
  for (const k of base.ignoredAlerts) flag("ign:" + k, next.ignoredAlerts.includes(k));
  for (const g of base.groups) flag("grp:" + g.id, next.groups.some((x) => x.id === g.id));
  for (const k of Object.keys(base.issueReview)) flag("rev:" + k, k in next.issueReview);
  for (const k of base.issueSkip) flag("skip:" + k, next.issueSkip.includes(k));
  for (const id of Object.keys(next.marks)) off.delete("mark:" + id);
  for (const id of Object.keys(next.devSeverity)) off.delete("sev:" + id);
  for (const id of next.submitted) off.delete("sub:" + id);
  return { ...next, unset: [...off] };
}

/**
 * Порядок важен: более поздние пакеты заменяют отзывы/тесты того же агента.
 * Баги никогда не удаляются: при совпадении id с чужим багом он получает префикс N{номер}-.
 */
export function mergePacks(packs: Pack[]): Db {
  const agents = new Map<number, AgentInfo>();
  const bugs = new Map<string, MergedBug>();
  const reviews = new Map<string, MergedReview>();
  const tests = new Map<string, MergedTest>();
  const solutionVotes = new Map<string, SolutionVote>();
  const alerts = new Map<string, { bugId: string; agent: number; text: string }>();
  const shots = new Map<string, { bugId: string; agent: number; label: string; file: string }>();
  const groups = new Map<string, MergedGroup>();
  const warnings: string[] = [];
  let developer = emptyDev();
  let devFromFile: DevState = emptyDev();

  const ordered = [...packs].sort((a, b) => (a.agent?.index ?? 999) - (b.agent?.index ?? 999));
  for (const p of ordered) {
    if (p.developer) devFromFile = mergeDev(devFromFile, p.developer);
    developer = mergeDev(developer, p.developer);
    for (const v of p.solutionVotes ?? []) solutionVotes.set(`${v.bugId}|${v.ofAgent}|${v.byAgent}`, { ...v, value: v.value < 0 ? -1 : 1 });
    for (const a of p.alerts ?? []) alerts.set(`${a.bugId}|${a.agent ?? p.agent?.index ?? 0}`, { ...a, agent: a.agent ?? p.agent?.index ?? 0 });
    for (const s of p.shots ?? []) shots.set(`${s.bugId}|${s.file}`, { ...s, agent: s.agent ?? p.agent?.index ?? 0 });
    const a = p.agent;
    if (!a) continue;
    const old = agents.get(a.index);
    agents.set(a.index, { index: a.index, name: a.name ?? old?.name ?? null, score: a.score ?? old?.score ?? null });
    const remap = new Map<string, string>();
    for (const b of p.bugs ?? []) {
      let id = b.id;
      const taken = bugs.get(id);
      if (taken && (taken.authorIndex !== a.index || taken.title !== b.title)) {
        id = `N${a.index}-${b.id}`;
        for (let n = 2; bugs.has(id) && bugs.get(id)!.title !== b.title; n++) id = `N${a.index}-${b.id}-${n}`;
        remap.set(b.id, id);
        warnings.push(`Конфликт id ${b.id}: баг агента №${a.index} сохранён как ${id}`);
      }
      bugs.set(id, { ...b, id, authorIndex: a.index });
    }
    for (const r of p.reviews ?? []) {
      const bugId = remap.get(r.bugId) ?? r.bugId;
      reviews.set(`${a.index}|${bugId}`, { ...r, bugId, agentIndex: a.index });
    }
    for (const t of p.tests ?? []) tests.set(`${a.index}|${t.id}`, { ...t, bug: t.bug ? remap.get(t.bug) ?? t.bug : undefined, agentIndex: a.index });
  }
  for (const [k, v] of Object.entries(developer.agents)) {
    const i = Number(k);
    if (!Number.isInteger(i) || i < 1) continue;
    const a = agents.get(i);
    agents.set(i, { index: i, name: v.name || a?.name || null, score: num(v.score) ? v.score! : a?.score ?? null });
  }
  const baked = new Set(devFromFile.groups.map((g) => g.id));
  for (const g of developer.groups) {
    const members = g.members.filter((m) => bugs.has(m));
    if (members.length >= 2) groups.set(g.id, { ...g, members, baked: baked.has(g.id) });
  }
  for (const r of reviews.values()) if (!bugs.has(r.bugId)) warnings.push(`Отзыв агента №${r.agentIndex} ссылается на неизвестный баг ${r.bugId}`);
  for (const v of solutionVotes.values()) if (!bugs.has(v.bugId)) warnings.push(`Голос агента №${v.byAgent} ссылается на неизвестный баг ${v.bugId}`);
  for (const a of alerts.values()) if (!bugs.has(a.bugId)) warnings.push(`RED LINE ALERT агента №${a.agent} ссылается на неизвестный баг ${a.bugId}`);

  return {
    agents: [...agents.values()].sort((a, b) => a.index - b.index),
    bugs: [...bugs.values()],
    reviews: [...reviews.values()].sort((a, b) => a.agentIndex - b.agentIndex),
    tests: [...tests.values()],
    solutionVotes: [...solutionVotes.values()],
    alerts: [...alerts.values()],
    shots: [...shots.values()],
    groups: [...groups.values()],
    developer: { ...developer, base: stampOf(devFromFile) },
    warnings,
  };
}

export interface Verdict {
  exists: Exists;
  fix: FixVerdict;
  count: number;
}
const scoreOf = (agents: AgentInfo[], index: number) => {
  const s = agents.find((a) => a.index === index)?.score;
  return num(s) && s! >= 1 ? Math.min(10, s!) : 5;
};

/** Сводный вердикт: среднее голосов с весом оценки модели; автор бага за себя не голосует. ≥1.5 → ✅, ≥0.5 → ⚠️, иначе ⛔. */
export function verdictOf(bug: MergedBug, reviews: MergedReview[], agents: AgentInfo[]): Verdict | null {
  const list = reviews.filter((r) => r.bugId === bug.id && r.agentIndex !== bug.authorIndex);
  if (!list.length) return null;
  const total = list.reduce((s, r) => s + scoreOf(agents, r.agentIndex), 0);
  const avg = (f: (r: MergedReview) => number) => list.reduce((s, r) => s + f(r) * scoreOf(agents, r.agentIndex), 0) / total;
  const e = avg((r) => ({ yes: 2, doubt: 1, no: 0 })[r.exists]);
  const f = avg((r) => ({ ok: 2, alt: 1, harm: 0 })[r.fix]);
  return { exists: e >= 1.5 ? "yes" : e >= 0.5 ? "doubt" : "no", fix: f >= 1.5 ? "ok" : f >= 0.5 ? "alt" : "harm", count: list.length };
}

export interface SevVote {
  agent: number;
  sev: number;
  author: boolean;
}
export interface SevResult {
  /** Итоговая серьёзность 0–4 */
  value: number;
  /** Зафиксирована разработчиком */
  fixed: boolean;
  /** Закрыта нулём, но открыта обратно агентами */
  reopened: boolean;
  votes: SevVote[];
  /** Средневзвешенное до округления */
  raw: number;
}

/**
 * Динамическая серьёзность: голоса автора карточки и рецензентов с весом по оценке модели; разработчик может зафиксировать своё значение.
 * 0️⃣ особое: баг, закрытый нулём (от разработчика или общим), любой агент может открыть обратно, оценив его выше 0.
 */
export function severityOf(bug: MergedBug, reviews: MergedReview[], agents: AgentInfo[], dev?: DevState): SevResult {
  const votes: SevVote[] = [{ agent: bug.authorIndex, sev: SEV_TO_LEVEL[bug.severity] ?? 2, author: true }];
  for (const r of reviews) {
    if (r.bugId !== bug.id || r.agentIndex === bug.authorIndex || !num(r.sev)) continue;
    votes.push({ agent: r.agentIndex, sev: Math.max(0, Math.min(4, Math.round(r.sev))), author: false });
  }
  const w = votes.reduce((s, v) => s + scoreOf(agents, v.agent), 0);
  const raw = w ? votes.reduce((s, v) => s + v.sev * scoreOf(agents, v.agent), 0) / w : 2;
  const fixedVal = dev?.devSeverity?.[bug.id];
  const fixed = has(dev?.devSeverity, bug.id) && num(fixedVal);
  const reopened = fixedVal === 0 && raw > 0;          // открыть обратно можно только 0️⃣
  const value = fixed ? (reopened ? Math.max(1, Math.round(raw)) : Math.max(0, Math.min(4, Math.round(fixedVal!)))) : Math.max(0, Math.min(4, Math.round(raw)));
  return { value, fixed, reopened, votes, raw };
}

export interface Seal {
  closed: boolean;
  reason?: string;
  /** Закрыт нулём — может быть открыт обратно агентом */
  byZero?: boolean;
}
/** Закрыт: ✔️, ❌, ⏸️ или серьёзность 0 (от разработчика или общая). */
export function sealOf(marks: Mark[] | undefined, sev: SevResult): Seal {
  if (marks?.includes("done")) return { closed: true, reason: "фикс принят" };
  if (marks?.includes("rejected")) return { closed: true, reason: "фикс отклонён" };
  if (marks?.includes("paused")) return { closed: true, reason: "пауза" };
  if (sev.value === 0) return { closed: true, reason: sev.fixed ? "серьёзность 0 от разработчика" : "общая серьёзность 0", byZero: true };
  return { closed: false };
}

/** Голоса за решение: ofAgent = чьё решение. Автор решения за себя не голосует. */
export function votesFor(bugId: string, ofAgent: number, votes: SolutionVote[]) {
  return votes.filter((v) => v.bugId === bugId && v.ofAgent === ofAgent && v.byAgent !== ofAgent);
}
export const voteScore = (list: SolutionVote[]) => list.reduce((s, v) => s + v.value, 0);
export const alertKey = (bugId: string, agent: number) => `${bugId}|${agent}`;
export const solutionKey = (bugId: string, ofAgent: number) => `${bugId}|${ofAgent}`;

/** У рецензента есть своё решение */
export const hasSolution = (r: MergedReview) => !!r.detail && typeof r.detail.fix === "string" && r.detail.fix.trim().length > 0;

export interface Solution {
  /** Номер агента, чьё это решение: автор карточки или рецензент */
  agent: number;
  name: string | null;
  fix: string;
  before?: string;
  after?: string;
  cause?: string;
  steps?: string[];
  /** Голоса 👍/👎 других агентов */
  score: number;
  voters: { agent: number; value: 1 | -1 }[];
  /** Включён в текст issue: отвергнутые разработчиком исключены */
  eligible: boolean;
  /** Решение разработчика по предложению */
  decision?: "accept" | "reject";
  /** Отзыв: вердикт по решению */
  verdict?: FixVerdict;
}
export interface SolutionPick {
  /** Финальное решение, которое попадает в карточку и issue */
  best: Solution | null;
  /** Лучшее по голосам среди неотвергнутых */
  top: Solution | null;
  /** Решение выбрано разработчиком (подтверждено вручную) */
  manual: boolean;
  /** Решение разработчика по текущему решению */
  decision?: "accept" | "reject";
  /** Голосов за решение нет */
  noVotes: boolean;
  /** Есть другое решение с большим числом голосов (с учётом веса) */
  challenger: Solution | null;
  /** Решение отклонено: нужно новое */
  needsNew: boolean;
  /** Все решения с данными */
  all: Solution[];
  /** Решения, отсортированные по приоритету */
  ranked: Solution[];
}

/**
 * Выбор решения для карточки бага.
 * 1) подтверждённое разработчиком решение, иначе 2) первое по голосам 👍/👎 (при равенстве — авторское, затем раннее),
 * отвергнутые разработчиком исключены. Авторское решение в кандидаты не попадает, если автор не считает его годным (⚠️/⛔).
 */
export function pickSolution(bug: MergedBug, db: Db): SolutionPick {
  const dev = db.developer;
  const info = (i: number) => db.agents.find((a) => a.index === i);
  const make = (agent: number, base: Pick<Solution, "fix" | "before" | "after" | "cause" | "steps" | "verdict">): Solution => {
    const votes = votesFor(bug.id, agent, db.solutionVotes);
    const decision = dev.solutions[solutionKey(bug.id, agent)];
    return { agent, name: info(agent)?.name ?? null, ...base, score: voteScore(votes), voters: votes.map((v) => ({ agent: v.byAgent, value: v.value })), eligible: decision !== "reject", decision };
  };
  const all: Solution[] = [];
  const authorFixOk = !verdictOf(bug, db.reviews, db.agents) || verdictOf(bug, db.reviews, db.agents)!.fix === "ok";
  if (authorFixOk) all.push(make(bug.authorIndex, { fix: bug.fix, before: bug.before, after: bug.after, cause: bug.cause, steps: bug.steps }));
  for (const r of db.reviews.filter((x) => x.bugId === bug.id && x.agentIndex !== bug.authorIndex && hasSolution(x))) {
    all.push(make(r.agentIndex, { fix: r.detail!.fix, before: r.detail!.before, after: r.detail!.after, cause: r.detail!.cause ?? bug.cause, steps: r.detail!.steps ?? bug.steps, verdict: r.fix }));
  }
  const weighted = (s: Solution) => s.voters.reduce((n, v) => n + v.value * scoreOf(db.agents, v.agent), 0);
  const eligible = all.filter((s) => s.eligible);
  const rank = (a: Solution, b: Solution) => weighted(b) - weighted(a) || Number(b.agent === bug.authorIndex) - Number(a.agent === bug.authorIndex) || Number(b.decision === "accept") - Number(a.decision === "accept") || a.agent - b.agent;
  const ranked = [...eligible].sort(rank);
  const rankedAll = [...all].sort((a, b) => Number(b.eligible) - Number(a.eligible) || rank(a, b));
  const top = ranked[0] ?? null;
  const accepted = all.find((s) => s.decision === "accept") ?? null;
  const best = accepted ?? top;
  const noVotes = !!best && best.voters.length === 0;
  const challenger = best && top && top.agent !== best.agent && weighted(top) > weighted(best) ? top : null;
  return { best, top, manual: !!accepted, decision: best?.decision, noVotes, challenger, needsNew: !best, all, ranked: rankedAll };
}

/** Общая карточка, к которой относится баг (если баг объединён) */
export const groupOf = (id: string, groups: MergedGroup[]) => groups.find((g) => g.members.includes(id));
