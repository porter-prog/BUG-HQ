// Слияние пакетов. Правило одно: ТОЛЬКО ДОБАВЛЕНИЕ. Первая запись с данным ключом выигрывает,
// повторная с другим содержимым отклоняется с предупреждением. Ничего не удаляется и не переписывается.
import type { AgentInfo, Data, DevPatch, Flag, GroupSolution, MergedBug, MergedReview, MergedSolo, MergedTest, Pack, Shot, SolutionVote, Alert } from "./types.ts";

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
    ...(p.solutions ?? []).map((s): [string, unknown] => [`solution:${i}|${s.bugId}`, s]),
  ];
}

/** Как records, но отзыв и его решение — две независимые записи (их можно переносить по отдельности) */
export function atoms(p: Pack): [string, unknown][] {
  const i = p.agent?.index ?? 0;
  const out: [string, unknown][] = [];
  for (const [k, v] of records(p)) {
    if (k.startsWith("review:")) {
      const { detail, ...rest } = v as { detail?: object; bugId: string };
      out.push([k, rest]);
      if (detail) out.push([`solution:${i}|${rest.bugId}`, detail]);
    } else if (k.startsWith("solution:")) {
      const { bugId: _drop, ...detail } = v as { bugId: string };
      void _drop;
      out.push([k, detail]);
    } else out.push([k, v]);
  }
  return out;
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
  const solos = new Map<string, MergedSolo>();
  const seen = new Map<string, string>();
  const warnings: string[] = [];

  for (const p of packs) {
    const a = p.agent;
    if (!a) continue;
    const old = agents.get(a.index);
    agents.set(a.index, { index: a.index, name: old?.name ?? a.name ?? null, score: old?.score ?? a.score ?? null });
    for (const [key, value] of atoms(p)) {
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
      const old = reviews.get(k);
      if (!old) reviews.set(k, { ...r, agentIndex: a.index, flag: flags.find((f) => f.agent === a.index && f.bugId === r.bugId)?.note });
      else if (!old.detail && r.detail) reviews.set(k, { ...old, detail: r.detail });
    }
    for (const t of p.tests ?? []) if (!tests.has(`${a.index}|${t.id}`)) tests.set(`${a.index}|${t.id}`, { ...t, agentIndex: a.index });
    for (const v of p.solutionVotes ?? []) {
      const k = `${v.bugId}|${v.ofAgent}|${v.byAgent}`;
      if (!votes.has(k)) votes.set(k, v);
    }
    for (const x of p.alerts ?? []) if (!alerts.has(`${x.bugId}|${x.agent}`)) alerts.set(`${x.bugId}|${x.agent}`, x);
    for (const s of p.shots ?? []) if (!shots.has(`${s.bugId}|${s.file}`)) shots.set(`${s.bugId}|${s.file}`, { ...s, agent: s.agent ?? a.index });
    for (const x of p.solutions ?? []) if (!solos.has(`${a.index}|${x.bugId}`)) solos.set(`${a.index}|${x.bugId}`, { ...x, agentIndex: a.index });
    for (const g of p.groupSolutions ?? []) groups.set(`${a.index}|${[...g.members].sort().join("+")}`, { ...g, agent: a.index });
  }
  // Решение без отзыва присоединяется к отзыву того же агента, когда тот появляется
  for (const [k, x] of solos) {
    const r = reviews.get(k);
    if (!r) continue;
    const { bugId: _b, agentIndex: _a, ...detail } = x;
    void _b; void _a;
    if (!r.detail) reviews.set(k, { ...r, detail });
    solos.delete(k);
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
    solutions: [...solos.values()],
    warnings: [...new Set(warnings)],
  };
}

export interface Prepared { packs: Pack[]; developer: { patch: DevPatch; aliases: Record<string, string> }[]; lines: string[] }

/** Переводит ссылки на номера агентов внутри данных разработчика */
function remapDevAgents(patch: DevPatch, agent: (n: number) => number): DevPatch {
  const p = structuredClone(patch);
  const key = (k: string) => { const [b, a] = k.split("|"); return `${b}|${agent(Number(a))}`; };
  if (p.solutions) p.solutions = Object.fromEntries(Object.entries(p.solutions).map(([k, v]) => [key(k), v]));
  if (p.issueReviews) p.issueReviews = Object.fromEntries(Object.entries(p.issueReviews).map(([k, v]) => [k, v.map(agent)]));
  if (p.agents) p.agents = Object.fromEntries(Object.entries(p.agents).map(([k, v]) => [String(agent(Number(k))), v]));
  if (p.ignoredAlerts) p.ignoredAlerts = p.ignoredAlerts.map(key);
  if (p.restoredAlerts) p.restoredAlerts = p.restoredAlerts.map(key);
  return p;
}

/**
 * Готовит импорт: сквозные номера B-NN, поиск того же бага по названию (копии штаба могли нумеровать по-разному),
 * свободный номер агента при конфликте. Ничего не переписывает — только добавляет новые записи.
 */
