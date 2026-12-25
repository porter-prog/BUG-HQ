import { useState } from "react";
import { agentTitle } from "../core/labels";
import type { AgentInfo, MergedTest } from "../core/types";

interface Props {
  tests: MergedTest[];
  agents: AgentInfo[];
  onOpenBug: (id: string) => void;
}

export function TestsTable({ tests, agents, onOpenBug }: Props) {
  const [agent, setAgent] = useState(0);
  const [status, setStatus] = useState("ALL");
  const rows = tests.filter((t) => (!agent || t.agentIndex === agent) && (status === "ALL" || t.status === status));
  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white/80">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        <select aria-label="Чьи тесты" value={agent} onChange={(e) => setAgent(Number(e.target.value))} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm font-bold">
          <option value={0}>Все модели</option>
          {agents.map((a) => <option key={a.index} value={a.index}>{agentTitle(a)}</option>)}
        </select>
        <select aria-label="Результат" value={status} onChange={(e) => setStatus(e.target.value)} className="rounded-lg border border-line bg-white px-2.5 py-1.5 text-sm font-bold">
          <option value="ALL">Любой результат</option>
          <option value="FAIL">FAIL — проблема</option>
          <option value="PASS">PASS — не воспроизвелось</option>
          <option value="INFO">INFO</option>
        </select>
        <span className="num ml-auto text-sm text-ink-3">{rows.length} из {tests.length}</span>
      </div>
      <div className="scroll-thin max-h-[520px] overflow-auto">
        <table className="w-full min-w-[640px] border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-paper-2 text-xs uppercase tracking-wider text-ink-3">
            <tr><th className="px-4 py-2">#</th><th className="px-2 py-2">Проверка</th><th className="px-2 py-2">Итог</th><th className="px-4 py-2">Детали</th></tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={`${t.agentIndex}-${t.id}`} className="border-t border-line align-top">
                <td className="num px-4 py-2 font-bold text-ink-2">№{t.agentIndex}·{t.id}</td>
                <td className="px-2 py-2">
                  {t.name}
                  {t.bug && <button type="button" onClick={() => onOpenBug(t.bug!)} className="num ml-1.5 rounded bg-paper-2 px-1.5 text-xs font-bold text-blue-deep hover:bg-blue-soft">→ {t.bug}</button>}
                </td>
                <td className={`num px-2 py-2 font-extrabold ${t.status === "PASS" ? "text-low" : t.status === "FAIL" ? "text-crit" : "text-med"}`}>{t.status}</td>
                <td className="px-4 py-2 text-ink-2">{t.detail}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
