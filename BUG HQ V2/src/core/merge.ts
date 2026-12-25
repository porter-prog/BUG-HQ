// Слияние пакетов агентов в одну базу. Чистые функции без DOM — используются и в UI, и в scripts/check-data.mjs.
import type { AgentInfo, Db, DevState, Exists, FixVerdict, MergedBug, MergedReview, MergedTest, Pack } from "./types";

export const emptyDev = (): DevState => ({ marks: {}, comments: [], submitted: [], agents: {} });

export function mergeDev(base: DevState, extra?: Partial<DevState>): DevState {
  if (!extra) return base;
  const off = new Set(extra.unset ?? []);
  const comments = base.comments.filter((c) => !off.has("com:" + c.id));
  const seen = new Set(comments.map((c) => c.id));
  return {
    marks: { ...Object.fromEntries(Object.entries(base.marks).filter(([id]) => !off.has("mark:" + id))), ...(extra.marks ?? {}) },
    comments: [...comments, ...(extra.comments ?? []).filter((c) => !seen.has(c.id))],
    submitted: [...new Set([...base.submitted.filter((id) => !off.has("sub:" + id)), ...(extra.submitted ?? [])])],
    agents: { ...base.agents, ...(extra.agents ?? {}) },
    unset: [...new Set([...(base.unset ?? []), ...off])],
  };
}

/** Новое локальное состояние: запоминает, что из зафиксированного в проекте разработчик снял. */
export function withUnset(base: DevState, next: DevState): DevState {
  const off = new Set(next.unset ?? []);
  const flag = (key: string, present: boolean) => (present ? off.delete(key) : off.add(key));
  for (const id of Object.keys(base.marks)) flag("mark:" + id, id in next.marks);
  for (const id of base.submitted) flag("sub:" + id, next.submitted.includes(id));
  for (const c of base.comments) flag("com:" + c.id, next.comments.some((x) => x.id === c.id));
  for (const id of Object.keys(next.marks)) off.delete("mark:" + id);
  for (const id of next.submitted) off.delete("sub:" + id);
  return { ...next, unset: [...off] };
}

/**
 * Порядок пакетов важен: более поздние заменяют отзывы/тесты того же агента.
 * Баги никогда не удаляются и не перезаписываются чужим агентом: при совпадении id
 * баг другого автора получает префикс N{номер}-.
 */
export function mergePacks(packs: Pack[]): Db {
  const agents = new Map<number, AgentInfo>();
  const bugs = new Map<string, MergedBug>();
  const reviews = new Map<string, MergedReview>();
  const tests = new Map<string, MergedTest>();
  const warnings: string[] = [];
  let developer = emptyDev();

  const ordered = [...packs].sort((a, b) => (a.agent?.index ?? 999) - (b.agent?.index ?? 999));
  for (const p of ordered) {
    developer = mergeDev(developer, p.developer);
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
    for (const t of p.tests ?? []) {
      tests.set(`${a.index}|${t.id}`, { ...t, bug: t.bug ? remap.get(t.bug) ?? t.bug : undefined, agentIndex: a.index });
    }
  }
  for (const [k, v] of Object.entries(developer.agents)) {
    const a = agents.get(Number(k));
    if (a) agents.set(a.index, { ...a, name: v.name || a.name, score: v.score ?? a.score });
  }
  for (const r of reviews.values()) if (!bugs.has(r.bugId)) warnings.push(`Отзыв агента №${r.agentIndex} ссылается на неизвестный баг ${r.bugId}`);

  return {
    agents: [...agents.values()].sort((a, b) => a.index - b.index),
    bugs: [...bugs.values()],
    reviews: [...reviews.values()].sort((a, b) => a.agentIndex - b.agentIndex),
    tests: [...tests.values()],
    developer,
    warnings,
  };
}

export interface Verdict {
  exists: Exists;
  fix: FixVerdict;
  count: number;
}

/**
 * Сводный вердикт по отзывам (автор бага за себя не голосует).
 * Взвешенное среднее по оценке модели (неизвестная оценка = 5): да/ok = 2, сомнение/alt = 1, нет/harm = 0.
 * ≥1.5 → ✅, ≥0.5 → ⚠️, иначе ⛔.
 */
export function verdictOf(bug: MergedBug, reviews: MergedReview[], agents: AgentInfo[]): Verdict | null {
  const list = reviews.filter((r) => r.bugId === bug.id && r.agentIndex !== bug.authorIndex);
  if (!list.length) return null;
  const weight = (i: number) => agents.find((a) => a.index === i)?.score ?? 5;
  const total = list.reduce((s, r) => s + weight(r.agentIndex), 0);
  const avg = (f: (r: MergedReview) => number) => list.reduce((s, r) => s + f(r) * weight(r.agentIndex), 0) / total;
  const e = avg((r) => ({ yes: 2, doubt: 1, no: 0 })[r.exists]);
  const f = avg((r) => ({ ok: 2, alt: 1, harm: 0 })[r.fix]);
  return { exists: e >= 1.5 ? "yes" : e >= 0.5 ? "doubt" : "no", fix: f >= 1.5 ? "ok" : f >= 0.5 ? "alt" : "harm", count: list.length };
}
