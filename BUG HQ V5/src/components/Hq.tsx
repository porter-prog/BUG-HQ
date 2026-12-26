"use client";
/* eslint-disable @next/next/no-img-element */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { CATEGORIES, CAT_LABEL, LEVELS, MARKS, PROJECT, level } from "@/core/labels";
import { fullReport, bugIssue, groupIssue } from "@/core/issue";
import { isRedLine, closedReason, severityOf, sortScore, verdictOf } from "@/core/rules";
import { bugNum } from "@/core/merge";
import type { Db, DevOp, Group, MergedBug, Snapshot } from "@/core/types";
import { BugCard } from "./BugCard";
import { Extras } from "./Extras";
import { GroupCard } from "./GroupCard";
import { Panel, type Tab } from "./Panels";
import { fullName, type Ctx } from "./shared";

const NO_FILTERS = { q: "", level: "all", cat: "all", author: "0", verdict: "all", mark: "all" };
interface Item { key: string; bugs: MergedBug[]; group?: Group }

async function writeClipboard(text: string) {
  try { await navigator.clipboard.writeText(text); return true; } catch {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.cssText = "position:fixed;opacity:0";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    ta.remove();
    return ok;
  }
}

export function Hq({ initial }: { initial: Snapshot }) {
  const [snap, setSnap] = useState(initial);
  const [filters, setFilters] = useState(NO_FILTERS);
  const [showCode, setShowCode] = useState(true);
  const [closedFirst, setClosedFirst] = useState(false);
  const [panel, setPanel] = useState<Tab | null>(null);
  const [toast, setToast] = useState("");
  const [manualCopy, setManualCopy] = useState("");
  const queue = useRef<Promise<unknown>>(Promise.resolve());

  const db = useMemo<Db>(() => ({ ...snap.data, dev: snap.dev }), [snap]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 2800);
    return () => clearTimeout(t);
  }, [toast]);

  const reload = useCallback(async () => {
    const r = await fetch("/api/state", { cache: "no-store" });
    if (r.ok) setSnap(await r.json());
  }, []);

  // Операции идут строго по очереди, чтобы быстрые клики не перезаписали друг друга.
  const act = useCallback((...ops: DevOp[]) => {
    queue.current = queue.current.then(async () => {
      try {
        const r = await fetch("/api/dev", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ops }) });
        if (!r.ok) throw new Error();
        setSnap(await r.json());
      } catch {
        setToast("⚠ Не сохранено: сервер не ответил. Повторите действие.");
      }
    });
  }, []);

  const copy = useCallback(async (text: string, what: string) => {
    if (await writeClipboard(text)) setToast(`${what} — скопировано`);
    else setManualCopy(text);
  }, []);

  const ctx: Ctx = { db, showCode, act, copy };

  const matches = (b: MergedBug) => {
    const f = filters;
    const marks = db.dev.marks[b.id] ?? [];
    const q = f.q.trim().toLowerCase();
    return (f.level === "all" || severityOf(db, b).value === Number(f.level)) &&
      (f.cat === "all" || b.category === f.cat) &&
      (f.author === "0" || b.authorIndex === Number(f.author)) &&
      (f.verdict === "all" || (verdictOf(db, b)?.exists ?? "none") === f.verdict) &&
      (f.mark === "all" || (f.mark === "none" ? !marks.length : f.mark === "red" ? isRedLine(db, b.id) : marks.includes(f.mark as never))) &&
      (!q || [b.id, b.title, b.summary, b.cause, ...b.files].join(" ").toLowerCase().includes(q));
  };

  const items: Item[] = [];
  const grouped = new Set<string>();
  for (const g of db.dev.groups) {
    const bugs = g.members.map((id) => db.bugs.find((b) => b.id === id)).filter((b): b is MergedBug => !!b);
    bugs.forEach((b) => grouped.add(b.id));
    if (bugs.some(matches)) items.push({ key: g.id, bugs, group: g });
  }
  for (const b of db.bugs) if (!grouped.has(b.id) && matches(b)) items.push({ key: b.id, bugs: [b] });

  // Карточка переезжает (например, вниз после 0️⃣) только когда она ушла из зоны видимости.
  const target: Record<string, number> = {};
  for (const i of items) target[i.key] = sortScore(db, i.bugs);
  const targetRef = useRef(target);
  targetRef.current = target;
  const [placed, setPlaced] = useState<Record<string, number>>({});
  const visible = useRef(new Set<string>());
  const observer = useRef<IntersectionObserver | null>(null);
  const settle = useCallback(() => setPlaced((prev) => {
    const next: Record<string, number> = {};
    for (const [k, v] of Object.entries(targetRef.current)) next[k] = visible.current.has(k) && k in prev ? prev[k] : v;
    return JSON.stringify(next) === JSON.stringify(prev) ? prev : next;
  }), []);
  useEffect(() => {
    observer.current ??= new IntersectionObserver((entries) => {
      for (const e of entries) {
        const k = (e.target as HTMLElement).dataset.card!;
        if (e.isIntersecting) visible.current.add(k);
        else visible.current.delete(k);
      }
      settle();
    });
    document.querySelectorAll("[data-card]").forEach((el) => observer.current!.observe(el));
    settle();
  });
  useEffect(() => () => { observer.current?.disconnect(); observer.current = null; }, []);

  const rank = (i: Item) => {
    const s = placed[i.key] ?? target[i.key];
    return closedFirst && s === 100 ? -1 : s;
  };
  items.sort((a, b) => rank(a) - rank(b) || Math.min(...a.bugs.map((x) => bugNum(x.id))) - Math.min(...b.bugs.map((x) => bugNum(x.id))));

  const openBug = (id: string) => {
    setFilters(NO_FILTERS);
    setTimeout(() => {
      const g = db.dev.groups.find((x) => x.members.includes(id));
      document.getElementById(g ? `group-${g.id}` : `bug-${id}`)?.scrollIntoView({ behavior: "smooth" });
    }, 50);
  };

  const openBugs = db.bugs.filter((b) => !closedReason(db, b));
  const copyOpen = () => {
    const parts: string[] = [];
    const done = new Set<string>();
    const ready = (b: MergedBug) => !closedReason(db, b) && !db.dev.submitted.includes(b.id) && verdictOf(db, b)?.exists !== "no";
    for (const g of db.dev.groups) if (g.members.some((id) => db.bugs.some((b) => b.id === id && ready(b)))) { parts.push(groupIssue(db, g)); g.members.forEach((m) => done.add(m)); }
    for (const b of openBugs) if (!done.has(b.id) && ready(b)) parts.push(bugIssue(db, b));
    copy(parts.join("\n\n---\n\n"), `Открытые issues (${parts.length})`);
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob([fullReport(db)], { type: "text/markdown" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = "SONIC_BUG_REPORT.md";
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const listOf = (title: string, ids: string[], cls: string) => ids.length > 0 && (
    <div className={`flex flex-wrap items-center gap-1.5 rounded-xl border-2 p-3 text-sm font-bold ${cls}`}>
      {title}
      {ids.map((id) => <button key={id} type="button" className="btn btn-sm num" onClick={() => openBug(id)}>{id}</button>)}
    </div>
  );
  const marked = (m: string) => openBugs.filter((b) => db.dev.marks[b.id]?.includes(m as never)).map((b) => b.id);
  const select = (key: keyof typeof NO_FILTERS, label: string, options: [string, string][]) => (
    <label className="cap block">
      {label}
      <select className="field mt-1 w-full font-normal normal-case text-ink" value={filters[key]} onChange={(e) => { setPlaced({}); setFilters({ ...filters, [key]: e.target.value }); }}>
        {options.map(([v, t]) => <option key={v} value={v}>{t}</option>)}
      </select>
    </label>
  );

  return (
    <div className="min-h-screen pb-24">
      <header className="border-b border-line bg-paper">
        <div className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)] items-center gap-8 px-4 py-8 md:px-8 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,0.7fr)]">
          <div>
            <div className="text-xs font-extrabold uppercase tracking-[0.18em] text-blue-deep">Координационный штаб QA · {PROJECT.repo} · <span className="num">{PROJECT.commit}</span></div>
            <h1 className="mt-4" aria-label="Total Bug Report">
              <span className="stroke-title text-[clamp(40px,6vw,76px)]" aria-hidden="true" data-text="TOTAL BUG">TOTAL BUG</span>
              <span className="stroke-title text-[clamp(40px,6vw,76px)]" aria-hidden="true" data-text="REPORT">REPORT</span>
            </h1>
            <div className="mt-5 flex flex-wrap gap-2 text-sm">
              {db.agents.map((a) => (
                <button key={a.index} type="button" onClick={() => setPanel("agents")} className="rounded-xl border border-line bg-white/80 px-3 py-2 text-left">
                  <b>{fullName(db, a.index)}</b>
                  <span className="block text-xs text-ink-2">багов {db.bugs.filter((b) => b.authorIndex === a.index).length} · отзывов {db.reviews.filter((r) => r.agentIndex === a.index).length}</span>
                </button>
              ))}
            </div>
            <nav className="mt-4 flex flex-wrap gap-2">
              <button type="button" className="btn btn-primary" onClick={() => setPanel("export")}>Экспорт оценки</button>
              <button type="button" className="btn" onClick={() => setPanel("import")}>Импорт отчётов</button>
              <button type="button" className="btn" onClick={() => setPanel("agents")}>Модели</button>
              <button type="button" className="btn" onClick={copyOpen}>Копировать открытые issues</button>
              <button type="button" className="btn" onClick={download}>Отчёт .md</button>
              <a className="btn" href="#tests">Тесты</a>
              <a className="btn" href="#method">Методика</a>
            </nav>
          </div>
          <img src="/hero.jpg" alt="Low-poly Emerald Plains Zone" className="mx-auto aspect-[4/3] w-full max-w-[480px] rounded-2xl border-4 border-white object-cover shadow-xl lg:rotate-2" />
        </div>
      </header>

      <main className="mx-auto grid max-w-[1320px] grid-cols-[minmax(0,1fr)] gap-8 px-4 py-8 md:px-8 lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="scroll-thin lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
          <div className="space-y-3 rounded-2xl border border-line bg-white/80 p-4">
            <label className="cap block">Поиск<input className="field mt-1 w-full font-normal normal-case" value={filters.q} placeholder="B-12, save, game.ts…" onChange={(e) => setFilters({ ...filters, q: e.target.value })} /></label>
            {select("level", "Серьёзность", [["all", "Любая"], ...LEVELS.map((l): [string, string] => [String(l.v), `${l.icon} ${l.label}`])])}
            {select("cat", "Категория", [["all", "Все"], ...CATEGORIES.map((c): [string, string] => [c, CAT_LABEL[c]])])}
            {select("author", "Кто нашёл", [["0", "Все"], ...db.agents.map((a): [string, string] => [String(a.index), fullName(db, a.index)])])}
            {select("verdict", "Вердикт агентов", [["all", "Любой"], ["yes", "✅ баг есть"], ["doubt", "⚠️ под вопросом"], ["no", "⛔ бага нет"], ["none", "без отзывов"]])}
            {select("mark", "Отметка разработчика", [["all", "Любая"], ["none", "без отметок"], ["red", "☎️ RED LINE"], ...MARKS.map((m): [string, string] => [m.id, `${m.icon} ${m.short}`])])}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={showCode} onChange={(e) => setShowCode(e.target.checked)} /> Показывать код</label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={closedFirst} onChange={(e) => setClosedFirst(e.target.checked)} /> Закрытые сначала</label>
            <button type="button" className="btn w-full" onClick={() => { setFilters(NO_FILTERS); setPlaced({}); }}>Сбросить фильтры</button>
            <div className="border-t border-line pt-2 text-xs text-ink-2">
              Открыто {openBugs.length} из {db.bugs.length}
              {[4, 3, 2, 1, 0].map((v) => <div key={v}>{level(v).icon} {level(v).label}: {db.bugs.filter((b) => severityOf(db, b).value === v).length}</div>)}
              {snap.importedPacks > 0 && <div>импортировано пакетов: {snap.importedPacks}</div>}
            </div>
          </div>
        </aside>

        <div className="min-w-0 space-y-10">
          <div className="space-y-2">
            {[...snap.integrity, ...db.warnings].length > 0 ? (
              <details className="rounded-xl border-2 border-crit bg-crit/10 p-3 text-sm" open>
                <summary className="font-extrabold text-crit">⚠ Нарушена целостность данных ({snap.integrity.length + db.warnings.length})</summary>
                <ul className="list-disc pl-5">{[...snap.integrity, ...db.warnings].map((w) => <li key={w}>{w}</li>)}</ul>
              </details>
            ) : <div className="rounded-xl border border-low/40 bg-low/5 px-3 py-2 text-sm font-bold text-low">✔ Данные агентов сверены с реестром: багов {db.bugs.length}, отзывов {db.reviews.length}, голосов {db.solutionVotes.length}, тестов {db.tests.length}</div>}
            {listOf("☎️ RED LINE ALERT:", db.bugs.filter((b) => isRedLine(db, b.id)).map((b) => b.id), "border-crit bg-crit/10 text-crit")}
            {listOf("🔬 Агенты работают только над:", marked("deep"), "border-blue bg-blue-soft")}
            {listOf("📝 Проверить готовность к отправке:", marked("recheck"), "border-blue/40 bg-white")}
          </div>

          <section id="bugs">
            <h2 className="text-3xl font-black">Баги <span className="num text-xl text-ink-3">{items.reduce((n, i) => n + i.bugs.length, 0)}</span></h2>
            <div className="mt-4 space-y-5">
              {items.map((i) => (
                <div key={i.key} data-card={i.key}>
                  {i.group ? <GroupCard group={i.group} bugs={i.bugs} ctx={ctx} /> : <BugCard bug={i.bugs[0]} ctx={ctx} />}
                </div>
              ))}
              {!items.length && <p className="rounded-xl border border-line bg-white p-6 text-center">Ничего не найдено.</p>}
            </div>
          </section>
          <Extras db={db} suites={snap.suites} openBug={openBug} />
        </div>
      </main>

      {panel && <Panel tab={panel} setTab={setPanel} ctx={ctx} snap={snap} reload={reload} />}
      {manualCopy && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/60 p-4">
          <div role="dialog" className="w-full max-w-2xl rounded-2xl bg-white p-4">
            <p className="font-bold">Браузер не дал доступ к буферу. Выделите и скопируйте (Ctrl/⌘+C):</p>
            <textarea autoFocus readOnly className="field num mt-2 h-72 w-full !text-xs" value={manualCopy} onFocus={(e) => e.target.select()} />
            <button type="button" className="btn mt-2" onClick={() => setManualCopy("")}>Закрыть</button>
          </div>
        </div>
      )}
      {toast && <div role="status" className="fixed bottom-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-ink px-4 py-2 text-sm font-bold text-paper shadow-xl">{toast}</div>}
    </div>
  );
}
