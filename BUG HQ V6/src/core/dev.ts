// Состояние главного разработчика: операции, слияние патчей, разница для «экспорта только изменённого».
import { canon } from "./merge.ts";
import type { DevOp, DevPatch, DevState, Group, Mark } from "./types.ts";

export const emptyDev = (): DevState => ({
  marks: {}, devSeverity: {}, zeroAt: {}, comments: [], submitted: [], solutions: {}, issueReviews: {}, ignoredAlerts: [], groups: [], agents: {},
});

type Legacy = { issueReview?: Record<string, number>; unset?: string[] };
const EXCLUSIVE: Mark[] = ["done", "rejected", "paused"];
const OPPOSITE: Partial<Record<Mark, Mark>> = { seen: "unseen", unseen: "seen" };

function setMarks(d: DevState, id: string, marks: Mark[]) {
  if (marks.length) d.marks[id] = marks;
  else delete d.marks[id];
}
const toggle = <T>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x]);

/** Все операции разработчика. lastAgent — номер последнего агента (нужен для 0️⃣). */
export function applyOp(state: DevState, op: DevOp, lastAgent: number): DevState {
  const d = structuredClone(state);
  switch (op.type) {
    case "mark": {
      let m = (d.marks[op.bugId] ?? []).filter((x) => x !== op.mark);
      if (op.on) {
        if (EXCLUSIVE.includes(op.mark)) m = m.filter((x) => !EXCLUSIVE.includes(x));
        m = [...m.filter((x) => x !== OPPOSITE[op.mark]), op.mark];
      }
      setMarks(d, op.bugId, m);
      break;
    }
    case "severity":
      delete d.zeroAt[op.bugId];
      if (op.value === null) delete d.devSeverity[op.bugId];
      else {
        d.devSeverity[op.bugId] = op.value;
        if (op.value === 0) d.zeroAt[op.bugId] = lastAgent;
      }
      break;
    case "solution": {
      const key = `${op.bugId}|${op.agent}`;
      if (op.value === null) delete d.solutions[key];
      else {
        if (op.value === "accept") for (const k of Object.keys(d.solutions)) if (k.startsWith(op.bugId + "|") && d.solutions[k] === "accept") delete d.solutions[k];
        d.solutions[key] = op.value;
      }
      break;
    }
    case "issueReview": {
      const l = toggle(d.issueReviews[op.bugId] ?? [], op.agent);
      if (l.length) d.issueReviews[op.bugId] = l;
      else delete d.issueReviews[op.bugId];
      break;
    }
    case "submitted": d.submitted = toggle(d.submitted, op.bugId); break;
    case "alert": d.ignoredAlerts = toggle(d.ignoredAlerts, op.key); break;
    case "comment":
      d.comments.push({ id: `${op.bugId}-${Date.now().toString(36)}-${d.comments.length}`, bugId: op.bugId, text: op.text, date: new Date().toISOString().slice(0, 16).replace("T", " ") + " UTC" });
      break;
    case "deleteComment": d.comments = d.comments.filter((c) => c.id !== op.id); break;
    case "agent": {
      const a = { ...d.agents[op.index] };
      if (op.name !== undefined) { if (op.name.trim()) a.name = op.name.trim(); else delete a.name; }
      if (op.score !== undefined) { if (op.score) a.score = Math.max(1, Math.min(10, op.score)); else delete a.score; }
      d.agents[op.index] = a;
      break;
    }
    case "groupCreate": {
      const members = [...new Set(op.members)].filter((m) => !d.groups.some((g) => g.members.includes(m)));
      let n = 1;
      while (d.groups.some((g) => g.id === `G${n}`)) n++;
      if (members.length >= 2) d.groups.push({ id: `G${n}`, title: op.title, members });
      break;
    }
    case "groupAdd":
      d.groups = d.groups.map((g) => (g.id === op.id && !d.groups.some((x) => x.members.includes(op.bugId)) ? { ...g, members: [...g.members, op.bugId] } : g));
      break;
    case "groupRemove":
      d.groups = d.groups.map((g) => (g.id === op.id ? { ...g, members: g.members.filter((m) => m !== op.bugId) } : g)).filter((g) => g.members.length >= 2);
      break;
    case "groupRename": d.groups = d.groups.map((g) => (g.id === op.id ? { ...g, title: op.title } : g)); break;
    case "groupDelete": d.groups = d.groups.filter((g) => g.id !== op.id); break;
  }
  return d;
}

