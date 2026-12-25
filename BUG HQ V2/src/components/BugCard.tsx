import { memo, useEffect, useRef, useState } from "react";
import { CAT_LABEL, EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, MARKS, PROJECT, SEV_LABEL, VERIFY_LABEL, agentTitle, markOf, needsReview } from "../core/labels";
import { bugToMarkdown, copyText } from "../core/io";
import { verdictOf } from "../core/merge";
import type { Db, DevComment, Mark, MergedBug, MergedReview, Severity } from "../core/types";
import { Code } from "./Code";
import { ReviewsPanel } from "./ReviewsPanel";

const SEV_CLASS: Record<Severity, string> = {
  crit: "border-crit/40 bg-crit/10 text-crit",
  high: "border-high/40 bg-high/10 text-high",
  med: "border-med/40 bg-med/10 text-med",
  low: "border-low/40 bg-low/10 text-low",
};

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
  mark?: Mark;
  submitted: boolean;
  showCode: boolean;
  onMark: (id: string, m: Mark) => void;
  onSubmitted: (id: string) => void;
  onComment: (id: string, text: string) => void;
  onDeleteComment: (id: string) => void;
  onToast: (t: string) => void;
}

export const BugCard = memo(function BugCard(p: Props) {
  const { bug, db, reviews, comments, mark, showCode } = p;
  const [openReviews, setOpenReviews] = useState(false);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");
  const [collapsed, setCollapsed] = useState(false);
  const closed = mark === "done" || mark === "rejected";
  // Закрытый баг сворачивается, но его можно развернуть: ничего не удаляется.
  useEffect(() => setCollapsed(closed), [closed]);
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (writing) area.current?.focus(); }, [writing]);

  const v = verdictOf(bug, reviews, db.agents);
  const author = db.agents.find((a) => a.index === bug.authorIndex);
  const reviewCount = reviews.filter((r) => r.agentIndex !== bug.authorIndex).length;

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
    <article id={`bug-${bug.id}`} className={`bug-card overflow-hidden rounded-2xl border bg-white/80 shadow-[0_10px_28px_-18px_rgba(21,34,56,0.35)] ${mark === "deep" ? "border-blue ring-4 ring-blue/25" : "border-line"}`}>
      <div className="h-1.5" style={{ background: `var(--color-${closed || mark === "paused" ? "line" : bug.severity})` }} />
      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="num rounded-md bg-ink px-2 py-0.5 text-[13px] text-paper">{bug.id}</span>
          <span className={`rounded-full border px-2 py-0.5 uppercase tracking-wide ${SEV_CLASS[bug.severity]}`}>{SEV_LABEL[bug.severity]}</span>
          <span className="text-ink-2">{CAT_LABEL[bug.category]}</span>
          <span className="text-ink-3">нашёл {author ? agentTitle(author) : `№${bug.authorIndex}`}</span>
          <span className="ml-auto flex flex-wrap items-center gap-1.5">
            {bug.verify.map((x) => <span key={x} className="rounded border border-line bg-paper px-1.5 py-0.5 font-normal text-ink-2">{VERIFY_LABEL[x]}</span>)}
          </span>
        </div>
        {mark && (
          <div className={`mt-3 rounded-lg px-3 py-1.5 text-sm font-bold ${mark === "deep" ? "bg-blue text-white" : "bg-paper-2 text-ink-2"}`}>
            {markOf(mark)?.icon} {markOf(mark)?.label}
          </div>
        )}
        <div className="mt-3 flex items-start gap-3">
          <h3 className={`text-xl font-extrabold leading-snug md:text-[22px] ${mark === "rejected" ? "line-through decoration-2" : ""}`}>{bug.title}</h3>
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
              </div>
              <div className="min-w-0">
                <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h4>
                <p className="mt-2">{bug.cause}</p>
                {showCode && bug.before && <Code label="Сейчас" src={bug.before} />}
                <h4 className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h4>
                <p className="mt-2">{bug.fix}</p>
                {showCode && bug.after && <Code label="Предлагаемое исправление (автор)" src={bug.after} />}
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
            <span className="rounded-xl border border-dashed border-line px-2.5 py-2 text-xs font-bold text-ink-3">{needsReview(mark) ? "ждёт отзывов" : "отзывы не нужны"}</span>
          )}
        </div>

        <div className="no-print mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-paper-2/70 p-2">
          <span className="px-1 text-xs font-extrabold uppercase tracking-wider text-ink-3">Гл. разработчик</span>
          <div className="flex gap-1" role="group" aria-label="Оценка главного разработчика">
            {MARKS.map((m) => (
              <button key={m.id} type="button" title={m.label} aria-label={m.label} aria-pressed={mark === m.id} onClick={() => p.onMark(bug.id, m.id)}
                className={`h-9 w-10 rounded-lg border text-base ${mark === m.id ? "border-ink bg-white shadow-[inset_0_-3px_0_var(--color-ink)]" : "border-transparent opacity-55 grayscale hover:border-line hover:bg-white hover:opacity-100 hover:grayscale-0"}`}>
                {m.icon}
              </button>
            ))}
          </div>
          <button type="button" onClick={() => setWriting((w) => !w)} aria-expanded={writing} className="rounded-lg border border-line bg-white px-3 py-1.5 text-sm font-bold hover:bg-paper">💬 Написать отзыв</button>
          <label className="ml-auto flex cursor-pointer items-center gap-2 px-1 text-sm font-bold text-ink-2">
            <input type="checkbox" checked={p.submitted} onChange={() => p.onSubmitted(bug.id)} className="h-4 w-4 accent-[#2a7052]" />
            Уже на GitHub
          </label>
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
            <ReviewsPanel bug={bug} reviews={reviews} agents={db.agents} comments={comments} mark={mark} showCode={showCode} onDeleteComment={p.onDeleteComment} />
          </div>
        )}
      </div>
    </article>
  );
});
