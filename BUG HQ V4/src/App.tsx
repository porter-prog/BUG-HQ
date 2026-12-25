import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import hero from "./assets/hero.jpg";
import { BugCard } from "./components/BugCard";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ExchangePanel, type Tab } from "./components/ExchangePanel";
import { GroupCard, type ListItem } from "./components/GroupCard";
import { NO_FILTERS, Sidebar, type Filters } from "./components/Sidebar";
import { TestsTable } from "./components/TestsTable";
import { bugToMarkdown, copyText, download, groupToMarkdown, loadDev, loadImported, saveDev, saveImported } from "./core/io";
import { CATEGORIES, PROJECT, agentTitle, levelLabel } from "./core/labels";
import { alertKey, mergeDev, mergePacks, pickSolution, severityOf, solutionKey, stampOf, verdictOf, withUnset, type SevResult } from "./core/merge";
import { BUNDLED, BUNDLE_ERRORS, NEXT_AGENT_SLOT, SUITES } from "./core/packs";
import type { Alert, DevComment, DevState, Mark, MergedBug, MergedReview, Pack } from "./core/types";

const NO_COMMENTS: DevComment[] = [];
const NO_REVIEWS: MergedReview[] = [];
const NO_ALERTS: Alert[] = [];
const NO_MARKS: Mark[] = [];

/** Обзор: открытые и закрытые нулём сверху; принятые, отклонённые и на паузе — внизу. */
type View = "open" | "closed";
const rankOf = (marks: Mark[] | undefined) => (marks?.some((m) => m === "done" || m === "rejected" || m === "paused") ? 1 : 0);

