// Выборочный экспорт данных для переноса между параллельными копиями штаба.
// Результат — массив пакетов sonic-qa-pack/1, который принимает «Импорт отчётов».
import { PROJECT, agentOf } from "./labels.ts";
import { testBug } from "./rules.ts";
import type { Db, DevPatch, Pack, Review } from "./types.ts";

export const PARTS = [
  { id: "card", label: "Плашка бага (описание, шаги, причина, исправление)" },
  { id: "reviews", label: "Отзывы агентов (текст и оценка)" },
  { id: "solutions", label: "Свои решения агентов" },
  { id: "votes", label: "Голоса 👍👎" },
  { id: "tests", label: "Проверки (тесты)" },
  { id: "shots", label: "Скриншоты" },
  { id: "alerts", label: "☎️ RED LINE ALERT" },
  { id: "names", label: "Названия моделей" },
  { id: "scores", label: "Индексы интеллекта" },
  { id: "dev", label: "Данные разработчика (отметки, серьёзность, решения, отзывы, «Уже на GitHub», объединения)" },
] as const;
export type Part = (typeof PARTS)[number]["id"];
export interface Selection { bugs: string[]; agents: number[]; parts: Part[] }

export function buildExport(db: Db, sel: Selection): Pack[] {
  const has = (p: Part) => sel.parts.includes(p);
  const bugs = new Set(sel.bugs);
  const all = db.bugs.every((b) => bugs.has(b.id));
  const titles = (ids: string[]) => Object.fromEntries(db.bugs.filter((b) => ids.includes(b.id)).map((b) => [b.id, b.title]));
  const info = (i: number) => {
    const a = agentOf(db.agents, i);
    return { index: i, name: db.dev.agents[i]?.name ?? a.name, score: db.dev.agents[i]?.score ?? a.score };
  };
  const packs: Pack[] = [];
  for (const i of [...sel.agents].sort((a, b) => a - b)) {
    const pack: Pack = { format: "sonic-qa-pack/1", agent: info(i), commit: PROJECT.commit };
    const used = new Set<string>();
    const pick = <T extends { bugId: string }>(list: T[]) => list.filter((x) => bugs.has(x.bugId)).map((x) => (used.add(x.bugId), x));
    if (has("card")) pack.bugs = db.bugs.filter((b) => b.authorIndex === i && bugs.has(b.id)).map(({ authorIndex: _a, ...b }) => (used.add(b.id), b));
    const mine = db.reviews.filter((r) => r.agentIndex === i);
    if (has("reviews")) pack.reviews = pick(mine).map(({ agentIndex: _a, flag: _f, detail, ...r }): Review => (has("solutions") && detail ? { ...r, detail } : r));
    if (has("solutions")) {
      const solo = db.solutions.filter((s) => s.agentIndex === i).map(({ agentIndex: _a, ...s }) => s);
      const fromReviews = has("reviews") ? [] : mine.filter((r) => r.detail).map((r) => ({ bugId: r.bugId, ...r.detail! }));
      pack.solutions = pick([...solo, ...fromReviews]);
    }
    if (has("votes")) pack.solutionVotes = pick(db.solutionVotes.filter((v) => v.byAgent === i));
    if (has("alerts")) pack.alerts = pick(db.alerts.filter((a) => a.agent === i));
    if (has("shots")) pack.shots = pick(db.shots.filter((s) => s.agent === i));
    if (has("tests")) pack.tests = db.tests.filter((t) => t.agentIndex === i && (t.bug ? bugs.has(testBug(db, t) ?? "") : all)).map((x) => { const id = testBug(db, x); if (id) used.add(id); const { agentIndex: _a, ...t } = x; return t; });
    if (has("card")) pack.groupSolutions = db.groupSolutions.filter((g) => g.agent === i && g.members.every((m) => bugs.has(m))).map(({ agent: _a, ...g }) => (g.members.forEach((m) => used.add(m)), g));
    for (const k of ["bugs", "reviews", "solutions", "solutionVotes", "alerts", "shots", "tests", "groupSolutions"] as const) if (!pack[k]?.length) delete pack[k];
    if (Object.keys(pack).length > 3) {
      pack.titles = titles([...used]);
      packs.push(pack);
    }
  }

  const dev: DevPatch = {};
  const only = <T>(rec: Record<string, T>, id: (k: string) => string = (k) => k) => {
    const e = Object.entries(rec).filter(([k]) => bugs.has(id(k)));
    return e.length ? Object.fromEntries(e) : undefined;
  };
  const bugOfKey = (k: string) => k.split("|")[0];
  if (has("dev")) {
    dev.marks = only(db.dev.marks);
    dev.devSeverity = only<number | null>(db.dev.devSeverity);
    dev.zeroAt = only(db.dev.zeroAt);
    dev.solutions = only<"accept" | "reject" | null>(db.dev.solutions, bugOfKey);
    dev.issueReviews = only(db.dev.issueReviews);
    const comments = db.dev.comments.filter((c) => bugs.has(c.bugId));
    if (comments.length) dev.comments = comments;
    const submitted = db.dev.submitted.filter((id) => bugs.has(id));
    if (submitted.length) dev.submitted = submitted;
    const ignored = db.dev.ignoredAlerts.filter((k) => bugs.has(bugOfKey(k)));
    if (ignored.length) dev.ignoredAlerts = ignored;
    const groups = db.dev.groups.filter((g) => g.members.every((m) => bugs.has(m)));
    if (groups.length) dev.groups = groups;
  }
  if (has("names") || has("scores")) {
    const agents = sel.agents.map((i) => {
      const a = info(i);
      return [String(i), { ...(has("names") && a.name ? { name: a.name } : {}), ...(has("scores") && a.score ? { score: a.score } : {}) }] as const;
    }).filter(([, v]) => Object.keys(v).length);
    if (agents.length) dev.agents = Object.fromEntries(agents);
  }
  const clean = JSON.parse(JSON.stringify(dev)) as DevPatch;
  if (Object.keys(clean).length) packs.push({ format: "sonic-qa-pack/1", developer: clean, titles: titles(sel.bugs) });
  return packs;
}
