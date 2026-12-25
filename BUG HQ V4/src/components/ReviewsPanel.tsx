import { useState } from "react";
import { EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, agentName, agentScore, agentTitle, levelLabel, markOf } from "../core/labels";
import { hasSolution, solutionKey, voteScore } from "../core/merge";
import { issueReviews } from "../core/io";
import { SHOT_URLS } from "../core/packs";
import type { AgentInfo, Alert, Db, DevComment, Mark, MergedBug, MergedReview, SolutionVote } from "../core/types";
import { Code } from "./Code";

export function Score({ score }: { score: number | null }) {
  return (
    <span className="num rounded-md border border-line bg-white px-1.5 py-0.5 text-xs font-bold text-ink-2" title="Индекс интеллекта/эффективности: 10 — SOTA, 1 — устаревшая модель">
      {score === null ? "оценка —/10" : `${score}/10`}
    </span>
  );
}

/** Голоса агентов за решение: счёт и кто как голосовал (модель и её индекс). */
export function VotePill({ votes, agents }: { votes: SolutionVote[]; agents: AgentInfo[] }) {
  if (!votes.length) return null;
  const score = voteScore(votes);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" title="Голоса других агентов за это решение (+1 / −1)">
      <span className={`num rounded-md px-1.5 py-0.5 font-bold ${score >= 0 ? "bg-low/10 text-low" : "bg-crit/10 text-crit"}`}>
        {score > 0 ? "👍" : score < 0 ? "👎" : "👍👎"} {score > 0 ? `+${score}` : score}
      </span>
      {votes.map((v) => {
        const a = agents.find((x) => x.index === v.byAgent);
        return (
          <span key={v.byAgent} className="rounded bg-paper-2 px-1.5 py-0.5 text-ink-2">
            №{v.byAgent} {agentName(a)} {agentScore(a)} {v.value > 0 ? "↑" : "↓"}
          </span>
        );
      })}
    </div>
  );
}

export function AlertBox({ alert, agents }: { alert: Alert; agents: AgentInfo[] }) {
  return (
    <div role="alert" className="mb-2.5 rounded-xl border-2 border-crit bg-crit/10 p-3">
      <div className="font-extrabold text-crit">☎️ RED LINE ALERT · {agentTitle(agents.find((x) => x.index === alert.agent) ?? { index: alert.agent, name: null })}</div>
      <p className="mt-1 whitespace-pre-wrap">{alert.text}</p>
    </div>
  );
}

interface Props {
  bug: MergedBug;
  db: Db;
  reviews: MergedReview[];
  comments: DevComment[];
  marks: Mark[];
  alerts: Alert[];
  showCode: boolean;
  onDeleteComment: (id: string) => void;
  onSolution: (bugId: string, ofAgent: number, v: "accept" | "reject" | null) => void;
  /** Включить/выключить отзыв агента в тексте issue */
  onIssueReview: (bugId: string, agent: number | null) => void;
  onIssueSkip: (bugId: string, agent: number) => void;
}

