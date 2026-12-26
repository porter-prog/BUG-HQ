"use client";
import { agentName, agentOf, agentScore } from "@/core/labels";
import type { Voter } from "@/core/rules";
import type { Db, DevOp } from "@/core/types";

export interface Ctx {
  db: Db;
  showCode: boolean;
  act: (...ops: DevOp[]) => void;
  copy: (text: string, what: string) => void;
}

export const who = (db: Db, i: number) => {
  const a = agentOf(db.agents, i);
  return { index: i, name: db.dev.agents[i]?.name ?? a.name, score: db.dev.agents[i]?.score ?? a.score };
};
export const fullName = (db: Db, i: number) => `№${i} ${agentName(who(db, i))} ${agentScore(who(db, i))}`;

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
        <span key={v.agent} className={`rounded px-1.5 py-0.5 ${v.value > 0 ? "bg-paper-2 text-ink-2" : "bg-crit/10 text-crit"}`}>
          {v.value > 0 ? "👍" : "👎"} {fullName(db, v.agent)} <span className="opacity-60">({how[v.how]})</span>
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