function Report() {
  // Отметки из src/data/packs — база; то, что сделано в этом браузере, имеет приоритет.
  const [local, setLocal] = useState<DevState>(loadDev);
  const [imported, setImported] = useState<Pack[]>(loadImported);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showCode, setShowCode] = useState(true);
  const [view, setView] = useState<View>("open");
  const [panel, setPanel] = useState<Tab | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [storageOk, setStorageOk] = useState(true);
  const timer = useRef<number | undefined>(undefined);

  const base = useMemo(() => mergePacks([...BUNDLED, ...imported]), [imported]);
  const dev = useMemo(() => mergeDev(base.developer, local), [base, local]);
  const db = useMemo(() => {
    const agents = base.agents.map((a) => ({ ...a, name: dev.agents[a.index]?.name || a.name, score: dev.agents[a.index]?.score ?? a.score }));
    return { ...base, agents, developer: dev };
  }, [base, dev]);

  useEffect(() => setStorageOk(saveDev(local)), [local]);
  useEffect(() => { saveImported(imported); }, [imported]);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const showToast = useCallback((t: string) => {
    setToast(t);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  // Изменения хранятся как «что добавил / снял в этом браузере» относительно данных проекта: снятие остаётся снятым после перезагрузки.
  const baseDev = useRef(base.developer);
  baseDev.current = base.developer;
  const change = useCallback((fn: (d: DevState) => DevState) => setLocal((l) => {
    const b = baseDev.current;
    const next = fn(mergeDev(b, l));
    const off = new Set(next.unset ?? []);
    const flag = (key: string, present: boolean) => (present ? off.delete(key) : off.add(key));
    for (const id of Object.keys(b.marks)) flag("mark:" + id, id in next.marks);
    for (const id of Object.keys(b.devSeverity)) flag("sev:" + id, id in next.devSeverity);
    for (const c of b.comments) flag("com:" + c.id, next.comments.some((x) => x.id === c.id));
    for (const id of b.submitted) flag("sub:" + id, next.submitted.includes(id));
    for (const k of Object.keys(b.solutions)) flag("sol:" + k, k in next.solutions);
    for (const k of b.ignoredAlerts) flag("ign:" + k, next.ignoredAlerts.includes(k));
    for (const g of b.groups) flag("grp:" + g.id, next.groups.some((x) => x.id === g.id));
    for (const k of Object.keys(b.issueReview)) flag("rev:" + k, k in next.issueReview);
    for (const k of b.issueSkip) flag("skip:" + k, next.issueSkip.includes(k));
    return withUnset(b, { ...next, unset: [...off], base: l.base ?? stampOf(b) });
  }), []);
  const fresh = (d: DevState): DevState => ({ ...d, base: d.base ?? stampOf(baseDev.current) });

  const onMark = useCallback((id: string, m: Mark) => change((d0) => {
    const d = fresh(d0);
    const cur = d.marks[id] ?? [];
    let next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
    // ✔️ и ❌ взаимоисключающие: принятый фикс не может быть одновременно отклонён.
    if (m === "done") next = next.filter((x) => x !== "rejected");
    if (m === "rejected") next = next.filter((x) => x !== "done");
    const marks = { ...d.marks };
    if (next.length) marks[id] = next; else delete marks[id];
    return { ...d, marks };
  }), [change]);
  const onSeverity = useCallback((id: string, n: number | null) => change((d0) => {
    const d = fresh(d0);
    const devSeverity = { ...d.devSeverity };
    if (n === null) delete devSeverity[id]; else devSeverity[id] = n;
    return { ...d, devSeverity };
  }), [change]);
  const onSolution = useCallback((id: string, ofAgent: number, v: "accept" | "reject" | null) => change((d0) => {
    const d = fresh(d0);
    const solutions = { ...d.solutions };
    const k = solutionKey(id, ofAgent);
    if (v === null) delete solutions[k]; else solutions[k] = v;
    // Решение вручную можно выбрать только из существующих; подтверждённое решение заменяет прежнее подтверждение.
    if (v === "accept") for (const key of Object.keys(solutions)) if (key.startsWith(id + "|") && key !== k) delete solutions[key];
    return { ...d, solutions };
  }), [change]);
  const onIgnoreAlert = useCallback((id: string, agent: number) => change((d0) => {
    const d = fresh(d0);
    const k = alertKey(id, agent);
    return { ...d, ignoredAlerts: d.ignoredAlerts.includes(k) ? d.ignoredAlerts.filter((x) => x !== k) : [...d.ignoredAlerts, k] };
  }), [change]);
  const onSubmitted = useCallback((id: string) => change((d0) => {
    const d = fresh(d0);
    return { ...d, submitted: d.submitted.includes(id) ? d.submitted.filter((x) => x !== id) : [...d.submitted, id] };
  }), [change]);
  const onComment = useCallback((bugId: string, text: string) => change((d0) => {
    const d = fresh(d0);
    return { ...d, comments: [...d.comments, { id: `${bugId}-${Date.now().toString(36)}`, bugId, text, date: new Date().toLocaleString("ru-RU") }] };
  }), [change]);
  const onDeleteComment = useCallback((id: string) => change((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== id) })), [change]);
  const onAgent = useCallback((i: number, patch: { name?: string; score?: number }) => change((d0) => {
    const d = fresh(d0);
    return { ...d, agents: { ...d.agents, [i]: { ...d.agents[i], ...patch } } };
  }), [change]);
  const onIssueReview = useCallback((id: string, agent: number | null) => change((d0) => {
    const d = fresh(d0);
    const issueReview = { ...d.issueReview };
    if (agent === null || issueReview[id] === agent) delete issueReview[id]; else issueReview[id] = agent;
    const sol = pickSolution(db.bugs.find((b) => b.id === id)!, db).best;
    const k = sol ? solutionKey(id, sol.agent) : "";
    return { ...d, issueReview, issueSkip: k ? d.issueSkip.filter((x) => x !== k) : d.issueSkip };
  }), [change, db]);
  const onIssueSkip = useCallback((id: string, agent: number) => change((d0) => {
    const d = fresh(d0);
    const k = solutionKey(id, agent);
    return { ...d, issueSkip: d.issueSkip.includes(k) ? d.issueSkip.filter((x) => x !== k) : [...d.issueSkip, k] };
  }), [change]);
  const onExported = useCallback(() => setLocal((l) => ({ ...l, exportedAt: Date.now(), base: l.base ?? stampOf(baseDev.current) })), []);
  const onResetTurn = useCallback(() => setLocal((l) => ({ ...l, exportedAt: Date.now(), base: stampOf(baseDev.current) })), []);

  const reviewsBy = useMemo(() => {
    const m = new Map<string, MergedReview[]>();
    for (const r of db.reviews) m.set(r.bugId, [...(m.get(r.bugId) ?? []), r]);
    return m;
  }, [db.reviews]);
  const commentsBy = useMemo(() => {
    const m = new Map<string, DevComment[]>();
    for (const c of dev.comments) m.set(c.bugId, [...(m.get(c.bugId) ?? []), c]);
    return m;
  }, [dev.comments]);
  const alertsBy = useMemo(() => {
    const m = new Map<string, Alert[]>();
    for (const a of db.alerts) if (!dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent))) m.set(a.bugId, [...(m.get(a.bugId) ?? []), a]);
    return m;
  }, [db.alerts, dev.ignoredAlerts]);
  const sevMap = useMemo(() => {
    const m = new Map<string, SevResult>();
    for (const b of db.bugs) m.set(b.id, severityOf(b, db.reviews, db.agents, dev));
    return m;
  }, [db, dev]);
  const sevOf = useCallback((id: string): SevResult => sevMap.get(id) ?? { value: 2, fixed: false, reopened: false, votes: [], raw: 2 }, [sevMap]);

  const bugById = useMemo(() => new Map(db.bugs.map((b) => [b.id, b])), [db.bugs]);
  const groupByMember = useMemo(() => {
    const m = new Map<string, (typeof db.groups)[number]>();
    for (const g of db.groups) for (const id of g.members) m.set(id, g);
    return m;
  }, [db.groups]);
  const alertsOfGroup = useCallback((members: string[]) => members.flatMap((id) => alertsBy.get(id) ?? []), [alertsBy]);
  const marksOfGroup = useCallback((members: string[]): Mark[] => [...new Set(members.flatMap((id) => dev.marks[id] ?? []))], [dev.marks]);
  /** Решение по группе: принят, отклонён или пауза у всех её багов; либо все они на 0 */
  const groupClosed = useCallback((members: string[]) => {
    const all = (m: Mark) => members.every((id) => (dev.marks[id] ?? []).includes(m));
    return all("done") || all("rejected") || all("paused") || members.every((id) => sevOf(id).value === 0);
  }, [dev.marks, sevOf]);

  const matches = useCallback((b: MergedBug) => {
    const q = filters.q.trim().toLowerCase();
    const marks = dev.marks[b.id] ?? [];
    const sev = sevOf(b.id).value;
    return (
      (filters.sev === "all" || b.severity === filters.sev) &&
      (filters.level === "all" || sev === filters.level) &&
      (filters.cat === "all" || b.category === filters.cat) &&
      (!filters.author || b.authorIndex === filters.author) &&
      (filters.verdict === "all" || verdictOf(b, db.reviews, db.agents)?.exists === filters.verdict) &&
      (filters.mark === "all" || (filters.mark === "none" ? marks.length === 0 : marks.includes(filters.mark))) &&
      (!q || [b.id, b.title, b.summary, b.cause, ...b.files].join(" ").toLowerCase().includes(q))
    );
  }, [filters, dev.marks, sevOf, db.reviews, db.agents]);

  const severityRank = (sev: SevResult) => (sev.fixed ? sev.value : 1 + sev.value);
  const items = useMemo((): ListItem[] => {
    const out: ListItem[] = [];
    for (const g of db.groups) {
      const members = g.members.map((id) => bugById.get(id)).filter((b): b is MergedBug => !!b);
      if (members.some(matches)) out.push({ kind: "group", group: g, members });
    }
    for (const b of db.bugs) if (!groupByMember.has(b.id) && matches(b)) out.push({ kind: "bug", bug: b });
    const idOf = (i: ListItem) => (i.kind === "bug" ? i.bug.id : i.group.id);
    const membersOf = (i: ListItem) => (i.kind === "bug" ? [i.bug.id] : i.group.members);
    const marksOf = (i: ListItem) => marksOfGroup(membersOf(i));
    const sevOfItem = (i: ListItem) => Math.max(...membersOf(i).map((id) => sevOf(id).value));
    const score = (i: ListItem) => {
      const ms = marksOf(i);
      if (ms.includes("deep")) return 0;
      if (ms.includes("recheck")) return 1;
      return 2 + severityRank({ ...sevOf(membersOf(i)[0]), value: sevOfItem(i) });
    };
    const minId = (i: ListItem) => [...membersOf(i)].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))[0];
    return out.sort((a, b) => score(a) - score(b) || minId(a).localeCompare(minId(b), undefined, { numeric: true }) || idOf(a).localeCompare(idOf(b)));
  }, [db.groups, db.bugs, bugById, groupByMember, matches, marksOfGroup, sevOf]);

  const isClosedItem = useCallback((i: ListItem) => (i.kind === "bug" ? rankOf(dev.marks[i.bug.id]) === 1 : groupClosed(i.group.members)), [dev.marks, groupClosed]);
  const openItems = items.filter((i) => !isClosedItem(i));
  const closedItems = items.filter(isClosedItem);
  const shown = view === "open" ? [...openItems, ...closedItems] : [...closedItems, ...openItems];
  // Отметка поставилась — карточка не должна уехать из-под курсора: переносим в список только по кнопке.
  const [settled, setSettled] = useState<Set<string> | null>(null);
  useEffect(() => setSettled(null), [view]);
  const itemKey = (i: ListItem) => (i.kind === "bug" ? i.bug.id : i.group.id);
  const viewItems = useMemo(() => {
    if (!settled) return shown;
    const same = shown.filter((i) => settled.has(itemKey(i)));
    const rest = shown.filter((i) => !settled.has(itemKey(i)));
    return view === "open" ? [...same.filter((i) => !isClosedItem(i)), ...rest, ...same.filter(isClosedItem)] : [...same.filter(isClosedItem), ...rest, ...same.filter((i) => !isClosedItem(i))];
  }, [shown, settled, view, isClosedItem]);
  const settle = useCallback((key: string) => setSettled((s) => new Set([...(s ?? shown.map(itemKey)), key])), [shown]);

  const openBug = useCallback((id: string) => {
    setFilters(NO_FILTERS);
    setView("open");
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const g = groupByMember.get(id);
      if (g) document.getElementById(`group-${g.id}`)?.querySelector<HTMLButtonElement>(`button[aria-expanded]`)?.getAttribute("aria-expanded") === "false" && document.getElementById(`group-${g.id}`)?.querySelector<HTMLButtonElement>("button[aria-expanded]")?.click();
      requestAnimationFrame(() => document.getElementById(`bug-${id}`)?.scrollIntoView({ behavior: "smooth" }));
    }));
  }, [groupByMember]);

  // ---- объединение карточек ----
  const addGroup = (title: string, members: string[]) => {
    let n = 1;
    while (db.groups.some((g) => g.id === `G${n}`)) n++;
    change((d0) => { const d = fresh(d0); return { ...d, groups: [...d.groups, { id: `G${n}`, title, members }] }; });
    showToast(`Общая карточка создана: ${members.join(" + ")}`);
  };
  const onMerge = (id: string, target: string) => {
    const a = bugById.get(id), b = bugById.get(target);
    if (!a || !b || id === target) return;
    addGroup(`${a.title.split(":")[0]} и ${b.title.split(":")[0]}`, [id, target]);
  };
  const onMergeInto = (groupId: string, bugId: string) => {
    const g = db.groups.find((x) => x.id === groupId);
    if (!g || !bugId || g.members.includes(bugId)) return;
    const rest = dev.groups.filter((x) => x.id !== groupId);
    change((d0) => { const d = fresh(d0); return { ...d, groups: [...rest, { id: groupId, title: g.title, members: [...g.members, bugId] }] }; });
    showToast(`${bugId} добавлен в общую карточку`);
  };
  const onUngroup = (id: string) => {
    change((d) => ({ ...d, groups: d.groups.filter((x) => x.id !== id) }));
    showToast("Карточки снова отдельные");
  };
  const onRename = (id: string, title: string) => {
    const g = db.groups.find((x) => x.id === id);
    if (!g) return;
    const rest = dev.groups.filter((x) => x.id !== id);
    change((d0) => { const d = fresh(d0); return { ...d, groups: [...rest, { id, title, members: g.members }] }; });
  };
  const mergeOptionsFor = useCallback((id: string) => db.bugs.filter((b) => b.id !== id && !groupByMember.has(b.id)).map((b) => ({ id: b.id, title: b.title })), [db.bugs, groupByMember]);

  const setF = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const deepItems = db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes("deep") && rankOf(dev.marks[b.id]) === 0);
  const recheckItems = db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes("recheck") && rankOf(dev.marks[b.id]) === 0);
  const activeAlerts = db.alerts.filter((a) => !dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent)));
  const verdicts = db.bugs.map((b) => verdictOf(b, db.reviews, db.agents));
  const reviewed = verdicts.filter(Boolean).length;
  const count = (e: string, f?: string) => verdicts.filter((v) => v?.exists === e && (!f || v.fix === f)).length;
  const sevDist = [0, 1, 2, 3, 4].map((n) => db.bugs.filter((b) => sevOf(b.id).value === n).length);
  const pendingNames = db.agents.filter((a) => !a.name && !a.score && (a.index === NEXT_AGENT_SLOT || db.reviews.some((r) => r.agentIndex === a.index) || db.bugs.some((b) => b.authorIndex === a.index)));
  const openCount = db.bugs.filter((b) => rankOf(dev.marks[b.id]) === 0 && sevOf(b.id).value !== 0).length;

  const downloadAll = () => download("SONIC_BUG_REPORT.md", [`# Bug report ${PROJECT.repo} @ ${PROJECT.commit}`, ...db.bugs.map((b) => bugToMarkdown(b, db)), ...db.groups.map((g) => groupToMarkdown(g, db))].join("\n\n---\n\n"), "text/markdown;charset=utf-8");
  const copyOpen = async () => {
    const parts: string[] = [];
    const covered = new Set<string>();
    for (const g of db.groups) if (!groupClosed(g.members) && !g.members.every((id) => dev.submitted.includes(id))) { parts.push(groupToMarkdown(g, db)); g.members.forEach((id) => covered.add(id)); }
    for (const b of db.bugs) if (!covered.has(b.id) && rankOf(dev.marks[b.id]) === 0 && sevOf(b.id).value !== 0 && !dev.submitted.includes(b.id) && verdictOf(b, db.reviews, db.agents)?.exists !== "no") parts.push(bugToMarkdown(b, db));
    const ok = await copyText(parts.join("\n\n---\n\n"));
    showToast(ok ? `Скопировано issues: ${parts.length}` : "Буфер недоступен — скачайте .md");
  };

  const sevCallbacks = useMemo(() => ({
    onMark, onSeverity, onSubmitted, onComment, onDeleteComment, onSolution, onIssueReview, onIssueSkip, onIgnoreAlert, onToast: showToast,
  }), [onMark, onSeverity, onSubmitted, onComment, onDeleteComment, onSolution, onIssueReview, onIssueSkip, onIgnoreAlert, showToast]);

  return (
    <div className="min-h-screen pb-24">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto grid max-w-[1320px] items-center gap-8 px-4 py-8 md:px-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-[0.18em] text-blue-deep">Координационный штаб QA · {PROJECT.repo} · <span className="num normal-case">{PROJECT.commit}</span></div>
            <h1 className="mt-4" aria-label="Total Bug Report">
              <span className="stroke-title text-[clamp(40px,6vw,76px)]" aria-hidden="true" data-text="TOTAL BUG">TOTAL BUG</span>
              <span className="stroke-title text-[clamp(40px,6vw,76px)]" aria-hidden="true" data-text="REPORT">REPORT</span>
            </h1>
            <div className="mt-5 flex flex-wrap gap-2 text-sm">
              {db.agents.map((a) => (
                <button key={a.index} type="button" onClick={() => setPanel("agents")} className="rounded-xl border border-line bg-white/80 px-3 py-2 text-left hover:border-ink-3">
                  <b>{agentTitle(a)}</b> <span className="num text-ink-3">{a.score ?? "—"}/10</span>
                  <span className="block text-xs text-ink-2">{db.reviews.some((r) => r.agentIndex === a.index) || db.bugs.some((b) => b.authorIndex === a.index) ? `отзывов ${db.reviews.filter((r) => r.agentIndex === a.index).length} · багов ${db.bugs.filter((b) => b.authorIndex === a.index).length}` : "ожидается"}</span>
                </button>
              ))}
            </div>
            <nav className="mt-5 flex flex-wrap gap-2 text-sm font-bold">
              <a href="#bugs" className="rounded-xl bg-blue px-4 py-2 text-white hover:bg-blue-deep">Баги: {db.bugs.length}</a>
              <a href="#tests" className="rounded-xl border border-line bg-white px-4 py-2 hover:bg-paper-2">Тесты: {db.tests.length}</a>
              <button type="button" onClick={() => setPanel("import")} className="rounded-xl border border-line bg-white px-4 py-2 hover:bg-paper-2">Импорт отчётов</button>
              <button type="button" onClick={() => setPanel("export")} className="rounded-xl border border-line bg-white px-4 py-2 hover:bg-paper-2">Экспорт оценки</button>
              <button type="button" onClick={downloadAll} className="rounded-xl border border-line bg-white px-4 py-2 hover:bg-paper-2">Отчёт .md</button>
              <button type="button" onClick={copyOpen} className="rounded-xl border border-line bg-white px-4 py-2 hover:bg-paper-2">Копировать открытые issues</button>
            </nav>
          </div>
          <img src={hero} alt="Low-poly пейзаж: холмы, петля, золотые кольца" className="hidden aspect-[4/3] w-full rounded-2xl border-4 border-white object-cover shadow-xl lg:block lg:rotate-2" />
        </div>
      </header>

      <main className="mx-auto grid max-w-[1320px] gap-7 px-4 py-7 md:px-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <Sidebar f={filters} set={setF} agents={db.agents} shown={items.reduce((n, i) => n + (i.kind === "bug" ? 1 : i.members.length), 0)} total={db.bugs.length} reviewed={reviewed} showCode={showCode} onShowCode={setShowCode} />
        <div className="min-w-0 space-y-6">
          {[...BUNDLE_ERRORS, ...db.warnings].length > 0 && <div role="alert" className="rounded-xl bg-crit/10 p-3 text-sm text-crit">{[...BUNDLE_ERRORS, ...db.warnings].map((w, i) => <div key={i}>{w}</div>)}</div>}
          {!storageOk && <div role="alert" className="rounded-xl bg-crit/10 p-3 text-sm font-bold text-crit">Браузер не даёт сохранять данные: перед закрытием вкладки обязательно сделайте экспорт.</div>}

          {activeAlerts.map((a) => (
            <div key={`${a.bugId}|${a.agent}`} role="alert" className="rounded-2xl border-2 border-crit bg-crit/10 p-4">
              <div className="font-black text-crit">☎️ RED LINE ALERT · {a.bugId} · агент №{a.agent}</div>
              <p className="mt-1 text-[15px]">{a.text}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button type="button" onClick={() => openBug(a.bugId)} className="rounded-lg bg-crit px-3 py-1 text-sm font-bold text-white">Открыть баг</button>
                <button type="button" onClick={() => onIgnoreAlert(a.bugId, a.agent)} className="rounded-lg border border-crit/40 bg-white px-3 py-1 text-sm font-bold text-crit">Снять алерт</button>
              </div>
            </div>
          ))}

          {deepItems.length > 0 && (
            <div className="rounded-2xl border-2 border-blue bg-blue-soft p-4">
              <b>🔬 Приоритет для агентов:</b> работать только по {deepItems.map((b) => <button key={b.id} type="button" onClick={() => openBug(b.id)} className="num mx-1 rounded bg-blue px-2 py-0.5 text-sm font-bold text-white">{b.id}</button>)}
            </div>
          )}
          {recheckItems.length > 0 && (
            <div className="rounded-2xl border-2 border-blue/50 bg-white/80 p-4">
              <b>📝 Повторная проверка — готово ли решение к отправке:</b>{" "}
              {recheckItems.map((b) => <button key={b.id} type="button" onClick={() => openBug(b.id)} className="num mx-1 rounded bg-ink px-2 py-0.5 text-sm font-bold text-paper hover:bg-ink-2">{b.id}</button>)}
            </div>
          )}

          <section aria-label="Итоги" className="rounded-2xl border border-line bg-white/80 p-4">
            <div className="flex flex-wrap gap-x-6 gap-y-2">
              <div><span className="num text-2xl font-black">{count("yes", "ok")}</span> ✅✅ <span className="text-sm text-ink-2">подтверждены вместе с решением</span></div>
              <div><span className="num text-2xl font-black">{count("yes", "alt") + count("yes", "harm")}</span> ✅⚠️ <span className="text-sm text-ink-2">баг есть, решение спорное</span></div>
              <div><span className="num text-2xl font-black">{count("doubt")}</span> ⚠️ <span className="text-sm text-ink-2">под вопросом</span></div>
              <div><span className="num text-2xl font-black">{count("no")}</span> ⛔ <span className="text-sm text-ink-2">бага нет</span></div>
              <div><span className="num text-2xl font-black">{db.bugs.length - reviewed}</span> <span className="text-sm text-ink-2">ждут отзывов</span></div>
            </div>
            <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-1 text-sm">
              <b className="text-ink-3">Открытых: {openCount} из {db.bugs.length}</b>
              {sevDist.map((n, i) => <span key={i} className="num" title={levelLabel(i).label}>{i === 0 ? "0️⃣" : `${i}️⃣`} {n}</span>)}
              <span className="text-ink-3">серьёзность: средняя по оценкам агентов; 🔒 — зафиксирована разработчиком; 0️⃣ закрывает баг, но агент может открыть его обратно</span>
            </div>
            <p className="mt-2 text-xs text-ink-3">Первый значок — есть ли баг, второй — годится ли решение автора (✅ да · ⚠️ спорно / есть лучше · ⛔ нет или навредит). Сводный значок — среднее по отзывам с весом оценки модели; автор за себя не голосует.</p>
          </section>

          <section id="bugs">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-2xl font-black">Баги</h2>
              <div className="flex gap-1 rounded-xl border border-line bg-white/80 p-1 text-sm font-bold" role="tablist" aria-label="Порядок списка">
                <button type="button" role="tab" aria-selected={view === "open"} onClick={() => setView("open")} className={`rounded-lg px-3 py-1.5 ${view === "open" ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2"}`}>Открытые сначала <span className="num font-normal opacity-70">{openItems.length}</span></button>
                <button type="button" role="tab" aria-selected={view === "closed"} onClick={() => setView("closed")} className={`rounded-lg px-3 py-1.5 ${view === "closed" ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2"}`}>Закрытые сначала <span className="num font-normal opacity-70">{closedItems.length}</span></button>
              </div>
            </div>
            <div className="mt-4 space-y-4">
              {viewItems.map((it, idx) => (
                <div key={itemKey(it)}>
                  {view === "open" && idx === openItems.length && closedItems.length > 0 && openItems.length > 0 && (
                    <div className="mb-4 mt-6 flex items-center gap-3 text-xs font-extrabold uppercase tracking-wider text-ink-3"><span>Принятые, отклонённые и на паузе</span><span className="h-px flex-1 bg-line" /></div>
                  )}
                  {it.kind === "bug" ? (
                    <BugCard bug={it.bug} db={db} reviews={reviewsBy.get(it.bug.id) ?? NO_REVIEWS} comments={commentsBy.get(it.bug.id) ?? NO_COMMENTS} marks={dev.marks[it.bug.id] ?? NO_MARKS} sev={sevOf(it.bug.id)}
                      alerts={alertsBy.get(it.bug.id) ?? NO_ALERTS} submitted={dev.submitted.includes(it.bug.id)} showCode={showCode} mergeOptions={mergeOptionsFor(it.bug.id)}
                      {...sevCallbacks} onMark={(id, m) => { onMark(id, m); if (m === "done" || m === "rejected" || m === "paused") settle(id); }} onMerge={onMerge} />
                  ) : (
                    <GroupCard group={it.group} members={it.members} db={db} reviews={NO_REVIEWS} comments={NO_COMMENTS} marks={marksOfGroup(it.group.members)} sev={sevOf(it.members[0].id)} sevOf={sevOf}
                      alerts={alertsOfGroup(it.group.members)} submitted={false} showCode={showCode} mergeOptionsFor={mergeOptionsFor} onUngroup={onUngroup} onRename={onRename} onMergeInto={onMergeInto} onOpenBug={openBug}
                      {...sevCallbacks} onMark={(id, m) => { onMark(id, m); if (m === "done" || m === "rejected" || m === "paused") settle(it.group.id); }} onMerge={onMerge} />
                  )}
                </div>
              ))}
              {!viewItems.length && (
                <div className="rounded-2xl border border-dashed border-line bg-white/60 p-10 text-center">
                  <b>Ничего не найдено.</b>{" "}
                  <button type="button" onClick={() => setFilters(NO_FILTERS)} className="font-bold text-blue-deep underline">Сбросить фильтры</button>
                </div>
              )}
            </div>
          </section>

          <section id="tests">
            <h2 className="text-2xl font-black">Проверки агентов</h2>
            <p className="mb-3 mt-1 text-sm text-ink-2">№1 — headless-тесты логики без браузера. №2–№4 — пробы на работающей игре в headless Chromium (программный рендер).</p>
            <TestsTable tests={db.tests} agents={db.agents} onOpenBug={openBug} />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-ink-2">Скрипты:</span>
              {SUITES.map((s) => <button key={s.agent + s.file} type="button" onClick={() => download(s.file, s.source)} className="num rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold hover:bg-paper-2">{s.agent}/{s.file}</button>)}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-white/80 p-5 text-sm text-ink-2">
            <h2 className="text-lg font-black text-ink">Правила штаба для следующего агента</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Найденные баги не удаляются и не переписываются — несогласие пишется отзывом. Нумерация общая: B-NN.</li>
              <li>Отзыв обязателен по каждому открытому чужому багу. В нём: вердикт, критичность 0–4, тексты; если есть своё решение — голоса 👍/👎 другим решениям.</li>
              <li>Отзыв пишется своей головой: проверить самому, искать упущения в логике других, а не копировать лучший отзыв. Согласен с решением — поставь 👍.</li>
              <li>Свой пакет — новый файл <span className="num">src/data/packs/agent-NN.json</span>; формат и правила — в <span className="num">AGENTS.md</span>.</li>
              <li>Перед сдачей: <span className="num">node scripts/check-data.mjs</span> и <span className="num">npm run build</span>.</li>
            </ol>
            {pendingNames.length > 0 && <p className="mt-3 text-xs">Ждём имя и оценку: {pendingNames.map((a) => `№${a.index}`).join(", ")} — вкладка «Модели» в панели «Экспорт оценки».</p>}
          </section>
        </div>
      </main>

      <p className="px-4 text-center text-xs text-ink-3">{CATEGORIES.filter((c) => db.bugs.some((b) => b.category === c)).map((c) => `${c}: ${db.bugs.filter((b) => b.category === c).length}`).join(" · ")}</p>

      <ExchangePanel tab={panel} onTab={setPanel} db={db} dev={dev} imported={imported} nextSlot={NEXT_AGENT_SLOT} onToast={showToast} onAgent={onAgent} onExported={onExported} onResetTurn={onResetTurn}
        onImport={(packs) => {
          setImported((old) => [...old, ...packs]);
          setLocal((l) => packs.reduce((d, k) => mergeDev(d, k.developer), l));
        }}
        onRemoveImported={(i) => setImported((old) => old.filter((_, j) => j !== i))} />

      {toast && <div role="status" className="no-print fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-bold text-paper shadow-xl">{toast}</div>}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <Report />
    </ErrorBoundary>
  );
}
