"use client";
import { useState } from "react";
import { LEVELS, MARKS, level } from "@/core/labels";
import { groupIssue, groupSolution, groupTitle } from "@/core/issue";
import { finalSolution, isRedLine, severityOf } from "@/core/rules";
import type { Group, MergedBug } from "@/core/types";
import { BugCard } from "./BugCard";
import { Code, IssueActions, Who, type Ctx } from "./shared";

export function GroupCard({ group, bugs, ctx }: { group: Group; bugs: MergedBug[]; ctx: Ctx }) {
  const { db, act } = ctx;
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState<string | null>(null);
  const top = level(Math.max(...bugs.map((b) => severityOf(db, b).value)));
  const common = groupSolution(db, group);
  const red = bugs.some((b) => isRedLine(db, b.id));
  return (
    <article id={`group-${group.id}`} className={`bug-card scroll-mt-32 overflow-hidden rounded-2xl border-2 bg-white/80 ${red ? "border-crit" : "border-blue/50"}`}>
      <div className="h-1.5 bg-blue" />
      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-md bg-blue px-2 py-0.5 text-[13px] text-white">🔗 {group.members.join(" + ")}</span>
          <span className="rounded-full bg-blue-soft px-2 py-0.5 text-blue-deep">общая карточка</span>
          <span>{top.icon} {top.label}</span>
          {red && <span className="rounded bg-crit px-2 py-0.5 text-white">☎️ RED LINE</span>}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          {title === null ? (
            <>
              <h3 className="text-xl font-extrabold">{group.title}</h3>
              <button type="button" className="btn btn-sm no-print" onClick={() => setTitle(group.title)}>Переименовать</button>
            </>
          ) : (
            <>
              <input aria-label="Название группы" className="field min-w-0 flex-1" value={title} onChange={(e) => setTitle(e.target.value)} />
              <button type="button" className="btn btn-sm" onClick={() => { if (title.trim()) act({ type: "groupRename", id: group.id, title: title.trim() }); setTitle(null); }}>Сохранить</button>
            </>
          )}
          <button type="button" className="btn btn-sm ml-auto" aria-expanded={open} onClick={() => setOpen(!open)}>{open ? "Скрыть карточки" : `Показать карточки (${bugs.length})`}</button>
        </div>
        <p className="mt-1 text-sm text-ink-2">Агенты решают проблему целиком и дают одно общее решение (поле <code>groupSolutions</code> пакета).</p>
        {common ? (
          <div className="mt-3 rounded-xl border-2 border-low/50 bg-low/5 p-3">
            <div className="cap !text-low">Общее решение {common.agent ? <Who db={db} i={common.agent} /> : ""}</div>
            <p><b>Причина:</b> {common.cause}</p>
            <p>{common.fix}</p>
            {ctx.showCode && common.after && <Code label="После исправления" src={common.after} />}
          </div>
        ) : <p className="mt-2 text-sm font-bold text-med">Общего решения от агентов ещё нет — в issue войдут полные разделы по каждой части.</p>}
        <ul className="mt-3 space-y-2">
          {bugs.map((b) => {
            const sol = finalSolution(db, b);
            return (
              <li key={b.id} className="rounded-xl border border-line bg-paper/50 p-3 text-sm">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="num rounded bg-ink px-1.5 text-xs font-bold text-paper">{b.id}</span><b>{b.title}</b>
                  <button type="button" className="btn btn-sm no-print ml-auto" onClick={() => act({ type: "groupRemove", id: group.id, bugId: b.id })}>Отделить</button>
                </div>
                <p className="mt-1"><b className="text-low">Решение:</b> {sol ? sol.fix : "требуется новое"}</p>
              </li>
            );
          })}
        </ul>
        <div className="no-print mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <IssueActions ctx={ctx} label="Общая карточка" title={groupTitle(db, group, bugs)} full={groupIssue(db, group)} body={groupIssue(db, group).split("\n\n").slice(1).join("\n\n")} />
          <button type="button" className="btn" onClick={() => ctx.exportBugs(group.members)}>📤 Экспорт карточек</button>
          <button type="button" className="btn" onClick={() => act({ type: "groupDelete", id: group.id })}>Разъединить всё</button>
          <select aria-label="Добавить баг в группу" className="field max-w-[260px] !text-xs" value="" onChange={(e) => e.target.value && act({ type: "groupAdd", id: group.id, bugId: e.target.value })}>
            <option value="">+ добавить баг…</option>
            {db.bugs.filter((b) => !db.dev.groups.some((g) => g.members.includes(b.id))).map((b) => <option key={b.id} value={b.id}>{b.id} {b.title}</option>)}
          </select>
        </div>
        <div className="no-print mt-2 flex flex-wrap items-center gap-1">
          <span className="cap mr-1">Для всей группы</span>
          {MARKS.map((m) => {
            const on = bugs.every((b) => db.dev.marks[b.id]?.includes(m.id));
            return <button key={m.id} type="button" title={m.label} aria-label={`${m.label} (вся группа)`} aria-pressed={on} className={`btn btn-sm ${on ? "!border-ink" : "opacity-70"}`} onClick={() => act(...bugs.map((b) => ({ type: "mark" as const, bugId: b.id, mark: m.id, on: !on })))}>{m.icon}</button>;
          })}
          {LEVELS.map((l) => <button key={l.v} type="button" title={`Серьёзность всей группы: ${l.label}`} aria-label={`Серьёзность группы: ${l.label}`} className="btn btn-sm opacity-70" onClick={() => act(...bugs.map((b) => ({ type: "severity" as const, bugId: b.id, value: l.v })))}>{l.icon}</button>)}
        </div>
        {open && <div className="mt-4 space-y-4">{bugs.map((b) => <BugCard key={b.id} bug={b} ctx={ctx} />)}</div>}
      </div>
    </article>
  );
}
