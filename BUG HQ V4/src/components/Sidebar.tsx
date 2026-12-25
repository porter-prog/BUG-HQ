import { useState } from "react";
import { CAT_LABEL, CATEGORIES, EXISTS_ICON, LEVELS, MARKS, SEVERITIES, SEV_LABEL, agentTitle, levelLabel } from "../core/labels";
import type { AgentInfo, Category, Exists, Mark, Severity } from "../core/types";

export interface Filters {
  q: string;
  sev: Severity | "all";
  /** Уровень серьёзности 0–4 (итог по отзывам или зафиксированный разработчиком) */
  level: number | "all";
  cat: Category | "all";
  author: number | 0;
  verdict: Exists | "all";
  mark: Mark | "none" | "all";
  hideClosed: boolean;
}
export const NO_FILTERS: Filters = { q: "", sev: "all", level: "all", cat: "all", author: 0, verdict: "all", mark: "all", hideClosed: false };

interface Props {
  f: Filters;
  set: (patch: Partial<Filters>) => void;
  agents: AgentInfo[];
  shown: number;
  total: number;
  reviewed: number;
  showCode: boolean;
  onShowCode: (v: boolean) => void;
}

const field = "mt-1 w-full rounded-lg border border-line bg-white px-2.5 py-2 text-sm outline-none focus:border-blue";
const label = "block text-xs font-extrabold uppercase tracking-wider text-ink-3";

export function Sidebar({ f, set, agents, shown, total, reviewed, showCode, onShowCode }: Props) {
  const [open, setOpen] = useState(false);
  void levelLabel;
  const dirty = JSON.stringify(f) !== JSON.stringify(NO_FILTERS);
  return (
    <aside className="scroll-thin lg:sticky lg:top-4 lg:max-h-[calc(100vh-2rem)] lg:self-start lg:overflow-y-auto">
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full justify-between rounded-xl border border-line bg-white/80 px-4 py-2.5 text-sm font-bold lg:hidden">
        <span>Фильтры{dirty ? " · активны" : ""}</span>
        <span aria-hidden="true">{open ? "▲" : "▼"}</span>
      </button>
      <div className={`${open ? "block" : "hidden"} mt-3 space-y-3 rounded-2xl border border-line bg-white/80 p-4 lg:mt-0 lg:block`}>
        <label className={label}>
          Поиск
          <input type="search" value={f.q} onChange={(e) => set({ q: e.target.value })} placeholder="слово, файл или номер" className={`${field} font-normal normal-case`} />
        </label>
        <p className="num text-xs text-ink-3">Показано {shown} из {total} · с отзывами {reviewed}</p>
        <label className={label}>
          Серьёзность
          <select value={f.sev} onChange={(e) => set({ sev: e.target.value as Filters["sev"] })} className={`${field} normal-case`}>
            <option value="all">Любая</option>
            {SEVERITIES.map((s) => <option key={s} value={s}>{SEV_LABEL[s]}</option>)}
          </select>
        </label>
        <label className={label}>
          Уровень серьёзности
          <select value={String(f.level)} onChange={(e) => set({ level: e.target.value === "all" ? "all" : Number(e.target.value) })} className={`${field} normal-case`}>
            <option value="all">Любой</option>
            {LEVELS.map((l) => <option key={l.v} value={l.v}>{l.icon} {l.label}</option>)}
          </select>
        </label>
        <label className={label}>
          Категория
          <select value={f.cat} onChange={(e) => set({ cat: e.target.value as Filters["cat"] })} className={`${field} normal-case`}>
            <option value="all">Все</option>
            {CATEGORIES.map((c) => <option key={c} value={c}>{CAT_LABEL[c]}</option>)}
          </select>
        </label>
        <label className={label}>
          Кто нашёл
          <select value={f.author} onChange={(e) => set({ author: Number(e.target.value) })} className={`${field} normal-case`}>
            <option value={0}>Все модели</option>
            {agents.map((a) => <option key={a.index} value={a.index}>{agentTitle(a)}</option>)}
          </select>
        </label>
        <label className={label}>
          Вердикт: наличие бага
          <select value={f.verdict} onChange={(e) => set({ verdict: e.target.value as Filters["verdict"] })} className={`${field} normal-case`}>
            <option value="all">Любой</option>
            <option value="yes">{EXISTS_ICON.yes} баг есть</option>
            <option value="doubt">{EXISTS_ICON.doubt} под вопросом</option>
            <option value="no">{EXISTS_ICON.no} бага нет</option>
          </select>
        </label>
        <label className={label}>
          Отметка разработчика
          <select value={f.mark} onChange={(e) => set({ mark: e.target.value as Filters["mark"] })} className={`${field} normal-case`}>
            <option value="all">Любая</option>
            <option value="none">Без отметки</option>
            {MARKS.map((m) => <option key={m.id} value={m.id}>{m.icon} {m.label}</option>)}
          </select>
        </label>
        <div className="space-y-2 border-t border-line pt-3 text-sm font-bold text-ink-2">
          <label className="flex items-center gap-2"><input type="checkbox" checked={f.hideClosed} onChange={(e) => set({ hideClosed: e.target.checked })} className="h-4 w-4 accent-[#0b57d0]" />Скрыть закрытые (✔️ ❌ ⏸️ 0️⃣)</label>
          <label className="flex items-center gap-2"><input type="checkbox" checked={showCode} onChange={(e) => onShowCode(e.target.checked)} className="h-4 w-4 accent-[#0b57d0]" />Показывать код</label>
        </div>
        {dirty && <button type="button" onClick={() => set(NO_FILTERS)} className="w-full rounded-lg border border-line bg-white py-2 text-sm font-bold text-blue-deep hover:bg-paper-2">Сбросить фильтры</button>}
      </div>
    </aside>
  );
}