export function ReviewsPanel({ bug, db, reviews, comments, marks, alerts, showCode, onDeleteComment, onSolution, onIssueReview, onIssueSkip }: Props) {
  const [open, setOpen] = useState<number | null>(null);
  const [openShots, setOpenShots] = useState(false);
  const dev = db.developer;
  const author = db.agents.find((a) => a.index === bug.authorIndex);
  const others = reviews.filter((r) => r.agentIndex !== bug.authorIndex);
  const inIssue = new Set(issueReviews(bug, db).map((r) => r.agentIndex));
  const explicit = dev.issueReview[bug.id];
  const shots = db.shots.filter((s) => s.bugId === bug.id);
  const by = (i: number) => db.agents.find((a) => a.index === i);

  return (
    <div>
      {alerts.map((a) => <AlertBox key={a.agent} alert={a} agents={db.agents} />)}
      <ul className="space-y-2.5">
        <li className="flex flex-wrap items-center gap-2 rounded-xl border border-dashed border-line bg-paper/60 px-3.5 py-2 text-sm">
          <span className="font-extrabold">{author ? agentTitle(author) : `агент №${bug.authorIndex}`}</span>
          <Score score={author?.score ?? null} />
          <span className="text-ink-2">автор находки; его решение — в карточке, за себя не голосует</span>
        </li>

        {others.map((r) => {
          const agent = by(r.agentIndex);
          const lv = levelLabel(r.sev);
          const own = hasSolution(r);
          const dec = dev.solutions[solutionKey(bug.id, r.agentIndex)];
          const rv = db.solutionVotes.filter((v) => v.bugId === bug.id && v.ofAgent === r.agentIndex && v.byAgent !== r.agentIndex);
          const key = solutionKey(bug.id, r.agentIndex);
          const skipped = dev.issueSkip.includes(key);
          const shown = inIssue.has(r.agentIndex);
          return (
            <li key={r.agentIndex} className={`rounded-xl border bg-white p-3.5 ${shown ? "border-blue/50" : "border-line"}`}>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold">{agent ? agentTitle(agent) : `агент №${r.agentIndex}`}</span>
                <Score score={agent?.score ?? null} />
                <span className="text-xl leading-none" role="img" aria-label={`${EXISTS_TEXT[r.exists]}, ${FIX_TEXT[r.fix]}`} title={`${EXISTS_TEXT[r.exists]}; ${FIX_TEXT[r.fix]}`}>
                  {EXISTS_ICON[r.exists]}{FIX_ICON[r.fix]}
                </span>
                <span className="rounded bg-paper-2 px-1.5 py-0.5 text-xs font-bold text-ink-2" title="Критичность по оценке рецензента">критичность {lv.icon} {r.sev}/4</span>
                <span className="text-xs text-ink-3">{EXISTS_TEXT[r.exists]} · {FIX_TEXT[r.fix]}</span>
                <button type="button" aria-pressed={shown} onClick={() => (shown && explicit === r.agentIndex ? onIssueReview(bug.id, null) : onIssueReview(bug.id, r.agentIndex))} title="Этот отзыв попадёт в текст issue (остальные отзывы туда не отправляются)"
                  className={`ml-auto rounded-lg border px-2 py-1 text-xs font-bold ${shown ? "border-blue bg-blue text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>
                  {shown ? "✔ В issue" : "Включить в issue"}
                </button>
                {shown && explicit !== r.agentIndex && own && (
                  <button type="button" onClick={() => onIssueSkip(bug.id, r.agentIndex)} className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-bold text-ink-2 hover:bg-paper-2">не отправлять</button>
                )}
                {skipped && <button type="button" onClick={() => onIssueSkip(bug.id, r.agentIndex)} className="rounded-lg border border-line bg-white px-2 py-1 text-xs font-bold text-ink-2 hover:bg-paper-2">вернуть в issue</button>}
              </div>
              {r.text.split("\n\n").map((p, i) => <p key={i} className="mt-2 text-[15px]">{p}</p>)}
              {r.evidence && <p className="mt-2 rounded-lg bg-blue-soft px-3 py-2 text-sm text-blue-deep"><b>Как проверено:</b> {r.evidence}</p>}
              {own && (
                <div className="mt-2.5 rounded-lg border border-line bg-paper/50 p-2.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Своё решение</span>
                    <VotePill votes={rv} agents={db.agents} />
                    <div className="ml-auto flex gap-1.5">
                      <button type="button" aria-pressed={dec === "accept"} onClick={() => onSolution(bug.id, r.agentIndex, dec === "accept" ? null : "accept")}
                        className={`rounded-lg border px-2 py-1 text-xs font-bold ${dec === "accept" ? "border-low bg-low text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>✅ Подтвердить решение</button>
                      <button type="button" aria-pressed={dec === "reject"} onClick={() => onSolution(bug.id, r.agentIndex, dec === "reject" ? null : "reject")}
                        className={`rounded-lg border px-2 py-1 text-xs font-bold ${dec === "reject" ? "border-crit bg-crit text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>❌ Искать новое</button>
                    </div>
                  </div>
                  {dec && <p className={`mt-2 text-sm font-bold ${dec === "accept" ? "text-low" : "text-crit"}`}>{dec === "accept" ? "✅ Решение подтверждено разработчиком" : "❌ Отклонено разработчиком — агенты ищут новое решение"}</p>}
                  <button type="button" onClick={() => setOpen(open === r.agentIndex ? null : r.agentIndex)} aria-expanded={open === r.agentIndex} className="mt-2 rounded-lg border border-blue/40 px-3 py-1 text-sm font-bold text-blue-deep hover:bg-blue-soft">
                    {open === r.agentIndex ? "Свернуть" : "Подробнее: своё решение"}
                  </button>
                  {open === r.agentIndex && (
                    <div className="mt-3 border-l-4 border-blue/30 pl-3.5">
                      <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Как воспроизвести</h5>
                      <ol className="mt-1 list-decimal pl-5 text-sm">{(r.detail!.steps ?? bug.steps).map((s, i) => <li key={i}>{s}</li>)}</ol>
                      <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h5>
                      <p className="mt-1 text-sm">{r.detail!.cause ?? bug.cause}</p>
                      {showCode && r.detail!.before && <Code label="Сейчас" src={r.detail!.before} />}
                      <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h5>
                      <p className="mt-1 text-sm">{r.detail!.fix}</p>
                      {showCode && r.detail!.after && <Code label="Решение рецензента" src={r.detail!.after} />}
                    </div>
                  )}
                </div>
              )}
            </li>
          );
        })}
        {shots.length > 0 && (
          <li className="rounded-xl border border-line bg-paper/60 p-3">
            <button type="button" onClick={() => setOpenShots((v) => !v)} aria-expanded={openShots} className="text-xs font-extrabold uppercase tracking-wider text-ink-3 hover:text-ink">
              📷 Скриншоты агентов ({shots.length}) {openShots ? "▲" : "▼"}
            </button>
            {openShots && (
              <div className="mt-2 flex flex-wrap gap-2">
                {shots.map((s) => (SHOT_URLS[s.file] ? (
                  <a key={s.file} href={SHOT_URLS[s.file]} target="_blank" rel="noreferrer" className="block w-48 rounded-lg border border-line bg-white p-1 text-xs hover:border-blue">
                    <img src={SHOT_URLS[s.file]} alt={s.label} className="w-full rounded" loading="lazy" />
                    <span className="mt-1 block px-0.5 text-ink-2">{s.label} · №{s.agent}</span>
                  </a>
                ) : <span key={s.file} className="text-xs text-crit">скриншот {s.file} не найден</span>))}
              </div>
            )}
          </li>
        )}
        {!others.length && <li className="px-1 text-sm text-ink-3">Отзывов других агентов пока нет.</li>}
        {comments.map((c) => (
          <li key={c.id} className="rounded-xl border-2 border-ring bg-[#fff9e3] p-3.5">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="font-extrabold">Главный разработчик</span>
              {marks.map((m) => <span key={m} title={markOf(m)?.label}>{markOf(m)?.icon}</span>)}
              <span className="num text-xs text-ink-3">{c.date}</span>
              <button type="button" onClick={() => onDeleteComment(c.id)} className="ml-auto text-xs font-bold text-crit hover:underline">удалить</button>
            </div>
            <p className="mt-1 whitespace-pre-wrap text-[15px]">{c.text}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
