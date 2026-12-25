import { useState } from "react";
import { EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, agentShort, agentTitle, levelLabel, markOf } from "../core/labels";
import { solutionKey, voteScore } from "../core/merge";
import type { AgentInfo, Alert, DevComment, Mark, MergedBug, MergedReview, Shot, SolutionVote } from "../core/types";
import { SHOT_URLS } from "../core/packs";
import { Code } from "./Code";

function Score({ score }: { score: number | null }) {
  return (
    <span className="num rounded-md border border-line bg-white px-1.5 py-0.5 text-xs font-bold text-ink-2" title="Индекс интеллекта/эффективности: 10 — SOTA, 1 — устаревшая модель">
      {score === null ? "оценка —/10" : `${score}/10`}
    </span>
  );
}

/** Голоса агентов за решение: счёт и кто как голосовал (модель и её индекс). */
function VotePill({ votes, agents, label }: { votes: SolutionVote[]; agents: AgentInfo[]; label: string }) {
  if (!votes.length) return null;
  const score = voteScore(votes);
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs" title={`${label}: голоса других агентов (+1 / −1), как оценка поста`}>
      <span className={`num rounded-md px-1.5 py-0.5 font-bold ${score >= 0 ? "bg-low/10 text-low" : "bg-crit/10 text-crit"}`}>
        {score > 0 ? "👍" : score < 0 ? "👎" : "👍👎"} {score > 0 ? `+${score}` : score}
      </span>
      {votes.map((v) => {
        const a = agents.find((x) => x.index === v.byAgent);
        return (
          <span key={v.byAgent} className="rounded bg-paper-2 px-1.5 py-0.5 text-ink-2">
            №{v.byAgent} {agentShort(a)} {v.value > 0 ? "↑" : "↓"}
          </span>
        );
      })}
    </div>
  );
}

interface Props {
  bug: MergedBug;
  reviews: MergedReview[];
  agents: AgentInfo[];
  comments: DevComment[];
  marks: Mark[];
  votes: SolutionVote[];
  solutions: Record<string, "accept" | "reject">;
  alerts: Alert[];
  shots: Shot[];
  showCode: boolean;
  onDeleteComment: (id: string) => void;
  onSolution: (bugId: string, ofAgent: number, v: "accept" | "reject" | null) => void;
}

