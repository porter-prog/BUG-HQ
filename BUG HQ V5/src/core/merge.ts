// Слияние пакетов. Правило одно: ТОЛЬКО ДОБАВЛЕНИЕ. Первая запись с данным ключом выигрывает,
// повторная с другим содержимым отклоняется с предупреждением. Ничего не удаляется и не переписывается.
import type { AgentInfo, Data, Flag, GroupSolution, MergedBug, MergedReview, MergedTest, Pack, Shot, SolutionVote, Alert } from "./types.ts";

export const BUG_ID = /^B-\d{2,}$/;
export const bugNum = (id: string) => Number(id.replace(/\D/g, "")) || 0;
export const nextBugId = (ids: Iterable<string>) => {
  let n = 0;
  for (const id of ids) if (BUG_ID.test(id)) n = Math.max(n, bugNum(id));
  return `B-${String(n + 1).padStart(2, "0")}`;
};

/** Каноническая строка записи (порядок ключей не важен) */
export const canon = (x: unknown): string =>
  Array.isArray(x) ? `[${x.map(canon).join(",")}]`
    : x && typeof x === "object" ? `{${Object.keys(x).sort().filter((k) => (x as Record<string, unknown>)[k] !== undefined).map((k) => `${JSON.stringify(k)}:${canon((x as Record<string, unknown>)[k])}`).join(",")}}`
      : JSON.stringify(x);

/** Все записи пакета с уникальными ключами — для реестра (data/ledger.json) и проверки конфликтов */
export function records(p: Pack): [string, unknown][] {
  const i = p.agent?.index ?? 0;
  return [
    ...(p.bugs ?? []).map((b): [string, unknown] => [`bug:${b.id}`, b]),
    ...(p.reviews ?? []).map((r): [string, unknown] => [`review:${i}|${r.bugId}`, r]),
    ...(p.tests ?? []).map((t): [string, unknown] => [`test:${i}|${t.id}`, t]),
    ...(p.solutionVotes ?? []).map((v): [string, unknown] => [`vote:${v.bugId}|${v.ofAgent}|${v.byAgent}`, v]),
    ...(p.alerts ?? []).map((a): [string, unknown] => [`alert:${a.bugId}|${a.agent}`, a]),
    ...(p.shots ?? []).map((s): [string, unknown] => [`shot:${s.bugId}|${s.file}`, { bugId: s.bugId, file: s.file, agent: s.agent, label: s.label }]),
    ...(p.groupSolutions ?? []).map((g): [string, unknown] => [`group:${i}|${[...g.members].sort().join("+")}`, g]),
  ];
}

export function mergePacks(packs: Pack[], flags: Flag[] = []): Data {
  const agents = new Map<number, AgentInfo>();
  const bugs = new Map<string, MergedBug>();
  const reviews = new Map<string, MergedReview>();
  const tests = new Map<string, MergedTest>();
  const votes = new Map<string, SolutionVote>();
  const alerts = new Map<string, Alert>();
  const shots = new Map<string, Shot>();
  const groups = new Map<string, GroupSolution>();
  const seen = new Map<string, string>();
  const warnings: string[] = [];

  for (const p of packs) {
    const a = p.agent;
    if (!a) continue;
    const old = agents.get(a.index);
    agents.set(a.index, { index: a.index, name: old?.name ?? a.name ?? null, score: old?.score ?? a.score ?? null });
    for (const [key, value] of records(p)) {
      const c = canon(value);
      const prev = seen.get(key);
      if (prev !== undefined) {
        if (prev !== c) warnings.push(`Отклонена попытка переписать запись ${key} (агент №${a.index}) — сохранён оригинал`);
        continue;
      }
      seen.set(key, c);
    }
    for (const b of p.bugs ?? []) if (!bugs.has(b.id)) bugs.set(b.id, { ...b, authorIndex: a.index });
    for (const r of p.reviews ?? []) {
      const k = `${a.index}|${r.bugId}`;
      if (!reviews.has(k)) reviews.set(k, { ...r, agentIndex: a.index, flag: flags.find((f) => f.agent === a.index && f.bugId === r.bugId)?.note });
    }
    for (const t of p.tests ?? []) if (!tests.has(`${a.index}|${t.id}`)) tests.set(`${a.index}|${t.id}`, { ...t, agentIndex: a.index });
    for (const v of p.solutionVotes ?? []) {
      const k = `${v.bugId}|${v.ofAgent}|${v.byAgent}`;
      if (!votes.has(k)) votes.set(k, v);
    }
    for (const x of p.alerts ?? []) if (!alerts.has(`${x.bugId}|${x.agent}`)) alerts.set(`${x.bugId}|${x.agent}`, x);
    for (const s of p.shots ?? []) if (!shots.has(`${s.bugId}|${s.file}`)) shots.set(`${s.bugId}|${s.file}`, { ...s, agent: s.agent ?? a.index });
    for (const g of p.groupSolutions ?? []) groups.set(`${a.index}|${[...g.members].sort().join("+")}`, { ...g, agent: a.index });
  }
  const check = (bugId: string, what: string) => { if (!bugs.has(bugId)) warnings.push(`${what} ссылается на неизвестный баг ${bugId}`); };
  reviews.forEach((r) => check(r.bugId, `Отзыв агента №${r.agentIndex}`));
  votes.forEach((v) => check(v.bugId, `Голос агента №${v.byAgent}`));
  alerts.forEach((x) => check(x.bugId, `RED LINE агента №${x.agent}`));

  return {
    agents: [...agents.values()].sort((x, y) => x.index - y.index),
    bugs: [...bugs.values()].sort((x, y) => bugNum(x.id) - bugNum(y.id)),
    reviews: [...reviews.values()].sort((x, y) => x.agentIndex - y.agentIndex),
    tests: [...tests.values()],
    solutionVotes: [...votes.values()],
    alerts: [...alerts.values()],
    shots: [...shots.values()],
    groupSolutions: [...groups.values()],
    warnings: [...new Set(warnings)],
  };
}

