import { useState } from "react";
import type { TestResult } from "../report/types";

interface Props {
  tests: TestResult[];
  q: string;
  onOpenBug: (id: string) => void;
}

type F = "ALL" | "FAIL" | "PASS" | "INFO";

export function TestsTable({ tests, q, onOpenBug }: Props) {
  const [f, setF] = useState<F>("ALL");
  const needle = q.trim().toLowerCase();
  const count = (x: F) => (x === "ALL" ? tests.length : tests.filter((t) => t.status === x).length);
  const rows = tests.filter((t) => (f === "ALL" || t.status === f) && (!needle || `${t.id} ${t.name} ${t.detail} ${t.bug ?? ""}`.toLowerCase().includes(needle)));

  const tabs: [F, string][] = [["ALL", "Все"], ["FAIL", "Провалено"], ["PASS", "Пройдено"], ["INFO", "Инфо"]];

  return (
    <div className="overflow-hidden rounded-2xl border border-line bg-white/80">
      <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
        {tabs.map(([k, label]) => (
          <button key={k} type="button" onClick={() => setF(k)} aria-pressed={f === k}
            className={`rounded-lg px-3 py-1 text-sm font-bold transition-colors ${f === k ? "bg-ink text-paper" : "text-ink-2 hover:bg-paper-2"}`}>
            {label} <span className="num font-normal opacity-70">{count(k)}</span>
          </button>
        ))}
        <span className="ml-auto text-xs text-ink-3">Поиск из боковой панели применяется и к таблице</span>
      </div>
      <div className="scroll-thin max-h-[560px] overflow-auto">
        <table className="w-full border-collapse text-left text-sm">
          <thead className="sticky top-0 bg-paper-2 text-xs uppercase tracking-wider text-ink-3">
            <tr>
              <th className="w-14 px-4 py-2 font-extrabold">#</th>
              <th className="px-2 py-2 font-extrabold">Проверка</th>
              <th className="w-24 px-2 py-2 font-extrabold">Результат</th>
              <th className="px-4 py-2 font-extrabold">Детали</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} className="border-t border-line align-top transition-colors hover:bg-blue-soft/50">
                <td className="num px-4 py-2.5 font-bold text-ink-2">{t.id}</td>
                <td className="px-2 py-2.5 pr-4">
                  <div>{t.name}</div>
                  {t.bug && (
                    <button type="button" onClick={() => onOpenBug(t.bug!)} className="num mt-0.5 rounded bg-paper-2 px-1.5 text-xs font-bold text-blue-deep hover:bg-blue-soft">
                      → {t.bug}
                    </button>
                  )}
                </td>
                <td className="px-2 py-2.5">
                  <span className={`inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-extrabold ${t.status === "PASS" ? "bg-low/10 text-low" : t.status === "FAIL" ? "bg-crit/10 text-crit" : "bg-med/10 text-med"}`}>
                    <span className="num">{t.status === "PASS" ? "✓" : t.status === "FAIL" ? "✕" : "i"}</span>
                    {t.status}
                  </span>
                </td>
                <td className="px-4 py-2.5 text-ink-2">{t.detail}</td>
              </tr>
            ))}
            {!rows.length && (
              <tr>
                <td colSpan={4} className="px-4 py-10 text-center text-ink-3">По этому запросу проверок нет.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
