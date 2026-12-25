// Слияние пакетов агентов в одну базу. Чистые функции без DOM — используются и в UI, и в scripts/check-data.mjs.
import { ALL_MARKS } from "./types";
import { SEV_TO_LEVEL } from "./labels";
import type { AgentInfo, Db, DevState, Exists, FixVerdict, Mark, MergedBug, MergedReview, MergedTest, Pack, SolutionVote } from "./types";

export const emptyDev = (): DevState => ({ marks: {}, devSeverity: {}, comments: [], submitted: [], agents: {}, solutions: {}, ignoredAlerts: [], unset: [] });

const num = (x: unknown): x is number => typeof x === "number" && Number.isFinite(x);

export function normMarks(x: unknown): Mark[] {
  const list = Array.isArray(x) ? x : typeof x === "string" ? [x] : [];
  return list.filter((m): m is Mark => ALL_MARKS.includes(m as Mark));
}

export function mergeDev(base: DevState, extra?: Partial<DevState>): DevState {
  if (!extra) return base;
  const off = new Set(extra.unset ?? []);
  const marks: Record<string, Mark[]> = {};
  for (const [id, v] of Object.entries(base.marks)) if (!off.has("mark:" + id)) marks[id] = v;
  for (const [id, v] of Object.entries(extra.marks ?? {})) marks[id] = normMarks(v);
  const devSeverity: Record<string, number> = {};
  for (const [id, v] of Object.entries(base.devSeverity)) if (!off.has("sev:" + id)) devSeverity[id] = v;
  for (const [id, v] of Object.entries(extra.devSeverity ?? {})) if (num(v)) devSeverity[id] = v;
  const kept = base.comments.filter((c) => !off.has("com:" + c.id));
  const seen = new Set(kept.map((c) => c.id));
  const solutions: DevState["solutions"] = {};
  for (const [k, v] of Object.entries(base.solutions)) if (!off.has("sol:" + k)) solutions[k] = v;
  for (const [k, v] of Object.entries(extra.solutions ?? {})) if (!off.has("sol:" + k)) solutions[k] = v;
  return {
    marks,
    devSeverity,
    comments: [...kept, ...(extra.comments ?? []).filter((c) => !seen.has(c.id) && !off.has("com:" + c.id))],
    submitted: [...new Set([...base.submitted.filter((id) => !off.has("sub:" + id)), ...(extra.submitted ?? [])])],
    agents: { ...base.agents, ...(extra.agents ?? {}) },
    solutions,
    ignoredAlerts: [...new Set([...base.ignoredAlerts.filter((k) => !off.has("ign:" + k)), ...(extra.ignoredAlerts ?? [])])],
    unset: [...new Set([...(base.unset ?? []), ...off])],
  };
}

/**
 * Новое локальное состояние: помечает, что из зафиксированного в проекте разработчик снял.
 * Ключи unset: "mark:<bugId>", "sev:<bugId>", "com:<id>", "sub:<bugId>", "sol:<bugId>|<agent>", "ign:<bugId>|<agent>".
 */
export function withUnset(base: DevState, next: DevState): DevState {
  const off = new Set(next.unset ?? []);
  const flag = (key: string, present: boolean) => (present ? off.delete(key) : off.add(key));
  for (const id of Object.keys(base.marks)) flag("mark:" + id, id in next.marks);
  for (const id of Object.keys(base.devSeverity)) flag("sev:" + id, num(next.devSeverity[id]));
  for (const c of base.comments) flag("com:" + c.id, next.comments.some((x) => x.id === c.id));
  for (const id of base.submitted) flag("sub:" + id, next.submitted.includes(id));
  for (const k of Object.keys(base.solutions)) flag("sol:" + k, k in next.solutions);
  for (const k of base.ignoredAlerts) flag("ign:" + k, next.ignoredAlerts.includes(k));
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
  const warnings: string[] = [];
  let developer = emptyDev();

  const ordered = [...packs].sort((a, b) => (a.agent?.index ?? 999) - (b.agent?.index ?? 999));
  for (const p of ordered) {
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
      // Тот же id с другим заголовком — это другой баг (например, два параллельных агента с одним номером).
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
    developer,
    warnings,
  };
}

export interface Verdict {
  exists: Exists;
  fix: FixVerdict;
  count: number;
}
const weightOf = (agents: AgentInfo[], index: number) => {
  const s = agents.find((a) => a.index === index)?.score;
  return num(s) && s! >= 1 ? Math.min(10, s!) : 5;
};

/**
 * Сводный вердикт по отзывам (автор бага за себя не голосует).
 * Взвешенное среднее по оценке модели: да/ok = 2, сомнение/alt = 1, нет/harm = 0. ≥1.5 → ✅, ≥0.5 → ⚠️, иначе ⛔.
 */
export function verdictOf(bug: MergedBug, reviews: MergedReview[], agents: AgentInfo[]): Verdict | null {
  const list = reviews.filter((r) => r.bugId === bug.id && r.agentIndex !== bug.authorIndex);
  if (!list.length) return null;
  const total = list.reduce((s, r) => s + weightOf(agents, r.agentIndex), 0);
  const avg = (f: (r: MergedReview) => number) => list.reduce((s, r) => s + f(r) * weightOf(agents, r.agentIndex), 0) / total;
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
  votes: SevVote[];
  /** Средневзвешенное до округления */
  raw: number;
}

/** Динамическая серьёзность: голоса автора карточки и рецензентов с весом по оценке модели. Разработчик может зафиксировать своё значение. */
export function severityOf(bug: MergedBug, reviews: MergedReview[], agents: AgentInfo[], dev?: DevState): SevResult {
  const votes: SevVote[] = [{ agent: bug.authorIndex, sev: SEV_TO_LEVEL[bug.severity] ?? 2, author: true }];
  for (const r of reviews) {
    if (r.bugId !== bug.id || r.agentIndex === bug.authorIndex || !num(r.sev)) continue;
    votes.push({ agent: r.agentIndex, sev: Math.max(0, Math.min(4, Math.round(r.sev))), author: false });
  }
  const w = votes.reduce((s, v) => s + weightOf(agents, v.agent), 0);
  const raw = w ? votes.reduce((s, v) => s + v.sev * weightOf(agents, v.agent), 0) / w : 2;
  const fixedVal = dev?.devSeverity?.[bug.id];
  const fixed = num(fixedVal);
  return { value: fixed ? Math.max(0, Math.min(4, Math.round(fixedVal!))) : Math.max(0, Math.min(4, Math.round(raw))), fixed, votes, raw };
}

/** Голоса за решение: ofAgent = чьё решение. Автор решения за себя не голосует. */
export function votesFor(bugId: string, ofAgent: number, votes: SolutionVote[]) {
  return votes.filter((v) => v.bugId === bugId && v.ofAgent === ofAgent && v.byAgent !== ofAgent);
}
export const voteScore = (list: SolutionVote[]) => list.reduce((s, v) => s + v.value, 0);
export const alertKey = (bugId: string, agent: number) => `${bugId}|${agent}`;
export const solutionKey = (bugId: string, ofAgent: number) => `${bugId}|${ofAgent}`;