export function preparePacks(incoming: Pack[], current: Data, currentPacks: Pack[], aliases: Record<string, string>, devNames: Record<string, { name?: string }> = {}): Prepared {
  const lines: string[] = [];
  const existing = new Map<string, string>();
  for (const p of currentPacks) for (const [k, v] of atoms(p)) if (!existing.has(k)) existing.set(k, canon(v));
  const titleToId = new Map(current.bugs.map((b) => [b.title, b.id]));
  const idToTitle = new Map(current.bugs.map((b) => [b.id, b.title]));
  const packs = incoming.map((p) => structuredClone(p));
  const bugMaps = packs.map(() => new Map<string, string>(Object.entries(aliases)));

  // 1) новые баги получают сквозные номера
  packs.forEach((pack, n) => {
    for (const b of pack.bugs ?? []) {
      const original = b.id;
      let id = aliases[b.id] ?? b.id;
      const same = titleToId.get(b.title);
      if (same) id = same;
      else if (!BUG_ID.test(id) || idToTitle.has(id)) id = nextBugId(idToTitle.keys());
      if (id !== original) lines.push(`Баг «${original}» получил номер ${id}${same ? " (такой уже есть, дубль не создаётся)" : ""}`);
      bugMaps[n].set(original, id);
      titleToId.set(b.title, id);
      if (!idToTitle.has(id)) idToTitle.set(id, b.title);
      b.id = id;
    }
  });
  // 2) ссылки без самой плашки бага находим по названию
  packs.forEach((pack, n) => {
    for (const [id, title] of Object.entries(pack.titles ?? {})) {
      if (bugMaps[n].has(id) && !aliases[id]) continue;
      const found = titleToId.get(title);
      if (found) { if (found !== id) { bugMaps[n].set(id, found); lines.push(`${id} из другой копии = здесь ${found} (по названию)`); } }
      else { bugMaps[n].set(id, `?${id}`); lines.push(`⚠ Нет плашки бага «${title}» (${id}) — сначала импортируйте её; записи по нему пропущены`); }
    }
  });

  // 3) номера агентов
  const nameOf = (i: number) => (devNames[i]?.name ?? current.agents.find((a) => a.index === i)?.name ?? "").toLowerCase();
  const agentMap = new Map<number, number>();
  let maxIndex = Math.max(0, ...current.agents.map((a) => a.index), ...packs.map((p) => p.agent?.index ?? 0));
  packs.forEach((pack, n) => {
    if (!pack.agent || agentMap.has(pack.agent.index)) return;
    const index = pack.agent.index;
    const name = (pack.agent.name ?? "").toLowerCase();
    const re = (id: string) => bugMaps[n].get(id) ?? id;
    const mine = atoms(pack).filter(([k]) => /^(review|test|solution):/.test(k));
    const clash = mine.some(([k, v]) => {
      const [kind, rest] = [k.slice(0, k.indexOf(":")), k.slice(k.indexOf("|") + 1)];
      const key = kind === "test" ? k : `${kind}:${index}|${re(rest)}`;
      const value = kind === "review" ? { ...(v as object), bugId: re(rest) } : v;
      const old = existing.get(key);
      return old !== undefined && kind !== "test" && old !== canon(value);
    });
    const otherName = !!name && !!nameOf(index) && nameOf(index) !== name;
    const sameName = name ? current.agents.find((a) => nameOf(a.index) === name)?.index : undefined;
    if (otherName || (clash && !(name && nameOf(index) === name))) {
      const next = sameName ?? ++maxIndex;
      agentMap.set(index, next);
      lines.push(`Номер агента №${index} занят другой моделью — его данные получили №${next}`);
    } else agentMap.set(index, index);
  });
  const agent = (i: number) => agentMap.get(i) ?? i;

  // 4) переписываем ссылки и отсеиваем то, что уже есть
  const out: Pack[] = [];
  const developer: Prepared["developer"] = [];
  packs.forEach((pack, n) => {
    const map = bugMaps[n];
    const re = (id: string) => map.get(id) ?? id;
    const known = (id: string) => idToTitle.has(id);
    if (pack.developer) developer.push({ patch: remapDevAgents(pack.developer, agent), aliases: Object.fromEntries(map) });
    delete pack.developer;
    delete pack.titles;
    if (!pack.agent) return;
    const index = agent(pack.agent.index);
    pack.agent.index = index;
    const keep = <T extends { bugId: string }>(list: T[] | undefined) => list?.map((x) => ({ ...x, bugId: re(x.bugId) })).filter((x) => {
      if (known(x.bugId)) return true;
      if (!x.bugId.startsWith("?")) lines.push(`⚠ Запись на неизвестный баг ${x.bugId} пропущена`);
      return false;
    });
    pack.reviews = keep(pack.reviews);
    pack.solutions = keep(pack.solutions);
    pack.solutionVotes = keep(pack.solutionVotes)?.map((v) => ({ ...v, byAgent: index, ofAgent: agent(v.ofAgent) })).filter((v) => v.ofAgent !== v.byAgent);
    pack.alerts = keep(pack.alerts)?.map((a) => ({ ...a, agent: index }));
    pack.shots = keep(pack.shots)?.map((s) => ({ ...s, agent: index }));
    pack.tests = pack.tests?.map((t) => (t.bug ? { ...t, bug: re(t.bug) } : t)).filter((t) => !t.bug || !(t.bug.startsWith("?") || (BUG_ID.test(t.bug) && !known(t.bug))));
    pack.groupSolutions = pack.groupSolutions?.map((g) => ({ ...g, members: g.members.map(re) })).filter((g) => g.members.every(known));
    const items = atoms(pack);
    let added = 0, skipped = 0;
    for (const [k, v] of items) {
      const old = existing.get(k);
      if (old === undefined) { added++; existing.set(k, canon(v)); }
      else { skipped++; if (old !== canon(v)) lines.push(`${k}: уже существует — новая версия отклонена, оригинал сохранён`); }
    }
    // Имя/оценка модели без других записей тоже переносятся
    const holder = current.agents.find((a) => a.index === index);
    const newInfo = (!!pack.agent.name && !holder?.name) || (!!pack.agent.score && !holder?.score);
    if (items.length || newInfo) lines.push(`Агент №${index}: новых записей ${added}, уже есть ${skipped}${newInfo ? ", имя/оценка модели добавлены" : ""}`);
    if (added || newInfo) out.push(pack);
  });
  return { packs: out, developer, lines: [...new Set(lines)] };
}
