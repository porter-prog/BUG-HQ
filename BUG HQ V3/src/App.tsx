import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import hero from "./assets/hero.jpg";
import { BugCard } from "./components/BugCard";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { ExchangePanel, type Tab } from "./components/ExchangePanel";
import { NO_FILTERS, Sidebar, type Filters } from "./components/Sidebar";
import { TestsTable } from "./components/TestsTable";
import { bugToMarkdown, copyText, download, loadDev, loadImported, saveDev, saveImported } from "./core/io";
import { CATEGORIES, PROJECT, agentShort, agentTitle, levelLabel, markOf, sealOf } from "./core/labels";
import { alertKey, mergeDev, mergePacks, severityOf, solutionKey, verdictOf, type SevResult } from "./core/merge";
import { BUNDLED, BUNDLE_ERRORS, NEXT_AGENT_SLOT, SUITES } from "./core/packs";
import type { Alert, DevComment, DevState, Mark, MergedReview, Pack, Shot, SolutionVote } from "./core/types";

const NO_COMMENTS: DevComment[] = [];
const NO_REVIEWS: MergedReview[] = [];
const NO_VOTES: SolutionVote[] = [];
const NO_SHOTS: Shot[] = [];
const NO_ALERTS: Alert[] = [];

function Report() {
  // Отметки из src/data/packs — база; то, что сделано в этом браузере, имеет приоритет.
  const [local, setLocal] = useState<DevState>(loadDev);
  const [imported, setImported] = useState<Pack[]>(loadImported);
  const [filters, setFilters] = useState<Filters>(NO_FILTERS);
  const [showCode, setShowCode] = useState(true);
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

  // Локальные изменения строятся от уже слитого состояния, чтобы можно было снять и «зашитое» значение.
  const baseRef = useRef(base.developer);
  baseRef.current = base.developer;
  const change = useCallback((fn: (d: DevState) => DevState) => setLocal((l) => {
    const next = fn(mergeDev(baseRef.current, l));
    const off = new Set(next.unset ?? []);
    const flag = (key: string, present: boolean) => (present ? off.delete(key) : off.add(key));
    for (const id of Object.keys(baseRef.current.marks)) flag("mark:" + id, id in next.marks);
    for (const id of Object.keys(baseRef.current.devSeverity)) flag("sev:" + id, id in next.devSeverity);
    for (const c of baseRef.current.comments) flag("com:" + c.id, next.comments.some((x) => x.id === c.id));
    for (const k of Object.keys(baseRef.current.solutions)) flag("sol:" + k, k in next.solutions);
    for (const k of baseRef.current.ignoredAlerts) flag("ign:" + k, next.ignoredAlerts.includes(k));
    return { ...next, unset: [...off] };
  }), []);

  const onMark = useCallback((id: string, m: Mark) => change((d) => {
    const cur = d.marks[id] ?? [];
    let next = cur.includes(m) ? cur.filter((x) => x !== m) : [...cur, m];
    // ✔️ и ❌ взаимоисключающие: принятый фикс не может быть одновременно отклонён.
    if (m === "done") next = next.filter((x) => x !== "rejected");
    if (m === "rejected") next = next.filter((x) => x !== "done");
    const marks = { ...d.marks };
    if (next.length) marks[id] = next; else delete marks[id];
    return { ...d, marks };
  }), [change]);
  const onSeverity = useCallback((id: string, n: number | null) => change((d) => {
    const devSeverity = { ...d.devSeverity };
    if (n === null) delete devSeverity[id]; else devSeverity[id] = n;
    return { ...d, devSeverity };
  }), [change]);
  const onSolution = useCallback((id: string, ofAgent: number, v: "accept" | "reject" | null) => change((d) => {
    const solutions = { ...d.solutions };
    const k = solutionKey(id, ofAgent);
    if (v === null) delete solutions[k]; else solutions[k] = v;
    return { ...d, solutions };
  }), [change]);
  const onIgnoreAlert = useCallback((id: string, agent: number) => change((d) => {
    const k = alertKey(id, agent);
    return { ...d, ignoredAlerts: d.ignoredAlerts.includes(k) ? d.ignoredAlerts.filter((x) => x !== k) : [...d.ignoredAlerts, k] };
  }), [change]);
  const onSubmitted = useCallback((id: string) => change((d) => ({ ...d, submitted: d.submitted.includes(id) ? d.submitted.filter((x) => x !== id) : [...d.submitted, id] })), [change]);
  const onComment = useCallback((bugId: string, text: string) => change((d) => ({
    ...d,
    comments: [...d.comments, { id: `${bugId}-${Date.now().toString(36)}`, bugId, text, date: new Date().toLocaleString("ru-RU") }],
  })), [change]);
  const onDeleteComment = useCallback((id: string) => change((d) => ({ ...d, comments: d.comments.filter((c) => c.id !== id) })), [change]);
  const onAgent = useCallback((i: number, patch: { name?: string; score?: number }) => change((d) => ({ ...d, agents: { ...d.agents, [i]: { ...d.agents[i], ...patch } } })), [change]);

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
  const votesBy = useMemo(() => {
    const m = new Map<string, SolutionVote[]>();
    for (const v of db.solutionVotes) m.set(v.bugId, [...(m.get(v.bugId) ?? []), v]);
    return m;
  }, [db.solutionVotes]);
  const shotsBy = useMemo(() => {
    const m = new Map<string, Shot[]>();
    for (const s of db.shots) m.set(s.bugId, [...(m.get(s.bugId) ?? []), s]);
    return m;
  }, [db.shots]);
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
  const sevOf = useCallback((id: string) => sevMap.get(id) ?? { value: 2, fixed: false, votes: [], raw: 2 }, [sevMap]);
  const isOpen = useCallback((id: string) => !sealOf(dev.marks[id], sevOf(id).value).closed, [dev.marks, sevOf]);

  const filtered = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    const rank = (id: string) => ((dev.marks[id] ?? []).includes("deep") ? 0 : 1);
    return db.bugs
      .filter((b) => {
        const marks = dev.marks[b.id] ?? [];
        return (
          (filters.sev === "all" || b.severity === filters.sev) &&
          (filters.cat === "all" || b.category === filters.cat) &&
          (!filters.author || b.authorIndex === filters.author) &&
          (filters.verdict === "all" || verdictOf(b, db.reviews, db.agents)?.exists === filters.verdict) &&
          (filters.mark === "all" || (filters.mark === "none" ? marks.length === 0 : marks.includes(filters.mark))) &&
          (!filters.hideClosed || isOpen(b.id)) &&
          (!q || [b.id, b.title, b.summary, b.cause, ...b.files].join(" ").toLowerCase().includes(q))
        );
      })
      .sort((a, b) => rank(a.id) - rank(b.id) || sevOf(b.id).value - sevOf(a.id).value || a.id.localeCompare(b.id, undefined, { numeric: true }));
  }, [db, dev.marks, filters, isOpen, sevOf]);

  const openBug = useCallback((id: string) => {
    setFilters(NO_FILTERS);
    requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById(`bug-${id}`)?.scrollIntoView({ behavior: "smooth" })));
  }, []);

  const setF = useCallback((patch: Partial<Filters>) => setFilters((f) => ({ ...f, ...patch })), []);
  const deep = db.bugs.filter((b) => (dev.marks[b.id] ?? []).includes("deep") && isOpen(b.id));
  const open = db.bugs.filter((b) => isOpen(b.id));
  const activeAlerts = db.alerts.filter((a) => !dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent)));
  const verdicts = db.bugs.map((b) => verdictOf(b, db.reviews, db.agents));
  const reviewed = verdicts.filter(Boolean).length;
  const count = (e: string, f?: string) => verdicts.filter((v) => v?.exists === e && (!f || v.fix === f)).length;
  const sevDist = [0, 1, 2, 3, 4].map((n) => db.bugs.filter((b) => sevOf(b.id).value === n).length);
  const pendingNames = db.agents.filter((a) => !a.name && !a.score);

  const downloadAll = () => download("SONIC_BUG_REPORT.md", [`# Bug report ${PROJECT.repo} @ ${PROJECT.commit}`, ...db.bugs.map((b) => bugToMarkdown(b, db))].join("\n\n---\n\n"), "text/markdown;charset=utf-8");
  const copyOpen = async () => {
    const list = open.filter((b) => !dev.submitted.includes(b.id) && verdictOf(b, db.reviews, db.agents)?.exists !== "no");
    const ok = await copyText(list.map((b) => bugToMarkdown(b, db)).join("\n\n---\n\n"));
    showToast(ok ? `Скопировано issues: ${list.length} (без закрытых, отправленных и ⛔)` : "Буфер недоступен — скачайте .md");
  };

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
        <Sidebar f={filters} set={setF} agents={db.agents} shown={filtered.length} total={db.bugs.length} reviewed={reviewed} showCode={showCode} onShowCode={setShowCode} />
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

          {deep.length > 0 && (
            <div className="rounded-2xl border-2 border-blue bg-blue-soft p-4">
              <b>🔬 Приоритет для агентов:</b> работать только по {deep.map((b) => <button key={b.id} type="button" onClick={() => openBug(b.id)} className="num mx-1 rounded bg-blue px-2 py-0.5 text-sm font-bold text-white">{b.id}</button>)}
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
              <b className="text-ink-3">Открытых: {open.length} из {db.bugs.length}</b>
              {sevDist.map((n, i) => <span key={i} className="num">{i === 0 ? "0️⃣" : `${i}️⃣`} {n}</span>)}
              <span className="text-ink-3">серьёзность: средняя по оценкам агентов; 🔒 — зафиксирована разработчиком; 0️⃣ закрывает баг</span>
            </div>
            <p className="mt-2 text-xs text-ink-3">Первый значок — есть ли баг, второй — годится ли решение автора (✅ да · ⚠️ спорно / есть лучше · ⛔ нет или навредит). Сводный значок — среднее по отзывам с весом оценки модели; автор за себя не голосует.</p>
          </section>

          <section id="bugs" className="space-y-4">
            {filtered.map((b) => (
              <BugCard key={b.id} bug={b} db={db} reviews={reviewsBy.get(b.id) ?? NO_REVIEWS} comments={commentsBy.get(b.id) ?? NO_COMMENTS} marks={dev.marks[b.id] ?? []} sev={sevOf(b.id)}
                votes={votesBy.get(b.id) ?? NO_VOTES} shots={shotsBy.get(b.id) ?? NO_SHOTS} alerts={alertsBy.get(b.id) ?? NO_ALERTS} submitted={dev.submitted.includes(b.id)} showCode={showCode}
                onMark={onMark} onSeverity={onSeverity} onSubmitted={onSubmitted} onComment={onComment} onDeleteComment={onDeleteComment} onSolution={onSolution} onIgnoreAlert={onIgnoreAlert} onToast={showToast} />
            ))}
            {!filtered.length && (
              <div className="rounded-2xl border border-dashed border-line bg-white/60 p-10 text-center">
                <b>Ничего не найдено.</b>{" "}
                <button type="button" onClick={() => setFilters(NO_FILTERS)} className="font-bold text-blue-deep underline">Сбросить фильтры</button>
              </div>
            )}
          </section>

          <section id="tests">
            <h2 className="text-2xl font-black">Проверки агентов</h2>
            <p className="mb-3 mt-1 text-sm text-ink-2">№1 — headless-тесты логики без браузера. №2 и №3 — пробы на работающей игре в headless Chromium (программный рендер).</p>
            <TestsTable tests={db.tests} agents={db.agents} onOpenBug={openBug} />
            <div className="mt-3 flex flex-wrap items-center gap-2 text-sm">
              <span className="font-bold text-ink-2">Скрипты:</span>
              {SUITES.map((s) => <button key={s.agent + s.file} type="button" onClick={() => download(s.file, s.source)} className="num rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold hover:bg-paper-2">{s.agent}/{s.file}</button>)}
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-white/80 p-5 text-sm text-ink-2">
            <h2 className="text-lg font-black text-ink">Правила штаба для следующего агента</h2>
            <ol className="mt-2 list-decimal space-y-1 pl-5">
              <li>Найденные баги не удаляются и не переписываются — несогласие пишется отзывом.</li>
              <li>Отзыв обязателен по каждому чужому багу, кроме ✔️, ❌, ⏸️ и серьёзности 0️⃣. В отзыве нужны вердикт, критичность 0–4 и тексты; при 📷 — скриншоты.</li>
              <li>Свой пакет — новый файл <span className="num">src/data/packs/agent-NN.json</span>; формат и правила — в <span className="num">AGENTS.md</span>.</li>
              <li>Перед сдачей: <span className="num">node scripts/check-data.mjs</span> и <span className="num">npm run build</span>.</li>
            </ol>
            {pendingNames.length > 0 && (
              <p className="mt-3 text-xs">Ждём имя и оценку: {pendingNames.map((a) => `№${a.index}`).join(", ")} — вкладка «Модели» в панели «Экспорт оценки».</p>
            )}
          </section>
        </div>
      </main>

      <p className="px-4 text-center text-xs text-ink-3">{CATEGORIES.filter((c) => db.bugs.some((b) => b.category === c)).map((c) => `${c}: ${db.bugs.filter((b) => b.category === c).length}`).join(" · ")}</p>

      <ExchangePanel tab={panel} onTab={setPanel} db={db} dev={dev} imported={imported} nextSlot={NEXT_AGENT_SLOT} onToast={showToast} onAgent={onAgent}
        onImport={(packs) => {
          setImported((old) => [...old, ...packs]);
          setLocal((l) => packs.reduce((d, k) => mergeDev(d, k.developer), l));
        }}
        onRemoveImported={(i) => setImported((old) => old.filter((_, j) => j !== i))} />

      {toast && <div role="status" className="no-print fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-5 py-3 text-sm font-bold text-paper shadow-xl">{toast}</div>}
      <span className="hidden">{markOf("done")?.short} {levelLabel(3).label} {agentShort(undefined)}</span>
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
