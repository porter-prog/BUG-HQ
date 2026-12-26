"use client";
import { PROJECT, agentName, agentOf, agentScore } from "@/core/labels";
import type { Voter } from "@/core/rules";
import type { Db, DevOp } from "@/core/types";

export interface Ctx {
  db: Db;
  showCode: boolean;
  act: (...ops: DevOp[]) => void;
  copy: (text: string, what: string) => void;
  /** Открыть экспорт данных с выбранными багами */
  exportBugs: (ids: string[]) => void;
}

export const who = (db: Db, i: number) => {
  const a = agentOf(db.agents, i);
  return { index: i, name: db.dev.agents[i]?.name ?? a.name, score: db.dev.agents[i]?.score ?? a.score };
};
export const fullName = (db: Db, i: number) => `№${i} ${agentName(who(db, i))} ${agentScore(who(db, i))}`;

/** Индекс интеллекта модели — отдельный заметный значок, не продолжение названия */
export function Score({ score }: { score: number | null }) {
  return (
    <span className="num inline-block whitespace-nowrap rounded-md border border-line bg-white px-1.5 py-0.5 text-xs font-bold leading-4 text-ink-2" title="Индекс интеллекта/эффективности: 10 — SOTA, 1 — устаревшая модель">
      {score === null ? "оценка —/10" : `${score}/10`}
    </span>
  );
}

export function Who({ db, i, strong }: { db: Db; i: number; strong?: boolean }) {
  const a = who(db, i);
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <span className={strong ? "font-extrabold" : "font-bold"}>№{i} {agentName(a)}</span>
      <Score score={a.score} />
    </span>
  );
}

/**
 * «Скопировать issue» + «New issue». Кнопка New issue открывает GitHub с заголовком и текстом;
 * длинный текст в ссылку не помещается — тогда он кладётся в буфер и его нужно вставить (Ctrl/⌘+V).
 */
export function IssueActions({ ctx, title, full, body, label }: { ctx: Ctx; title: string; full: string; body: string; label: string }) {
  const base = `${PROJECT.newIssue}?title=${encodeURIComponent(title)}`;
  const withBody = `${base}&body=${encodeURIComponent(body)}`;
  const short = withBody.length < 7000;
  return (
    <>
      <button type="button" className="btn btn-primary no-print" onClick={() => ctx.copy(full, `${label}: issue`)}>Скопировать issue</button>
      <a className="btn no-print" target="_blank" rel="noreferrer" href={short ? withBody : base}
        title={short ? "Откроется новый issue с готовым текстом" : "Текст длинный: он скопируется в буфер, вставьте его в описание"}
        onClick={() => { if (!short) ctx.copy(body, `${label}: вставьте текст в описание issue (Ctrl/⌘+V)`); }}>New issue ↗</a>
    </>
  );
}

export function Code({ label, src, red }: { label: string; src: string; red?: boolean }) {
  return (
    <div className={`mt-2 overflow-hidden rounded-[10px] ${red ? "border-2 border-crit shadow-[0_0_0_4px_rgba(179,18,46,0.18)]" : ""}`}>
      <div className={`px-3 py-1 text-xs font-bold ${red ? "bg-crit text-white" : "bg-ink-2 text-paper"}`}>{label}</div>
      <pre className="codeblock !rounded-t-none">{src}</pre>
    </div>
  );
}

/** Счётчик как на реддите + кто как голосовал */
export function Votes({ voters, db }: { voters: Voter[]; db: Db }) {
  const score = voters.reduce((s, v) => s + v.value, 0);
  const how = { author: "автор", vote: "голос", review: "по отзыву" };
  return (
    <div className="flex flex-wrap items-center gap-1.5 text-xs">
      <span className={`num rounded-md px-1.5 py-0.5 text-sm font-extrabold ${score > 0 ? "bg-low/10 text-low" : score < 0 ? "bg-crit/10 text-crit" : "bg-paper-2"}`}>
        {score < 0 ? "👎" : "👍"} {score}
      </span>
      {voters.map((v) => (
        <span key={v.agent} className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 ${v.value > 0 ? "bg-paper-2 text-ink-2" : "bg-crit/10 text-crit"}`}>
          {v.value > 0 ? "👍" : "👎"} №{v.agent} {agentName(who(db, v.agent))} <Score score={who(db, v.agent).score} /> <span className="opacity-60">({how[v.how]})</span>
        </span>
      ))}
    </div>
  );
}

export function Decision({ bugId, agent, decision, ctx }: { bugId: string; agent: number; decision?: "accept" | "reject"; ctx: Ctx }) {
  const set = (v: "accept" | "reject") => ctx.act({ type: "solution", bugId, agent, value: decision === v ? null : v });
  return (
    <div className="no-print flex flex-wrap gap-1.5">
      <button type="button" aria-pressed={decision === "accept"} onClick={() => set("accept")} className={`btn btn-sm ${decision === "accept" ? "!border-low !bg-low !text-white" : ""}`}>✅ Подтвердить решение</button>
      <button type="button" aria-pressed={decision === "reject"} onClick={() => set("reject")} className={`btn btn-sm ${decision === "reject" ? "!border-crit !bg-crit !text-white" : ""}`}>❌ Отклонить, искать новое</button>
    </div>
  );
}
