import { memo, useEffect, useRef, useState } from "react";
import { CAT_LABEL, EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, LEVELS, MARKS, PROJECT, VERIFY_LABEL, agentTitle, levelLabel, markOf, sealOf } from "../core/labels";
import { alertKey, type SevResult } from "../core/merge";
import { bugToMarkdown, copyText } from "../core/io";
import { verdictOf } from "../core/merge";
import type { Alert, Db, DevComment, Mark, MergedBug, MergedReview, Shot, SolutionVote } from "../core/types";
import { SHOT_URLS } from "../core/packs";
import { Code } from "./Code";
import { ReviewsPanel } from "./ReviewsPanel";

const LEVEL_COLOR = ["var(--color-ink-3)", "var(--color-low)", "var(--color-med)", "var(--color-high)", "var(--color-crit)"];

function fileHref(f: string) {
  const m = /^([\w./-]+?)(?::(\d+)(?:-(\d+))?)?$/.exec(f);
  if (!m) return undefined;
  const [, path, a, b] = m;
  return `${PROJECT.url}/blob/${PROJECT.commit}/${path}${a ? (b ? `#L${a}-L${b}` : `#L${a}`) : ""}`;
}

interface Props {
  bug: MergedBug;
  db: Db;
  reviews: MergedReview[];
  comments: DevComment[];
  marks: Mark[];
  sev: SevResult;
  votes: SolutionVote[];
  shots: Shot[];
  alerts: Alert[];
  submitted: boolean;
  showCode: boolean;
  onMark: (id: string, m: Mark) => void;
  onSeverity: (id: string, n: number | null) => void;
  onSubmitted: (id: string) => void;
  onComment: (id: string, text: string) => void;
  onDeleteComment: (id: string) => void;
  onSolution: (id: string, ofAgent: number, v: "accept" | "reject" | null) => void;
  onIgnoreAlert: (id: string, agent: number) => void;
  onToast: (t: string) => void;
}

