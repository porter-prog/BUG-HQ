import { useState } from "react";
import type { Category, Severity, Verify } from "../report/types";
import { CAT_LABEL, CATEGORIES, SEVERITIES, SEV_LABEL, VERIFY_LABEL } from "../report/types";

interface Props {
  sev: Set<Severity>;
  onSev: (s: Severity) => void;
  cat: Category | "all";
  onCat: (c: Category | "all") => void;
  ver: Verify | "all";
  onVer: (v: Verify | "all") => void;
  hideSubmitted: boolean;
  onHideSubmitted: (v: boolean) => void;
  q: string;
  onQ: (v: string) => void;
  showCode: boolean;
  onShowCode: (v: boolean) => void;
  sevCounts: Record<Severity, number>;
  catCounts: Record<Category, number>;
  submitted: number;
  total: number;
  shown: number;
  onReset: () => void;
}

const chip = "rounded-lg border px-2.5 py-1 text-xs font-bold transition-colors active:scale-[0.97]";
const chipOn = "border-ink bg-ink text-paper";
const chipOff = "border-line bg-white text-ink-2 hover:border-ink-3";

export function Sidebar(p: Props) {
  const [open, setOpen] = useState(false);
  const activeFilters =
    SEVERITIES.filter((s) => !p.sev.has(s)).length +
    (p.cat !== "all" ? 1 : 0) +
    (p.ver !== "all" ? 1 : 0) +
    (p.hideSubmitted ? 1 : 0) +
    (p.q ? 1 : 0);
  const pct = p.total ? Math.round((p.submitted / p.total) * 100) : 0;

  return (
    <aside className="scroll-thin lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto lg:pb-1 lg:pr-1">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between rounded-xl border border-line bg-white/80 px-4 py-2.5 text-sm font-bold lg:hidden"
        aria-expanded={open}
      >
        <span>Фильтры{activeFilters ? ` · активны: ${activeFilters}` : ""}</span>
        <span className="text-ink-3" aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>

      <div className={`${open ? "block" : "hidden"} mt-3 space-y-4 lg:mt-0 lg:block`}>
        <section className="rounded-2xl border border-line bg-white/80 p-4">
          <div className="flex items-baseline justify-between">
            <div className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Отправлено на GitHub</div>
            <div className="num text-sm font-extrabold">{p.submitted}/{p.total}</div>
          </div>
          <div className="mt-2 h-2 overflow-hidden rounded-full bg-paper-2">
            <div className="h-full rounded-full bg-ring transition-[width] duration-300" style={{ width: `${pct}%` }} />
          </div>
          <p className="mt-2 text-xs leading-relaxed text-ink-3">Отметки хранятся в этом браузере.</p>
        </section>

        <section className="rounded-2xl border border-line bg-white/80 p-4">
          <label htmlFor="qa-search" className="text-xs font-extrabold uppercase tracking-wider text-ink-3">
            Поиск
          </label>
          <div className="relative mt-2">
            <svg className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-ink-3" width="15" height="15" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5L14 14" />
            </svg>
            <input
              id="qa-search"
              type="search"
              value={p.q}
              onChange={(e) => p.onQ(e.target.value)}
              placeholder="Слово, файл или номер"
              className="w-full rounded-lg border border-line bg-paper py-2 pl-9 pr-3 text-sm outline-none transition-colors placeholder:text-ink-3 focus:border-blue"
            />
          </div>
          <p className="num mt-2 text-xs text-ink-3">Показано {p.shown} из {p.total}</p>

          <div className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Серьёзность</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {SEVERITIES.map((s) => {
              const on = p.sev.has(s);
              return (
                <button key={s} type="button" onClick={() => p.onSev(s)} aria-pressed={on} className={`${chip} ${on ? chipOn : chipOff}`}>
                  <span
                    className="mr-1.5 inline-block h-2 w-2 rounded-full"
                    style={{ background: on ? "var(--color-paper)" : `var(--color-${s})` }}
                  />
                  {SEV_LABEL[s]} <span className="num font-normal opacity-70">{p.sevCounts[s]}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Категория</div>
          <div className="mt-1.5 flex flex-col gap-0.5">
            {(["all", ...CATEGORIES] as (Category | "all")[]).map((c) => {
              const on = p.cat === c;
              const n = c === "all" ? p.total : p.catCounts[c] ?? 0;
              if (c !== "all" && !n) return null;
              return (
                <button
                  key={c}
                  type="button"
                  onClick={() => p.onCat(c)}
                  aria-pressed={on}
                  className={`flex items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-sm transition-colors ${on ? "bg-blue-soft font-bold text-blue-deep" : "text-ink-2 hover:bg-paper-2"}`}
                >
                  <span>{c === "all" ? "Все категории" : CAT_LABEL[c]}</span>
                  <span className="num text-xs text-ink-3">{n}</span>
                </button>
              );
            })}
          </div>

          <div className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Подтверждение</div>
          <div className="mt-2 flex flex-wrap gap-1.5">
            {(["all", "test", "code", "manual"] as (Verify | "all")[]).map((v) => {
              const on = p.ver === v;
              return (
                <button key={v} type="button" onClick={() => p.onVer(v)} aria-pressed={on} className={`${chip} ${on ? chipOn : chipOff}`}>
                  {v === "all" ? "Любое" : VERIFY_LABEL[v]}
                </button>
              );
            })}
          </div>

          <div className="mt-4 space-y-2 border-t border-line pt-3 text-sm font-bold text-ink-2">
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={p.hideSubmitted} onChange={(e) => p.onHideSubmitted(e.target.checked)} className="h-4 w-4 cursor-pointer accent-[#0b57d0]" />
              Скрыть уже отправленные
            </label>
            <label className="flex cursor-pointer items-center gap-2.5">
              <input type="checkbox" checked={p.showCode} onChange={(e) => p.onShowCode(e.target.checked)} className="h-4 w-4 cursor-pointer accent-[#0b57d0]" />
              Показывать код
            </label>
          </div>
        </section>

        {activeFilters > 0 && (
          <button type="button" onClick={p.onReset} className="w-full rounded-xl border border-line bg-white/80 py-2 text-sm font-bold text-blue-deep hover:bg-paper-2">
            Сбросить фильтры
          </button>
        )}
      </div>
    </aside>
  );
}
