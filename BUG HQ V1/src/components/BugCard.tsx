import { useEffect, useRef, useState } from "react";
import type { Bug, Severity, Verify } from "../report/types";
import { CAT_LABEL, REPO, SEV_LABEL } from "../report/types";
import { bugToMarkdown, copyText, issueTitle } from "../report/issue";

const SEV_CLASS: Record<Severity, string> = {
  crit: "border-crit/40 bg-crit/10 text-crit",
  high: "border-high/40 bg-high/10 text-high",
  med: "border-med/40 bg-med/10 text-med",
  low: "border-low/40 bg-low/10 text-low",
};

const VERIFY_SHORT: Record<Verify, string> = { test: "тест", code: "код", manual: "проверить" };

function fileRef(f: string): { label: string; href?: string } {
  const m = /^([\w./-]+?)(?::(\d+)(?:-(\d+))?)?$/.exec(f);
  if (!m) return { label: f };
  const [, path, a, b] = m;
  const anchor = a ? (b ? `#L${a}-L${b}` : `#L${a}`) : "";
  return { label: f, href: `https://github.com/${REPO.name}/blob/main/${path}${anchor}` };
}

function Code({ label, src }: { label: string; src: string }) {
  return (
    <div className="mt-2 overflow-hidden rounded-[10px] border border-ink/15">
      <div className="flex items-center justify-between bg-[#141b2a] px-3 py-1 text-xs font-bold text-[#9fb0cc]">
        <span>{label}</span>
        <span className="font-mono font-normal">ts</span>
      </div>
      <pre className="codeblock rounded-none">{src}</pre>
    </div>
  );
}

interface Props {
  bug: Bug;
  index: number;
  showCode: boolean;
  submitted: boolean;
  onToggleSubmitted: (id: string) => void;
  onCopied: (id: string) => void;
}

export function BugCard({ bug, index, showCode, submitted, onToggleSubmitted, onCopied }: Props) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  const copy = async () => {
    const ok = await copyText(`${issueTitle(bug)}\n\n${bugToMarkdown(bug)}`);
    if (!ok) return;
    setCopied(true);
    onCopied(bug.id);
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setCopied(false), 2200);
  };

  return (
    <article
      id={`bug-${bug.id}`}
      className={`bug-card scroll-mt-4 overflow-hidden rounded-2xl border bg-white/75 shadow-[0_1px_0_rgba(21,34,56,0.05),0_10px_28px_-18px_rgba(21,34,56,0.35)] transition-colors ${submitted ? "border-low/40" : "border-line"}`}
    >
      <div className="h-1.5" style={{ background: `var(--color-${bug.severity})` }} />
      <div className="p-5 md:p-6">
        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <span className="num rounded-md bg-ink px-2 py-0.5 text-[13px] text-paper">{bug.id}</span>
          <span className={`rounded-full border px-2 py-0.5 uppercase tracking-wide ${SEV_CLASS[bug.severity]}`}>{SEV_LABEL[bug.severity]}</span>
          <span className="text-ink-2">{CAT_LABEL[bug.category]}</span>
          <span className="num text-ink-3">#{String(index + 1).padStart(2, "0")}</span>
          <span className="ml-auto flex gap-1.5">
            {bug.verify.map((v) => (
              <span key={v} className="rounded border border-line bg-paper px-1.5 py-0.5 font-normal text-ink-2" title={v === "test" ? "Воспроизведено автоматическим тестом" : v === "code" ? "Подтверждено чтением кода" : "Нужна проверка в браузере"}>
                {VERIFY_SHORT[v]}
              </span>
            ))}
          </span>
        </div>

        <h3 className="mt-3 text-xl font-extrabold leading-snug text-ink md:text-[22px]">{bug.title}</h3>
        <p className="mt-2 leading-relaxed text-ink-2">{bug.summary}</p>

        <div className="mt-3 flex flex-wrap gap-1.5">
          {bug.files.map((f) => {
            const r = fileRef(f);
            return (
              <a
                key={f}
                href={r.href}
                target="_blank"
                rel="noreferrer"
                className="num rounded bg-paper-2 px-1.5 py-0.5 text-xs text-blue-deep transition-colors hover:bg-blue-soft"
              >
                {r.label} ↗
              </a>
            );
          })}
        </div>

        <div className="mt-5 grid gap-x-8 gap-y-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]">
          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Как воспроизвести</h4>
            <ol className="mt-2 space-y-1.5">
              {bug.steps.map((s, i) => (
                <li key={i} className="flex gap-2.5">
                  <span className="num mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-ink text-xs font-bold text-paper">{i + 1}</span>
                  <span>{s}</span>
                </li>
              ))}
            </ol>
            <div className="mt-4 grid gap-2.5">
              <div className="rounded-xl border border-l-4 border-low/25 bg-low/5 p-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-low">Ожидалось</div>
                <p className="mt-0.5 text-[15px]">{bug.expected}</p>
              </div>
              <div className="rounded-xl border border-l-4 border-crit/30 bg-crit/5 p-3">
                <div className="text-xs font-extrabold uppercase tracking-wider text-crit">Фактически</div>
                <p className="mt-0.5 text-[15px]">{bug.actual}</p>
              </div>
            </div>
          </div>

          <div>
            <h4 className="text-xs font-extrabold uppercase tracking-wider text-ink-3">Причина</h4>
            <p className="mt-2">{bug.cause}</p>
            {showCode && bug.before && <Code label="Сейчас" src={bug.before} />}
            <h4 className="mt-4 text-xs font-extrabold uppercase tracking-wider text-ink-3">Как исправить</h4>
            <p className="mt-2">{bug.fix}</p>
            {showCode && bug.after && <Code label="Предлагаемое исправление" src={bug.after} />}
            {!showCode && (bug.before || bug.after) && (
              <div className="mt-2 text-xs text-ink-3">Код скрыт — включите «Показывать код» в фильтрах.</div>
            )}
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <button
            type="button"
            onClick={copy}
            aria-label={`Скопировать issue для ${bug.id}`}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all active:scale-[0.98] ${copied ? "bg-low text-white" : "bg-blue text-white hover:bg-blue-deep"}`}
          >
            <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              {copied ? <path d="M3 8.5l3.2 3.2L13 4.8" /> : <><rect x="5" y="5" width="8" height="8" rx="1.5" /><path d="M3 10.5V3.8A.8.8 0 0 1 3.8 3h6.7" /></>}
            </svg>
            {copied ? "Скопировано" : "Скопировать issue"}
          </button>
          <a
            href="https://github.com/porter-prog/Sonic-game/issues/new"
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 rounded-xl border border-line bg-white px-4 py-2 text-sm font-bold text-ink hover:border-ink-3 hover:bg-paper-2"
          >
            New issue
            <svg width="12" height="12" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 2h6v6M10 2L2.5 9.5" />
            </svg>
          </a>
          <label className="ml-auto flex cursor-pointer select-none items-center gap-2 rounded-lg px-2 py-1 text-sm font-bold text-ink-2 hover:bg-paper-2">
            <input
              type="checkbox"
              checked={submitted}
              onChange={() => onToggleSubmitted(bug.id)}
              className="h-4 w-4 cursor-pointer accent-[#2a7052]"
            />
            Уже на GitHub
          </label>
        </div>
      </div>
    </article>
  );
}
