"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import { CAT_LABEL, EXISTS_ICON, EXISTS_TEXT, FIX_ICON, FIX_TEXT, LEVELS, MARKS, PROJECT, VERIFY_LABEL, level, markOf } from "@/core/labels";
import { bugIssue, issueTitle, issueVerdict } from "@/core/issue";
import { activeAlerts, closedReason, finalSolution, isRedLine, severityOf, solutionsOf } from "@/core/rules";
import type { MergedBug } from "@/core/types";
import { Reviews } from "./Reviews";
import { Code, Decision, Votes, fullName, type Ctx } from "./shared";

const fileHref = (f: string) => {
  const m = /^([\w./-]+?)(?::(\d+)(?:-(\d+))?)?$/.exec(f);
  return m ? `${PROJECT.url}/blob/${PROJECT.commit}/${m[1]}${m[2] ? `#L${m[2]}${m[3] ? `-L${m[3]}` : ""}` : ""}` : PROJECT.url;
};

export function newIssueUrl(title: string, body: string) {
  const full = `${PROJECT.newIssue}?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}`;
  return full.length < 7000 ? full : `${PROJECT.newIssue}?title=${encodeURIComponent(title)}`;
}

export function BugCard({ bug, ctx }: { bug: MergedBug; ctx: Ctx }) {
  const { db, act, showCode } = ctx;
  const marks = db.dev.marks[bug.id] ?? [];
  const sev = severityOf(db, bug);
  const lv = level(sev.value);
  const closed = closedReason(db, bug);
  const red = isRedLine(db, bug.id);
  const best = finalSolution(db, bug);
  const card = solutionsOf(db, bug)[0];
  const verdict = issueVerdict(db, bug, card);
  const shots = db.shots.filter((s) => s.bugId === bug.id);
  const reviews = db.reviews.filter((r) => r.bugId === bug.id);
  const comments = db.dev.comments.filter((c) => c.bugId === bug.id).length;
  const submitted = db.dev.submitted.includes(bug.id);
  const group = db.dev.groups.find((g) => g.members.includes(bug.id));

  const [collapsed, setCollapsed] = useState(() => !!closed);
  const [open, setOpen] = useState(false);
  const [writing, setWriting] = useState(false);
  const [draft, setDraft] = useState("");

  const send = () => {
    if (!draft.trim()) return;
    act({ type: "comment", bugId: bug.id, text: draft.trim() });
    setDraft("");
    setWriting(false);
    setOpen(true);
  };

  return (
    <article id={`bug-${bug.id}`} className={`bug-card overflow-hidden rounded-2xl border bg-white/80 shadow-[0_10px_28px_-18px_rgba(21,34,56,0.35)] ${red ? "border-2 border-crit shadow-[0_0_0_4px_rgba(179,18,46,0.15)]" : marks.includes("deep") ? "border-blue ring-4 ring-blue/25" : "border-line"}`}>
      <div className="h-1.5" style={{ background: red ? "var(--color-crit)" : closed ? "var(--color-line)" : lv.color }} />
      {red && (
        <div role="alert" className="bg-crit px-4 py-2 text-sm font-extrabold text-white">
          ☎️ RED LINE ALERT: отправленный на GitHub фикс нужно срочно отозвать ({activeAlerts(db, bug.id).map((a) => `№${a.agent}`).join(", ")}). Подробности — в отзывах.
        </div>
      )}
      <div className="p-4 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="num rounded-md bg-ink px-2 py-0.5 text-[13px] text-paper">{bug.id}</span>
          <span className="rounded-full border px-2 py-0.5 text-[13px]" style={{ borderColor: lv.color, color: lv.color }} title={`Авто-оценка по отзывам: ${sev.raw.toFixed(2)}`}>{lv.icon} {lv.label}</span>
          {sev.fixed && <span className="rounded bg-ink px-1.5 py-0.5 text-paper">🔒 зафиксирована разработчиком</span>}
          {sev.reopened && <span className="rounded bg-blue-soft px-1.5 py-0.5 text-blue-deep">0️⃣ → открыт агентом</span>}
          <span className="text-ink-2">{CAT_LABEL[bug.category]}</span>
          <span className="text-ink-3">нашёл {fullName(db, bug.authorIndex)}</span>
          <span className="ml-auto flex gap-1">{bug.verify.map((v) => <span key={v} className="rounded border border-line bg-paper px-1.5 font-normal text-ink-2">{VERIFY_LABEL[v]}</span>)}</span>
        </div>
        {(marks.length > 0 || closed || submitted) && (
          <div className="mt-2.5 flex flex-wrap gap-1.5 text-xs font-bold">
            {marks.map((m) => <span key={m} className={`rounded-lg px-2 py-1 ${m === "done" ? "bg-low/15 text-low" : m === "rejected" ? "bg-crit/15 text-crit" : m === "deep" ? "bg-blue text-white" : "bg-paper-2"}`}>{markOf(m).icon} {markOf(m).short}</span>)}
            {submitted && <span className="rounded-lg bg-blue-soft px-2 py-1 text-blue-deep">отправлено на GitHub</span>}
            {closed && <span className="rounded-lg bg-paper-2 px-2 py-1 text-ink-3">закрыт: {closed}</span>}
          </div>
        )}
        <div className="mt-3 flex items-start gap-3">
          <h3 className="text-xl font-extrabold leading-snug md:text-[22px]">{bug.title}</h3>
          <button type="button" className="btn btn-sm ml-auto shrink-0" aria-expanded={!collapsed} onClick={() => setCollapsed(!collapsed)}>{collapsed ? "Развернуть" : "Свернуть"}</button>
        </div>

        {!collapsed && (
          <>
            <p className="mt-2 text-ink-2">{bug.summary}</p>
            <div className="mt-3 flex flex-wrap gap-1.5">
              {bug.files.map((f) => <a key={f} href={fileHref(f)} target="_blank" rel="noreferrer" className="num rounded bg-paper-2 px-1.5 py-0.5 text-xs text-blue-deep hover:bg-blue-soft">{f} ↗</a>)}
            </div>
            <div className="mt-5 grid gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
              <div className="min-w-0">
                <div className="cap">Как воспроизвести</div>
                <ol className="mt-2 space-y-1.5">
                  {bug.steps.map((s, i) => (
                    <li key={i} className="flex gap-2.5">
                      <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">{i + 1}</span>
                      <span>{s}</span>
                    </li>
                  ))}
                </ol>
                <div className="mt-4 rounded-xl border border-l-4 border-low/30 bg-low/5 p-3"><div className="cap !text-low">Ожидалось</div><p>{bug.expected}</p></div>
                <div className="mt-2.5 rounded-xl border border-l-4 border-crit/30 bg-crit/5 p-3"><div className="cap !text-crit">Фактически</div><p>{bug.actual}</p></div>
                {marks.includes("shots") && <p className="mt-3 text-sm font-bold text-med">📷 Разработчик требует скриншоты — каждый следующий агент прикладывает свой.</p>}
                {shots.length > 0 && (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {shots.map((s) => {
                      const src = s.dataUrl ?? `/screenshots/${s.file}`;
                      return (
                        <a key={s.file} href={src} target="_blank" rel="noreferrer" className="block w-44 rounded-lg border border-line bg-paper p-1 text-xs hover:border-blue">
                          <img src={src} alt={s.label} loading="lazy" className="w-full rounded" />
                          <span className="mt-1 block text-ink-2">📷 {s.label} · №{s.agent}</span>
                        </a>
                      );
                    })}
                  </div>
                )}
              </div>
              <div className="min-w-0">
                <div className="cap">Причина</div>
                <p className="mt-2">{best?.cause ?? bug.cause}</p>
                {showCode && (best?.before ?? bug.before) && <Code label="Сейчас" src={(best?.before ?? bug.before)!} />}
                <div className={`mt-4 space-y-2 rounded-xl border-2 p-3 ${red ? "border-crit bg-crit/5" : "border-low/50 bg-low/5"}`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <div className={`cap ${red ? "!text-crit" : "!text-low"}`}>Исправление · {best ? fullName(db, best.agent) : "нет годного решения"}</div>
                    {best && !best.isCard && <span className="rounded bg-white px-1.5 py-0.5 text-xs font-bold">заменило решение автора по голосам</span>}
                    {best?.decision === "accept" && <span className="rounded bg-low px-1.5 py-0.5 text-xs font-bold text-white">подтверждено разработчиком</span>}
                  </div>
                  {best ? (
                    <>
                      <p>{best.fix}</p>
                      {showCode && best.after && <Code label={red ? "Отправлено на GitHub — требует отзыва" : "После исправления"} src={best.after} red={red} />}
                      <Votes voters={best.voters} db={db} />
                      <Decision bugId={bug.id} agent={best.agent} decision={best.decision} ctx={ctx} />
                    </>
                  ) : <p className="text-crit">Все предложенные решения отклонены — агенты должны предложить новое.</p>}
                  {(!best || !best.isCard) && (
                    <details className="text-sm">
                      <summary className="cursor-pointer font-bold text-ink-2">Исходное решение автора {card.decision === "reject" ? "(отклонено разработчиком)" : ""}</summary>
                      <p className="mt-1">{bug.fix}</p>
                      {showCode && bug.after && <Code label="Исходное исправление" src={bug.after} />}
                      <div className="mt-2 space-y-2"><Votes voters={card.voters} db={db} /><Decision bugId={bug.id} agent={card.agent} decision={card.decision} ctx={ctx} /></div>
                    </details>
                  )}
                </div>
              </div>
            </div>
          </>
        )}

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-line pt-4">
          <button type="button" className="btn btn-primary no-print" onClick={() => ctx.copy(bugIssue(db, bug), `${bug.id}: issue`)}>Скопировать issue</button>
          <a className="btn no-print" target="_blank" rel="noreferrer" href={newIssueUrl(issueTitle(db, bug), bugIssue(db, bug))}>New issue ↗</a>
          <button type="button" className="btn" aria-expanded={open} onClick={() => setOpen(!open)}>
            Отзывы других агентов ({reviews.length}){comments ? ` + разраб. ${comments}` : ""}
          </button>
          <span className="text-xl" title={verdict ? `${EXISTS_TEXT[verdict.exists]}; ${FIX_TEXT[verdict.fix]} (${verdict.count} отз.)` : "Ждёт отзывов"}>
            {verdict ? `${EXISTS_ICON[verdict.exists]}${FIX_ICON[verdict.fix]}` : <span className="text-xs text-ink-3">ждёт отзывов</span>}
          </span>
        </div>

        <div className="no-print mt-3 rounded-xl border border-line bg-paper/60 p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="cap mr-1">Гл. разработчик</span>
            {MARKS.map((m) => {
              const on = marks.includes(m.id);
              return (
                <button key={m.id} type="button" title={m.label} aria-label={m.label} aria-pressed={on} onClick={() => act({ type: "mark", bugId: bug.id, mark: m.id, on: !on })}
                  className={`h-9 rounded-lg border px-2 text-base ${on ? "border-ink bg-white shadow-[inset_0_-3px_0_var(--color-ink)]" : "border-transparent opacity-60 hover:border-line hover:bg-white hover:opacity-100"}`}>{m.icon}</button>
              );
            })}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <span className="cap mr-1">Серьёзность</span>
            <button type="button" className={`btn btn-sm ${db.dev.devSeverity[bug.id] === undefined ? "!border-ink" : ""}`} onClick={() => act({ type: "severity", bugId: bug.id, value: null })}>авто</button>
            {LEVELS.map((l) => (
              <button key={l.v} type="button" title={`Зафиксировать: ${l.label}`} aria-label={`Серьёзность: ${l.label}`} aria-pressed={db.dev.devSeverity[bug.id] === l.v} onClick={() => act({ type: "severity", bugId: bug.id, value: l.v })}
                className={`btn btn-sm ${db.dev.devSeverity[bug.id] === l.v ? "!border-ink !bg-ink" : ""}`}>{l.icon}</button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-sm" onClick={() => setWriting(!writing)}>✍️ Отзыв разработчика</button>
            <label className="flex items-center gap-1.5 text-xs font-bold"><input type="checkbox" checked={submitted} onChange={() => act({ type: "submitted", bugId: bug.id })} /> Отправлено на GitHub</label>
            {!group && (
              <select aria-label="Объединить с другим багом" className="field ml-auto max-w-[260px] !py-1 !text-xs" value="" onChange={(e) => {
                const v = e.target.value;
                if (!v) return;
                const g = db.dev.groups.find((x) => x.id === v);
                if (g) act({ type: "groupAdd", id: g.id, bugId: bug.id });
                else act({ type: "groupCreate", members: [bug.id, v], title: bug.title.split(":")[0] });
              }}>
                <option value="">🔗 Объединить с…</option>
                {db.dev.groups.map((g) => <option key={g.id} value={g.id}>Группа {g.id}: {g.members.join(" + ")}</option>)}
                {db.bugs.filter((b) => b.id !== bug.id && !db.dev.groups.some((g) => g.members.includes(b.id))).map((b) => <option key={b.id} value={b.id}>{b.id} {b.title}</option>)}
              </select>
            )}
            {group && <button type="button" className="btn btn-sm ml-auto" onClick={() => act({ type: "groupRemove", id: group.id, bugId: bug.id })}>Отделить из группы</button>}
          </div>
          {writing && (
            <div className="mt-2 flex flex-col gap-2">
              <textarea autoFocus value={draft} onChange={(e) => setDraft(e.target.value)} rows={3} maxLength={4000} placeholder="Отзыв появится во вкладке отзывов и в экспорте" className="field w-full" />
              <button type="button" className="btn btn-primary self-start" onClick={send}>Отправить отзыв</button>
            </div>
          )}
        </div>
        {open && <Reviews bug={bug} ctx={ctx} />}
      </div>
    </article>
  );
}