/** Слияние патча (из импорта или developer.json). Алиасы переводят старые id (N3-01 → B-36). */
export function applyPatch(state: DevState, patch: DevPatch & Legacy, aliases: Record<string, string> = {}, lastAgent = 0): DevState {
  const d = patch.replace ? emptyDev() : structuredClone(state);
  const id = (x: string) => aliases[x] ?? x;
  const key = (k: string) => { const [b, a] = k.split("|"); return `${id(b)}|${a}`; };
  for (const [k, v] of Object.entries(patch.marks ?? {})) setMarks(d, id(k), v);
  for (const [k, v] of Object.entries(patch.devSeverity ?? {})) {
    if (v === null) { delete d.devSeverity[id(k)]; delete d.zeroAt[id(k)]; }
    else {
      // 0 без zeroAt (старый формат): открыть обратно смогут только агенты новее нынешних
      if (v === 0 && d.devSeverity[id(k)] !== 0) d.zeroAt[id(k)] = lastAgent;
      d.devSeverity[id(k)] = v;
    }
  }
  for (const [k, v] of Object.entries(patch.zeroAt ?? {})) d.zeroAt[id(k)] = v;
  const gone = new Set(patch.deletedComments ?? []);
  d.comments = d.comments.filter((c) => !gone.has(c.id));
  for (const c of patch.comments ?? []) if (!d.comments.some((x) => x.id === c.id)) d.comments.push({ ...c, bugId: id(c.bugId) });
  d.submitted = [...new Set([...d.submitted, ...(patch.submitted ?? []).map(id)])].filter((x) => !patch.unsubmitted?.includes(x));
  for (const [k, v] of Object.entries(patch.solutions ?? {})) {
    if (v === null) delete d.solutions[key(k)];
    else d.solutions[key(k)] = v;
  }
  for (const [k, v] of Object.entries(patch.issueReviews ?? {})) {
    if (v.length) d.issueReviews[id(k)] = v;
    else delete d.issueReviews[id(k)];
  }
  d.ignoredAlerts = [...new Set([...d.ignoredAlerts, ...(patch.ignoredAlerts ?? []).map(key)])].filter((x) => !patch.restoredAlerts?.includes(x));
  const groups = new Map<string, Group>(d.groups.map((g) => [g.id, g]));
  for (const g of patch.groups ?? []) {
    const next = { ...g, members: g.members.map(id) };
    const old = groups.get(g.id);
    // Одинаковый id у разных групп из параллельных копий — не затираем, а выдаём новый
    if (old && !old.members.some((m) => next.members.includes(m))) {
      let n = 1;
      while (groups.has(`G${n}`)) n++;
      next.id = `G${n}`;
    }
    for (const [k, other] of groups) if (k !== next.id) {
      const members = other.members.filter((m) => !next.members.includes(m));
      if (members.length < 2) groups.delete(k);
      else groups.set(k, { ...other, members });
    }
    groups.set(next.id, next);
  }
  for (const g of patch.deletedGroups ?? []) groups.delete(g);
  d.groups = [...groups.values()];
  for (const [k, v] of Object.entries(patch.agents ?? {})) d.agents[k] = { ...d.agents[k], ...v };
  // Экспорт из штаба V4: issueReview (один отзыв на баг) и unset (снятые значения)
  for (const [k, v] of Object.entries(patch.issueReview ?? {})) d.issueReviews[id(k)] = [v];
  for (const u of patch.unset ?? []) {
    const [kind, ...rest] = u.split(":");
    const x = rest.join(":");
    if (kind === "mark") delete d.marks[id(x)];
    else if (kind === "sev") { delete d.devSeverity[id(x)]; delete d.zeroAt[id(x)]; }
    else if (kind === "sol") delete d.solutions[key(x)];
    else if (kind === "sub") d.submitted = d.submitted.filter((s) => s !== id(x));
    else if (kind === "ign") d.ignoredAlerts = d.ignoredAlerts.filter((s) => s !== key(x));
    else if (kind === "com") d.comments = d.comments.filter((c) => c.id !== x);
    else if (kind === "grp") d.groups = d.groups.filter((g) => g.id !== x);
  }
  // «?B-NN» — ссылка на баг, которого в этой копии ещё нет: такие записи не сохраняются
  for (const rec of [d.marks, d.devSeverity, d.zeroAt, d.solutions, d.issueReviews]) for (const k of Object.keys(rec)) if (k.startsWith("?")) delete rec[k];
  d.comments = d.comments.filter((c) => !c.bugId.startsWith("?"));
  d.submitted = d.submitted.filter((x) => !x.startsWith("?"));
  d.ignoredAlerts = d.ignoredAlerts.filter((x) => !x.startsWith("?"));
  d.groups = d.groups.map((g) => ({ ...g, members: g.members.filter((m) => !m.startsWith("?")) })).filter((g) => g.members.length >= 2);
  return d;
}

/** Патч, превращающий from в to */
export function diffDev(from: DevState, to: DevState): DevPatch {
  const p: DevPatch = {};
  const keys = (a: object, b: object) => [...new Set([...Object.keys(a), ...Object.keys(b)])];
  const rec = <T>(a: Record<string, T>, b: Record<string, T>, empty: T) => {
    const out: Record<string, T> = {};
    for (const k of keys(a, b)) if (canon(a[k]) !== canon(b[k])) out[k] = b[k] ?? empty;
    return Object.keys(out).length ? out : undefined;
  };
  const minus = (a: string[], b: string[]) => { const l = a.filter((x) => !b.includes(x)); return l.length ? l : undefined; };
  p.marks = rec(from.marks, to.marks, []);
  p.devSeverity = rec<number | null>(from.devSeverity, to.devSeverity, null);
  p.zeroAt = rec(from.zeroAt, to.zeroAt, 0);
  p.solutions = rec<"accept" | "reject" | null>(from.solutions, to.solutions, null);
  p.issueReviews = rec(from.issueReviews, to.issueReviews, []);
  p.agents = rec(from.agents, to.agents, {});
  p.submitted = minus(to.submitted, from.submitted);
  p.unsubmitted = minus(from.submitted, to.submitted);
  p.ignoredAlerts = minus(to.ignoredAlerts, from.ignoredAlerts);
  p.restoredAlerts = minus(from.ignoredAlerts, to.ignoredAlerts);
  const comments = to.comments.filter((c) => !from.comments.some((x) => x.id === c.id));
  if (comments.length) p.comments = comments;
  p.deletedComments = minus(from.comments.map((c) => c.id), to.comments.map((c) => c.id));
  const groups = to.groups.filter((g) => canon(from.groups.find((x) => x.id === g.id)) !== canon(g));
  if (groups.length) p.groups = groups;
  p.deletedGroups = minus(from.groups.map((g) => g.id), to.groups.map((g) => g.id));
  return JSON.parse(JSON.stringify(p));
}
