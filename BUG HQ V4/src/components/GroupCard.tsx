// Объединённая карточка: одна общая проблема по нескольким багам.
import { memo, useState } from "react";
import { LEVELS, MARKS, PROJECT, levelLabel } from "../core/labels";
import { groupToMarkdown, copyText } from "../core/io";
import { alertKey, pickSolution, type SevResult } from "../core/merge";
import type { DevComment, Mark, MergedBug, MergedGroup } from "../core/types";
import { BugCard, type BugCardProps } from "./BugCard";
import { AlertBox } from "./ReviewsPanel";

export interface GroupItem {
  kind: "group";
  group: MergedGroup;
  members: MergedBug[];
}
export interface SingleItem {
  kind: "bug";
  bug: MergedBug;
}
export type ListItem = GroupItem | SingleItem;

type Props = Omit<BugCardProps, "bug" | "mergeOptions"> & {
  group: MergedGroup;
  members: MergedBug[];
  sevOf: (id: string) => SevResult;
  /** Все баги без объединения — из них выбираются партнёры */
  mergeOptionsFor: (id: string) => { id: string; title: string }[];
  onUngroup: (id: string) => void;
  onRename: (id: string, title: string) => void;
  /** Объединить ещё один баг с этой группой */
  onMergeInto: (groupId: string, bugId: string) => void;
  onOpenBug: (id: string) => void;
};