export const BugCard = memo(function BugCard(p: Props) {
  const { bug, db, reviews, comments, marks, sev, showCode } = p;
  const [openReviews, setOpenReviews] = useState(false);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const seal = sealOf(marks, sev.value);
  const closed = seal.closed;
  const lv = levelLabel(sev.value);
  const redLine = marks.includes("done") && p.alerts.length > 0;
  // Закрытый баг сворачивается, но его можно развернуть: ничего не удаляется.
  useEffect(() => setCollapsed(closed), [closed]);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (writing) area.current?.focus(); }, [writing]);

  const v = verdictOf(bug, db.reviews, db.agents);
  const author = db.agents.find((a) => a.index === bug.authorIndex);
  const reviewCount = reviews.filter((r) => r.agentIndex !== bug.authorIndex).length;
  const breakdown = sev.votes.map((x) => `${x.author ? "автор" : `№${x.agent}`} ${x.sev}`).join(" · ");

  const send = () => {
    const t = draft.trim();
    if (!t) return;
    p.onComment(bug.id, t);
    setDraft("");
    setWriting(false);
    setOpenReviews(true);
  };
  const copy = async () => {
    const ok = await copyText(bugToMarkdown(bug, db));
    p.onToast(ok ? `${bug.id}: текст issue скопирован` : "Буфер обмена недоступен");
  };

  return (
    <article id={`bug-${bug.id}`} className={`bug-card overflow-hidden rounded-2xl border bg-white/80 shadow-[0_10px_28px_-18px_rgba(21,34,56,0.35)] ${redLine ? "border-2 border-crit shadow-[0_0_0_4px_rgba(179,18,46,0.15)]" : marks.includes("deep") ? "border-blue ring-4 ring-blue/25" : "border-line"}`}>
      <div className="h-1.5" style={{ background: redLine ? "var(--color-crit)" : closed ? "var(--color-line)" : LEVEL_COLOR[sev.value] }} />
      {redLine && (
        <div role="alert" className="flex flex-wrap items-center gap-2 bg-crit px-4 py-2 text-sm font-extrabold text-white">
          <span>☎️ RED LINE ALERT: отправленный на GitHub фикс нужно срочно отозвать</span>
          <span className="font-normal opacity-90">({p.alerts.map((a) => `№${a.agent}`).join(", ")})</span>
        </div>
      )}
      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="num rounded-md bg-ink px-2 py-0.5 text-[13px] text-paper">{bug.id}</span>
          <span className="rounded-full border px-2 py-0.5 text-sm leading-none" style={{ borderColor: LEVEL_COLOR[sev.value], color: LEVEL_COLOR[sev.value] }} title={`Серьёзность ${sev.value}/4: ${lv.label}`}>
            {lv.icon} {lv.label}
          </span>
          {sev.fixed && <span className="rounded bg-ink px-1.5 py-0.5 text-paper" title="Серьёзность зафиксирована главным разработчиком">🔒 зафиксирована разработчиком</span>}
          <span className="text-ink-2">{CAT_LABEL[bug.category]}</span>
          <span className="text-ink-3">нашёл {author ? agentTitle(author) : `№${bug.authorIndex}`}</span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {bug.verify.map((x) => <span key={x} className="rounded border border-line bg-paper px-1.5 py-0.5 font-normal text-ink-2">{VERIFY_LABEL[x]}</span>)}
          </span>
        </div>

        {(marks.length > 0 || closed) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5">
            {marks.map((m) => (
              <span key={m} className={`rounded-lg px-2 py-1 text-xs font-bold ${m === "done" ? "bg-low/15 text-low" : m === "rejected" ? "bg-crit/15 text-crit" : m === "deep" ? "bg-blue text-white" : "bg-paper-2 text-ink-2"}`}>
                {markOf(m)?.icon} {markOf(m)?.short}
              </span>
            ))}
            {closed && seal.reason && <span className="rounded-lg px-2 py-1 text-xs font-bold text-ink-3">закрыт: {seal.reason}</span>}
          </div>
        )}

        <div className="mt-3 flex items-start gap-3">
          <h3 className={`text-xl font-extrabold leading-snug md:text-[22px] ${marks.includes("rejected") ? "line-through decoration-2" : ""}`}>{bug.title}</h3>
          <button type="button" onClick={() => setCollapsed((c) => !c)} aria-expanded={!collapsed} className="ml-auto shrink-0 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-paper-2">
            {collapsed ? "Развернуть" : "Свернуть"}
          </button>
        </div>

        {!collapsed && (
          <>
            <p className="mt-2 text-ink-2">{bug.summary}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {bug.files.map((f) => (
                <a key={f} href={fileHref(f)} target="_blank" rel="noreferrer" className="num rounded bg-paper-2 px-1.5 py-0.5 text-xs text-blue-deep hover:bg-blue-soft">{f} ↗</a>
              ))}
            </div>
            <div className="mt-5 grid gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div>
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Как воспроизвести</h4>
                <ol className="mt-2 space-y-1.5">
                  {bug.steps.map((s, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 rounded-xl border border-l-4 border-low/30 bg-low/5 p-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-low">Ожидалось</div>
                  <p className="mt-0.5">{bug.expected}</p>
                </div>
                <div className="mt-2.5 rounded-xl border border-l-4 border-crit/30 bg-crit/5 p-3">
                  <div className="text-xs font-extrabold uppercase tracking-wider text-crit">Фактически (по автору)</div>
                  <p className="mt-0.5">{bug.actual}</p>
                </div>
                {p.shots.length > 0 && (
                  <div className="mt-4">
                    <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">📷 Скриншоты</h4>
                    <div className="mt-2 flex flex-wrap gap-2">
                      {p.shots.map((s) => (SHOT_URLS[s.file] ? (
                        <a key={s.file} href={SHOT_URLS[s.file]} target="_blank" rel="noreferrer" className="block w-48 rounded-lg border border-line bg-paper p-1 text-xs hover:border-blue">
                          <img src={SHOT_URLS[s.file]} alt={s.label} className="w-full rounded" loading="lazy" />
                          <span className="mt-1 block px-0.5 text-ink-2">{s.label} · №{s.agent}</span>
                        </a>
                      ) : <span key={s.file} className="text-xs text-crit">скриншот {s.file} не найден</span>))}
                    </div>
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h4>
                <p className="mt-2">{bug.cause}</p>
                {showCode && bug.before && <Code label="Сейчас" src={bug.before} />}
                <h4 className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h4>
                <p className="mt-2">{bug.fix}</p>
                {showCode && bug.after && <Code label={redLine ? "Предлагаемое исправление автора — отправлено на GitHub, требует отзыва" : "Предлагаемое исправление (автор)"} src={bug.after} red={redLine} />}
              </div>
            </div>
          </>
        )}

        <div className="no-print mt-5 flex flex-wrap items-center gap-2.5 border-t border-line pt-4">
          <button type="button" onClick={copy} className="rounded-xl bg-blue px-4 py-2 text-sm font-bold text-white hover:bg-blue-deep">Скопировать issue</button>
          <a href={PROJECT.newIssue} target="_blank" rel="noreferrer" className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold hover:bg-paper-2">New issue ↗</a>
          <button type="button" onClick={() => setOpenReviews((o) => !o)} aria-expanded={openReviews} className={`rounded-xl border px-4 py-2 text-sm font-bold ${openReviews ? "border-ink bg-ink text-paper" : "border-line bg-white hover:bg-paper-2"}`}>
            Отзывы других агентов <span className="num opacity-70">{reviewCount}{comments.length ? ` + ${comments.length}` : ""}</span>
          </button>
          {v ? (
            <span className="rounded-xl border border-line bg-white px-2.5 py-1 text-xl leading-tight" role="img" aria-label={`${EXISTS_TEXT[v.exists]}, ${FIX_TEXT[v.fix]}`} title={`Наличие: ${EXISTS_TEXT[v.exists]}. Решение: ${FIX_TEXT[v.fix]}. Отзывов: ${v.count}`}>
              {EXISTS_ICON[v.exists]}{FIX_ICON[v.fix]}
            </span>
          ) : (
            <span className="rounded-xl border border-dashed border-line px-2.5 py-2 text-xs font-bold text-ink-3">{closed ? "отзывы не нужны" : "ждёт отзывов"}</span>
          )}
        </div>

        <div className="no-print mt-3 space-y-2 rounded-xl bg-paper-2/70 p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-1 text-xs font-extrabold uppercase tracking-wider text-ink-3">Гл. разработчик</span>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Отметки главного разработчика">
              {MARKS.map((m) => {
                const on = marks.includes(m.id);
                return (
                  <button key={m.id} type="button" title={m.label} aria-label={m.label} aria-pressed={on} onClick={() => p.onMark(bug.id, m.id)}
                    className={`h-9 px-2 rounded-lg border text-base ${on ? "border-ink bg-white shadow-[inset_0_-3px_0_var(--color-ink)]" : "border-transparent opacity-55 grayscale hover:border-line hover:bg-white hover:opacity-100 hover:grayscale-0"} ${m.id === "done" && on && redLine ? "!border-crit" : ""}`}>
                    {m.icon}
                    <span className="sr-only">{m.short}</span>
                  </button>
                );
              })}
            </div>
            <button type="button" onClick={() => setWriting((w) => !w)} aria-expanded={writing} className="ml-auto rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-bold hover:bg-paper">💬 Написать отзыв</button>
            <label className="flex cursor-pointer items-center gap-2 px-1 text-sm font-bold text-ink-2">
              <input type="checkbox" checked={p.submitted} onChange={() => p.onSubmitted(bug.id)} className="h-4 w-4 accent-[#2a7052]" />
              Уже на GitHub
            </label>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="px-1 text-xs font-extrabold uppercase tracking-wider text-ink-3" title="Шкала 0–4. Нажмите цифру, чтобы зафиксировать уровень; «авто» — вернуть расчёт по отзывам. Уровень 0 закрывает баг.">Серьёзность</span>
            <div className="flex flex-wrap gap-1" role="group" aria-label="Серьёзность, зафиксированная разработчиком">
              <button type="button" onClick={() => p.onSeverity(bug.id, null)} aria-pressed={!sev.fixed} title="Считать по отзывам агентов" className={`rounded-lg border px-2 py-1 text-xs font-bold ${!sev.fixed ? "border-ink bg-white" : "border-line bg-white text-ink-2 hover:bg-paper"}`}>авто</button>
              {LEVELS.map((l) => {
                const on = sev.fixed && sev.value === l.v;
                return (
                  <button key={l.v} type="button" title={`${l.icon} ${l.label}${l.v === 0 ? " — закрывает баг" : ""}`} aria-pressed={on} onClick={() => p.onSeverity(bug.id, l.v)}
                    className={`rounded-lg border px-2 py-1 text-sm leading-none ${on ? "border-ink bg-white shadow-[inset_0_-3px_0_var(--color-ink)]" : "border-transparent opacity-70 hover:border-line hover:bg-white hover:opacity-100"}`}>
                    {l.icon}
                  </button>
                );
              })}
            </div>
            <span className="text-xs text-ink-2">
              {sev.fixed ? "🔒 " : ""}{sev.value}/4 · оценки: {breakdown} → {sev.value}
            </span>
          </div>
        </div>

        {writing && (
          <div className="no-print mt-3">
            <textarea ref={area} value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) send(); }}
              rows={3} aria-label={`Отзыв разработчика по ${bug.id}`} placeholder="Ваш отзыв: что проверить, что не так с решением…" className="w-full rounded-xl border border-line bg-white p-3 text-sm outline-none focus:border-blue" />
            <div className="mt-1 flex items-center gap-2">
              <button type="button" onClick={send} disabled={!draft.trim()} className="rounded-lg bg-ink px-4 py-1.5 text-sm font-bold text-paper disabled:opacity-40">Добавить в отзывы</button>
              <span className="text-xs text-ink-3">Ctrl/⌘ + Enter</span>
            </div>
          </div>
        )}

        {openReviews && (
          <div className="mt-3">
            <ReviewsPanel bug={bug} reviews={reviews} agents={db.agents} comments={comments} marks={marks} votes={p.votes} solutions={db.developer.solutions} alerts={p.alerts} shots={p.shots}
              showCode={showCode} onDeleteComment={p.onDeleteComment} onSolution={p.onSolution} />
          </div>
        )}
        {redLine && (
          <div className="no-print mt-3 flex flex-wrap items-center gap-2 text-xs text-crit">
            {p.alerts.map((a) => (
              <span key={a.agent} className="flex items-center gap-2">
                ☎️ Алерт №{a.agent} активен
                <button type="button" onClick={() => p.onIgnoreAlert(bug.id, a.agent)} className="rounded border border-crit/40 bg-white px-2 py-0.5 font-bold hover:bg-crit/10">снять ☎️</button>
              </span>
            ))}
            <span className="text-ink-3">(ключ: {p.alerts.map((a) => alertKey(bug.id, a.agent)).join(", ")})</span>
          </div>
        )}
      </div>
    </article>
  );
});