export function ReviewsPanel({ bug, reviews, agents, comments, marks, votes, solutions, alerts, shots, showCode, onDeleteComment, onSolution }: Props) {
  const [open, setOpen] = useState(false);
  const author = agents.find((a) => a.index === bug.authorIndex);
  const others = reviews.filter((r) => r.agentIndex !== bug.authorIndex);
  const authorVotes = votes.filter((v) => v.ofAgent === bug.authorIndex && v.byAgent !== bug.authorIndex);
  const authorDec = solutions[solutionKey(bug.id, bug.authorIndex)];

  return (
    <div>
      {alerts.map((a) => (
        <div key={a.agent} role="alert" className="mb-2.5 rounded-xl border-2 border-crit bg-crit/10 p-3">
          <div className="font-extrabold text-crit">☎️ RED LINE ALERT · {agentTitle(agents.find((x) => x.index === a.agent) ?? { index: a.agent, name: null })}</div>
          <p className="mt-1 whitespace-pre-wrap">{a.text}</p>
        </div>
      ))}
      <ul className="space-y-2.5">
        <li className="rounded-xl border border-dashed border-line bg-paper/60 px-3.5 py-2 text-sm">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-extrabold">{author ? agentTitle(author) : `№${bug.authorIndex}`}</span>
            <Score score={author?.score ?? null} />
            <span className="text-ink-2">автор находки и решения (в карточке); за себя не голосует</span>
          </div>
          <div className="mt-1.5 flex flex-wrap items-center gap-2">
            <VotePill votes={authorVotes} agents={agents} label="Решение автора карточки" />
            <div className="ml-auto flex gap-1.5">
              <button type="button" aria-pressed={authorDec === "accept"} onClick={() => onSolution(bug.id, bug.authorIndex, authorDec === "accept" ? null : "accept")}
                className={`rounded-lg border px-2 py-1 text-xs font-bold ${authorDec === "accept" ? "border-low bg-low text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>✅ Подтвердить решение</button>
              <button type="button" aria-pressed={authorDec === "reject"} onClick={() => onSolution(bug.id, bug.authorIndex, authorDec === "reject" ? null : "reject")}
                className={`rounded-lg border px-2 py-1 text-xs font-bold ${authorDec === "reject" ? "border-crit bg-crit text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>❌ Искать новое</button>
            </div>
          </div>
        </li>

        {others.map((r) => {
          const agent = agents.find((a) => a.index === r.agentIndex);
          const lv = levelLabel(r.sev);
          const dec = solutions[solutionKey(bug.id, r.agentIndex)];
          const rv = votes.filter((v) => v.ofAgent === r.agentIndex && v.byAgent !== r.agentIndex);
          return (
            <li key={r.agentIndex} className="rounded-xl border border-line bg-white p-3.5">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-extrabold">{agent ? agentTitle(agent) : `№${r.agentIndex}`}</span>
                <Score score={agent?.score ?? null} />
                <span className="text-xl leading-none" role="img" aria-label={`${EXISTS_TEXT[r.exists]}, ${FIX_TEXT[r.fix]}`} title={`${EXISTS_TEXT[r.exists]}; ${FIX_TEXT[r.fix]}`}>
                  {EXISTS_ICON[r.exists]}{FIX_ICON[r.fix]}
                </span>
                <span className="rounded bg-paper-2 px-1.5 py-0.5 text-xs font-bold text-ink-2" title="Критичность по оценке рецензента">критичность {lv.icon} {r.sev}/4</span>
                <span className="text-xs text-ink-3">{EXISTS_TEXT[r.exists]} · {FIX_TEXT[r.fix]}</span>
              </div>
              {r.text.split("\n\n").map((p, i) => <p key={i} className="mt-2 text-[15px]">{p}</p>)}
              {r.evidence && <p className="mt-2 rounded-lg bg-blue-soft px-3 py-2 text-sm text-blue-deep"><b>Как проверено:</b> {r.evidence}</p>}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <VotePill votes={rv} agents={agents} label={`Решение агента №${r.agentIndex}`} />
                <div className="ml-auto flex gap-1.5">
                  <button type="button" aria-pressed={dec === "accept"} onClick={() => onSolution(bug.id, r.agentIndex, dec === "accept" ? null : "accept")}
                    className={`rounded-lg border px-2 py-1 text-xs font-bold ${dec === "accept" ? "border-low bg-low text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>✅ Подтвердить решение</button>
                  <button type="button" aria-pressed={dec === "reject"} onClick={() => onSolution(bug.id, r.agentIndex, dec === "reject" ? null : "reject")}
                    className={`rounded-lg border px-2 py-1 text-xs font-bold ${dec === "reject" ? "border-crit bg-crit text-white" : "border-line bg-white text-ink-2 hover:bg-paper-2"}`}>❌ Искать новое</button>
                </div>
              </div>
              {dec && <p className={`mt-2 text-sm font-bold ${dec === "accept" ? "text-low" : "text-crit"}`}>{dec === "accept" ? "✅ Решение подтверждено разработчиком" : "❌ Отклонено разработчиком — агенты ищут новое решение"}</p>}
              {r.detail && (
                <>
                  <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="mt-2.5 rounded-lg border border-blue/40 px-3 py-1 text-sm font-bold text-blue-deep hover:bg-blue-soft">
                    {open ? "Свернуть" : "Подробнее: своё решение"}
                  </button>
                  {open && (
                    <div className="mt-3 border-l-4 border-blue/30 pl-3.5">
                      <h5 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Как воспроизвести</h5>
                      <ol className="mt-1 list-decimal pl-5 text-sm">{(r.detail.steps ?? bug.steps).map((s, i) => <li key={i}>{s}</li>)}</ol>
                      <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h5>
                      <p className="mt-1 text-sm">{r.detail.cause ?? bug.cause}</p>
                      {showCode && r.detail.before && <Code label="Сейчас" src={r.detail.before} />}
                      <h5 className="mt-3 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h5>
                      <p className="mt-1 text-sm">{r.detail.fix}</p>
                      {showCode && r.detail.after && <Code label="Решение рецензента" src={r.detail.after} />}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
        {shots.length > 0 && (
          <li className="rounded-xl border border-line bg-paper/60 p-3">
            <div className="text-xs font-extrabold uppercase tracking-wider text-ink-3">📷 Скриншоты агентов</div>
            <div className="mt-2 flex flex-wrap gap-2">
              {shots.map((s) => (SHOT_URLS[s.file] ? (
                <a key={s.file} href={SHOT_URLS[s.file]} target="_blank" rel="noreferrer" className="block w-44 rounded-lg border border-line bg-white p-1 text-xs hover:border-blue">
                  <img src={SHOT_URLS[s.file]} alt={s.label} className="w-full rounded" loading="lazy" />
                  <span className="mt-1 block px-0.5 text-ink-2">{s.label} · №{s.agent}</span>
                </a>
              ) : <span key={s.file} className="text-xs text-crit">скриншот {s.file} не найден</span>))}
            </div>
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