export const GroupCard = memo(function GroupCard(p: Props) {
  const { group, members, db, sevOf, showCode } = p;
  const [open, setOpen] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [draft, setDraft] = useState(group.title);
  const [adding, setAdding] = useState("");
  const dev = db.developer;
  const memberSev = members.map((b) => sevOf(b.id));
  const top = memberSev.reduce((a, s) => (s.value > a.value ? s : a), memberSev[0]);
  const lv = levelLabel(top.value);
  const marks = [...new Set(members.flatMap((b) => dev.marks[b.id] ?? []))];
  const done = members.every((b) => (dev.marks[b.id] ?? []).includes("done"));
  const closed = done || members.every((b) => sevOf(b.id).value === 0);
  const alerts = db.alerts.filter((a) => members.some((b) => b.id === a.bugId) && !dev.ignoredAlerts.includes(alertKey(a.bugId, a.agent)));
  const live = !closed;
  const code = (s?: string) => (s ? <pre className="codeblock mt-2">{s}</pre> : null);

  const copy = async () => {
    const ok = await copyText(groupToMarkdown(group, db));
    p.onToast(ok ? "Общий issue скопирован" : "Буфер обмена недоступен");
  };
  const toggleMark = (m: Mark) => members.forEach((b) => { if (!(dev.marks[b.id] ?? []).includes(m)) p.onMark(b.id, m); });
  const addOptions = p.mergeOptionsFor("").filter((o) => !group.members.includes(o.id));

  return (
    <article id={`group-${group.id}`} className={`bug-card overflow-hidden rounded-2xl border-2 bg-white/80 shadow-[0_10px_28px_-18px_rgba(21,34,56,0.35)] ${marks.includes("done") && alerts.length ? "border-crit" : marks.includes("deep") ? "border-blue" : "border-blue/50"}`}>
      <div className="h-1.5 bg-blue" />
      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="rounded-md bg-blue px-2 py-0.5 text-[13px] text-paper">🔗 {group.members.join(" + ")}</span>
          <span className="rounded-full border border-blue/40 bg-blue-soft px-2 py-0.5 text-blue-deep">общая карточка</span>
          <span className="rounded-full border px-2 py-0.5 text-sm leading-none" title="Наибольшая серьёзность среди объединённых багов">{lv.icon} {lv.label}</span>
          <span className="text-ink-3">наибольшая из: {members.map((b, i) => `${b.id} ${memberSev[i].value}`).join(" · ")}</span>
        </div>
        <div className="mt-3 flex items-start gap-3">
          {renaming ? (
            <div className="flex flex-1 flex-wrap items-center gap-2">
              <input aria-label="Название общей карточки" value={draft} onChange={(e) => setDraft(e.target.value)} className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-1.5 text-lg font-bold" />
              <button type="button" onClick={() => { if (draft.trim()) p.onRename(group.id, draft.trim()); setRenaming(false); }} className="rounded-lg bg-ink px-3 py-1.5 text-sm font-bold text-paper">Сохранить</button>
            </div>
          ) : (
            <h3 className="text-xl font-extrabold leading-snug md:text-[22px]">{group.title}</h3>
          )}
          <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="ml-auto shrink-0 rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-paper-2">
            {open ? "Скрыть карточки багов" : `Показать карточки багов (${members.length})`}
          </button>
        </div>
        <p className="mt-2 text-ink-2">Агенты решают проблему целиком и дают одно полное решение. В текст issue попадает оно.</p>
        {alerts.map((a) => <div key={`${a.bugId}|${a.agent}`} className="mt-2"><AlertBox alert={a} agents={db.agents} /></div>)}
        <div className="mt-3 space-y-3">
          {members.map((b) => {
            const sol = pickSolution(b, db);
            return (
              <div key={b.id} className="rounded-xl border border-line bg-paper/50 p-3">
                <button type="button" onClick={() => p.onOpenBug(b.id)} className="num rounded bg-ink px-1.5 py-0.5 text-xs font-bold text-paper hover:bg-ink-2">{b.id}</button>{" "}
                <b>{b.title}</b>
                <div className="mt-1 text-sm text-ink-2">{b.summary}</div>
                <div className="mt-2 text-sm">
                  <b className="text-low">✅ Решение:</b> {sol.best ? <>{sol.best.fix} <span className="text-ink-3">(агент {sol.best.name ?? `№${sol.best.agent}`})</span></> : <span className="text-crit">новое решение требуется</span>}
                </div>
                {showCode && code(sol.best?.after)}
              </div>
            );
          })}
        </div>
        <div className="no-print mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-3">
          <button type="button" onClick={copy} className="rounded-xl bg-blue px-4 py-2 text-sm font-bold text-white hover:bg-blue-deep">Скопировать общий issue</button>
          <a href={PROJECT.newIssue} target="_blank" rel="noreferrer" className="rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold hover:bg-paper-2">New issue ↗</a>
          <span className="px-1 text-xs font-extrabold uppercase tracking-wider text-ink-3">Гл. разработчик, для всех багов группы:</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Отметки для всех багов группы">
            {MARKS.filter((m) => m.id === "done" || m.id === "rejected" || m.id === "paused" || m.id === "deep" || m.id === "recheck").map((m) => (
              <button key={m.id} type="button" title={`${m.label} — применится ко всем багам группы`} aria-label={`${m.label} (для всей группы)`} onClick={() => toggleMark(m.id)}
                className={`h-9 rounded-lg border px-2 text-base ${members.every((b) => (dev.marks[b.id] ?? []).includes(m.id)) ? "border-ink bg-white shadow-[inset_0_-3px_0_var(--color-ink)]" : "border-transparent opacity-60 grayscale hover:border-line hover:bg-white hover:opacity-100 hover:grayscale-0"}`}>
                {m.icon}<span className="sr-only">{m.short}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Серьёзность для всех багов группы">
            {LEVELS.map((l) => (
              <button key={l.v} type="button" title={`${l.icon} ${l.label} — зафиксировать для всех багов группы`} aria-label={`${l.icon} ${l.label} для всей группы`} onClick={() => members.forEach((b) => p.onSeverity(b.id, l.v))}
                className="rounded-lg border border-transparent px-2 py-1 text-sm opacity-70 hover:border-line hover:bg-white hover:opacity-100">{l.icon}</button>
            ))}
          </div>
        </div>
        <div className="no-print mt-2 flex flex-wrap items-center gap-2 text-sm">
          {live && addOptions.length > 0 && (
            <>
              <select aria-label={`Добавить баг в группу ${group.id}`} value={adding} onChange={(e) => setAdding(e.target.value)} className="min-w-0 max-w-full rounded-lg border border-line bg-white px-2 py-1 text-sm">
                <option value="">Добавить баг в группу…</option>
                {addOptions.map((o) => <option key={o.id} value={o.id}>{o.id} — {o.title}</option>)}
              </select>
              <button type="button" disabled={!adding} onClick={() => { p.onMergeInto(group.id, adding); setAdding(""); }} className="rounded-lg bg-ink px-3 py-1 text-xs font-bold text-paper disabled:opacity-40">Добавить</button>
            </>
          )}
          {!renaming && <button type="button" onClick={() => { setDraft(group.title); setRenaming(true); }} className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-ink-2 hover:bg-paper">Переименовать</button>}
          <button type="button" onClick={() => p.onUngroup(group.id)} title="Карточки багов снова станут отдельными. Отзывы и отметки сохранятся." className="rounded-lg border border-line bg-white px-2.5 py-1 text-xs font-bold text-crit hover:bg-crit/10">✂ Разделить карточки</button>
          {!group.baked && <span className="text-xs text-ink-3">группа создана в этом браузере — закрепится после экспорта</span>}
        </div>
      </div>
      {open && (
        <div className="space-y-3 border-t border-line bg-paper-2/50 p-3 md:p-4">
          {members.map((b) => (
            <BugCard key={b.id} {...p} bug={b} reviews={db.reviews.filter((r) => r.bugId === b.id)} comments={dev.comments.filter((c: DevComment) => c.bugId === b.id)} marks={dev.marks[b.id] ?? []} sev={sevOf(b.id)}
              alerts={p.alerts.filter((a) => a.bugId === b.id)} submitted={dev.submitted.includes(b.id)} mergeOptions={p.mergeOptionsFor(b.id)} />
          ))}
        </div>
      )}
    </article>
  );
});
