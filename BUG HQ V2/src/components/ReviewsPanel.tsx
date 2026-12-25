import { useState } from "react";
import { EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, SEV_LABEL, agentTitle, markOf } from "../core/labels";
import type { AgentInfo, DevComment, Mark, MergedBug, MergedReview } from "../core/types";
import { Code } from "./Code";

function Score({ score }: { score: number | null }) {
  return (
    <span className="num rounded-md border border-line bg-white px-1.5 py-0.5 text-xs font-bold text-ink-2" title="Индекс интеллекта/эффективности: 10 — SOTA, 1 — устаревшая модель">
      {score === null ? "оценка —/10" : `${score}/10`}
    </span>
  );
}

function ReviewItem({ review, bug, agent, showCode }: { review: MergedReview; bug: MergedBug; agent?: AgentInfo; showCode: boolean }) {
  const [open, setOpen] = useState(false);
  const d = review.detail;
  return (
    <li className="rounded-xl border border-line bg-white p-3.5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-extrabold">{agent ? agentTitle(agent) : `№${review.agentIndex}`}</span>
        <Score score={agent?.score ?? null} />
        <span className="text-lg leading-none" title={`${EXISTS_TEXT[review.exists]}; ${FIX_TEXT[review.fix]}`}>
          {EXISTS_ICON[review.exists]}{FIX_ICON[review.fix]}
        </span>
        <span className="text-xs text-ink-3">{EXISTS_TEXT[review.exists]} · {FIX_TEXT[review.fix]}</span>
        {review.severity && review.severity !== bug.severity && (
          <span className="rounded bg-paper-2 px-1.5 py-0.5 text-xs font-bold text-ink-2">серьёзность, по-моему: {SEV_LABEL[review.severity]}</span>
        )}
      </div>
      {review.text.split("\n\n").map((p, i) => <p key={i} className="mt-2 text-[15px]">{p}</p>)}
      {review.evidence && (
        <p className="mt-2 rounded-lg bg-blue-soft px-3 py-2 text-sm text-blue-deep"><b>Как проверено:</b> {review.evidence}</p>
      )}
      {d && (
        <>
          <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-2.5 rounded-lg border border-blue/40 px-3 py-1 text-sm font-bold text-blue-deep hover:bg-blue-soft">
            {open ? "Свернуть" : "Подробнее: своё решение"}
          </button>
          {open && (
            <div className="mt-3 border-l-4 border-blue/30 pl-3.5">
              <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Как воспроизвести</h5>
              <ol className="mt-1 list-decimal pl-5 text-sm">{(d.steps ?? bug.steps).map((s, i) => <li key={i}>{s}</li>)}</ol>
              <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h5>
              <p className="mt-1 text-sm">{d.cause ?? bug.cause}</p>
              {showCode && d.before && <Code label="Сейчас" src={d.before} />}
              <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h5>
              <p className="mt-1 text-sm">{d.fix}</p>
              {showCode && d.after && <Code label="Решение рецензента" src={d.after} />}
            </div>
          )}
        </>
      )}
    </li>
  );
}

interface Props {
  bug: MergedBug;
  reviews: MergedReview[];
  agents: AgentInfo[];
  comments: DevComment[];
  mark?: Mark;
  showCode: boolean;
  onDeleteComment: (id: string) => void;
}

export function ReviewsPanel({ bug, reviews, agents, comments, mark, showCode, onDeleteComment }: Props) {
  const author = agents.find((a) => a.index === bug.authorIndex);
  const others = reviews.filter((r) => r.agentIndex !== bug.authorIndex);
  return (
    <ul className="space-y-2.5">
      <li className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-paper/60 px-3.5 py-2 text-sm">
        <span className="font-extrabold">{author ? agentTitle(author) : `№${bug.authorIndex}`}</span>
        <Score score={author?.score ?? null} />
        <span className="text-ink-2">автор находки и решения в карточке; за себя не голосует</span>
      </li>
      {others.map((r) => <ReviewItem key={r.agentIndex} review={r} bug={bug} agent={agents.find((a) => a.index === r.agentIndex)} showCode={showCode} />)}
      {!others.length && <li className="px-1 text-sm text-ink-3">Отзывов других агентов пока нет.</li>}
      {comments.map((c) => (
        <li key={c.id} className="rounded-xl border-2 border-ring bg-[#fff9e3] p-3.5">
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span className="font-extrabold">Главный разработчик</span>
            {mark && <span title={markOf(mark)?.label}>{markOf(mark)?.icon}</span>}
            <span className="num text-xs text-ink-3">{c.date}</span>
            <button type="button" onClick={() => onDeleteComment(c.id)} className="ml-auto text-xs font-bold text-crit hover:underline">удалить</button>
          </div>
          <p className="mt-1 whitespace-pre-wrap text-[15px]">{c.text}</p>
        </li>
      ))}
    </ul>
  );
}