export interface Prepared { pack: Pack; notes: string[]; added: number; skipped: number }

/**
 * Готовит импортируемый пакет к добавлению: сквозные номера B-NN, свободный номер агента при конфликте,
 * агент голосует только от своего имени.
 */
export function preparePack(incoming: Pack, current: Data, currentPacks: Pack[], aliases: Record<string, string>): Prepared {
  const notes: string[] = [];
  const pack: Pack = structuredClone(incoming);
  delete pack.developer;
  if (!pack.agent) return { pack, notes, added: 0, skipped: 0 };
  const existing = new Map<string, string>();
  for (const p of currentPacks) for (const [k, v] of records(p)) if (!existing.has(k)) existing.set(k, canon(v));

  // 1) алиасы старой нумерации и сквозные номера
  const map = new Map<string, string>(Object.entries(aliases));
  const taken = new Set(current.bugs.map((b) => b.id));
  for (const b of pack.bugs ?? []) {
    let id = map.get(b.id) ?? b.id;
    const same = current.bugs.find((x) => x.title === b.title);
    if (same) id = same.id;
    else if (!BUG_ID.test(id) || taken.has(id)) id = nextBugId(taken);
    if (id !== b.id) notes.push(`Баг «${b.id}» получил номер ${id}${same ? " (такой уже есть, дубль не создаётся)" : ""}`);
    map.set(b.id, id);
    taken.add(id);
    b.id = id;
  }
  const re = (id: string) => map.get(id) ?? id;
  pack.reviews?.forEach((r) => (r.bugId = re(r.bugId)));
  pack.solutionVotes?.forEach((v) => (v.bugId = re(v.bugId)));
  pack.alerts?.forEach((a) => (a.bugId = re(a.bugId)));
  pack.shots?.forEach((s) => (s.bugId = re(s.bugId)));
  pack.tests?.forEach((t) => t.bug && (t.bug = re(t.bug)));
  pack.groupSolutions?.forEach((g) => (g.members = g.members.map(re)));

  // 2) номер агента: если под этим номером уже лежит другой отзыв — это другой агент, выдаём следующий номер
  let index = pack.agent.index;
  const own = () => records(pack).filter(([k]) => k.startsWith("review:") || k.startsWith("test:"));
  const holder = current.agents.find((a) => a.index === index);
  const otherName = !!holder?.name && !!pack.agent.name && holder.name.toLowerCase() !== pack.agent.name.toLowerCase();
  if (otherName || own().some(([k, v]) => existing.has(k) && existing.get(k) !== canon(v))) {
    const next = Math.max(0, ...current.agents.map((a) => a.index)) + 1;
    notes.push(`Номер агента №${index} занят другой моделью — пакет получил №${next}`);
    index = next;
    pack.agent.index = next;
  }
  pack.solutionVotes?.forEach((v) => (v.byAgent = index));
  pack.alerts?.forEach((a) => (a.agent = index));
  pack.shots?.forEach((s) => (s.agent = index));
  pack.solutionVotes = pack.solutionVotes?.filter((v) => v.ofAgent !== v.byAgent);

  let added = 0, skipped = 0;
  for (const [k, v] of records(pack)) {
    if (!existing.has(k)) added++;
    else {
      skipped++;
      if (existing.get(k) !== canon(v)) notes.push(`${k}: уже существует — новая версия отклонена, оригинал сохранён`);
    }
  }
  const known = new Set([...current.bugs.map((b) => b.id), ...(pack.bugs ?? []).map((b) => b.id)]);
  for (const r of pack.reviews ?? []) if (!known.has(r.bugId)) notes.push(`Отзыв на неизвестный баг ${r.bugId}`);
  return { pack, notes, added, skipped };
}
