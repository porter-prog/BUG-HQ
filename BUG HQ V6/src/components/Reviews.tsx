"use client";
import { useState } from "react";
import { EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, level } from "@/core/labels";
import { activeAlerts, solutionsOf, solKey } from "@/core/rules";
import type { MergedBug, MergedReview } from "@/core/types";
import { Code, Decision, Votes, Who, type Ctx } from "./shared";

function ReviewItem({ bug, r, ctx }: { bug: MergedBug; r: MergedReview; ctx: Ctx }) {
  const [open, setOpen] = useState(false);
  const { db } = ctx;
  const sol = r.detail ? solutionsOf(db, bug).find((s) => !s.isCard && s.agent === r.agentIndex) : undefined;
  const inIssue = db.dev.issueReviews[bug.id]?.includes(r.agentIndex) ?? false;
  return (
    <li className={`rounded-xl border bg-white p-3.5 ${inIssue ? "border-blue" : "border-line"} ${r.flag ? "opacity-80" : ""}`}>
      <div className="flex flex-wrap items-center gap-2">
        <Who db={db} i={r.agentIndex} strong />
        <span className="text-xl leading-none" title={`${EXISTS_TEXT[r.exists]}; ${FIX_TEXT[r.fix]}`}>{EXISTS_ICON[r.exists]}{FIX_ICON[r.fix]}</span>
        {r.sev !== undefined && <span className="rounded bg-paper-2 px-1.5 py-0.5 text-xs font-bold">критичность {level(r.sev).icon} {level(r.sev).label}</span>}
        <span className="text-xs text-ink-3">{EXISTS_TEXT[r.exists]} · {FIX_TEXT[r.fix]}</span>
        <button type="button" aria-pressed={inIssue} onClick={() => ctx.act({ type: "issueReview", bugId: bug.id, agent: r.agentIndex })} className={`btn btn-sm no-print ml-auto ${inIssue ? "btn-primary" : ""}`}>
          {inIssue ? "✔ Пойдёт в issue" : "Включить в issue"}
        </button>
      </div>
      {r.flag && <p className="mt-2 rounded-lg border border-med/40 bg-med/10 px-3 py-1.5 text-sm font-bold text-med">⚠ {r.flag}</p>}
      {r.text.split("\n\n").map((p, i) => <p key={i} className="mt-2">{p}</p>)}
      {r.evidence && <p className="mt-2 rounded-lg bg-blue-soft px-3 py-2 text-sm text-blue-deep"><b>Как проверено:</b> {r.evidence}</p>}
      {sol && (
        <div className="mt-2.5 space-y-2 rounded-lg border border-line bg-paper/60 p-2.5">
          <div className="cap">Своё решение</div>
          <Votes voters={sol.voters} db={db} />
          <Decision bugId={bug.id} agent={r.agentIndex} decision={db.dev.solutions[solKey(bug.id, r.agentIndex)]} ctx={ctx} />
          <button type="button" className="btn btn-sm !border-blue/40 !text-blue-deep" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Свернуть" : "Подробнее"}</button>
          {open && (
            <div className="border-l-4 border-blue/30 pl-3">
              <div className="cap mt-1">Как воспроизвести</div>
              <ol className="list-decimal pl-5 text-sm">{sol.steps.map((s, i) => <li key={i}>{s}</li>)}</ol>
              <div className="cap mt-3">Причина</div>
              <p className="text-sm">{sol.cause}</p>
              {ctx.showCode && sol.before && <Code label="Сейчас" src={sol.before} />}
              <div className="cap mt-3">Как исправить</div>
              <p className="text-sm">{sol.fix}</p>
              {ctx.showCode && sol.after && <Code label="Решение рецензента" src={sol.after} />}
            </div>
          )}
        </div>
      )}
    </li>
  );
}

export function Reviews({ bug, ctx }: { bug: MergedBug; ctx: Ctx }) {
  const { db } = ctx;
  const reviews = db.reviews.filter((r) => r.bugId === bug.id);
  const comments = db.dev.comments.filter((c) => c.bugId === bug.id);
  const alerts = db.alerts.filter((a) => a.bugId === bug.id);
  return (
    <div className="mt-4 space-y-2.5">
      {alerts.map((a) => {
        const ignored = !activeAlerts(db, bug.id).includes(a);
        return (
          <div key={a.agent} className={`rounded-xl border-2 p-3 ${ignored ? "border-line bg-paper-2 opacity-70" : "border-crit bg-crit/10"}`}>
            <div className="flex flex-wrap items-center gap-2 font-extrabold text-crit">
              ☎️ RED LINE ALERT · <Who db={db} i={a.agent} />
              <button type="button" className="btn btn-sm no-print ml-auto !text-ink" onClick={() => ctx.act({ type: "alert", key: solKey(bug.id, a.agent) })}>{ignored ? "Вернуть тревогу" : "Снять тревогу"}</button>
            </div>
            <p className="mt-1">{a.text}</p>
          </div>
        );
      })}
      {comments.map((c) => (
        <div key={c.id} className="rounded-xl border-2 border-ring bg-ring/10 p-3">
          <div className="flex items-center gap-2 text-sm font-extrabold">
            👨‍💻 Главный разработчик <span className="font-normal text-ink-3">{c.date}</span>
            <button type="button" className="btn btn-sm no-print ml-auto" onClick={() => ctx.act({ type: "deleteComment", id: c.id })}>Удалить</button>
          </div>
          <p className="mt-1 whitespace-pre-wrap">{c.text}</p>
        </div>
      ))}
      <div className="rounded-xl border border-dashed border-line bg-paper/60 px-3.5 py-2 text-sm">
        <Who db={db} i={bug.authorIndex} strong /> — нашёл баг; его решение в карточке и по умолчанию имеет 👍 1.
      </div>
      {solutionsOf(db, bug).filter((s) => !s.isCard && !reviews.some((r) => r.agentIndex === s.agent)).map((s) => (
        <div key={s.agent} className="space-y-2 rounded-xl border border-line bg-white p-3.5">
          <Who db={db} i={s.agent} strong /> <span className="text-sm text-ink-3">— своё решение (отзыв не импортирован)</span>
          <p className="text-sm">{s.fix}</p>
          {ctx.showCode && s.after && <Code label="Решение агента" src={s.after} />}
          <Votes voters={s.voters} db={db} />
          <Decision bugId={bug.id} agent={s.agent} decision={s.decision} ctx={ctx} />
        </div>
      ))}
      {reviews.length === 0 && <p className="text-sm text-ink-3">Отзывов пока нет.</p>}
      <ul className="space-y-2.5">{reviews.map((r) => <ReviewItem key={r.agentIndex} bug={bug} r={r} ctx={ctx} />)}</ul>
    </div>
  );
}
