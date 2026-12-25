import type { Category, Exists, FixVerdict, Mark, Severity, Verify } from "./types";

export const SEVERITIES: Severity[] = ["crit", "high", "med", "low"];
export const CATEGORIES: Category[] = ["save", "stability", "ui", "gameplay", "audio", "perf", "code"];
export const SEV_LABEL: Record<Severity, string> = { crit: "Критический", high: "Высокий", med: "Средний", low: "Низкий" };
/** Авторская шкала карточки → уровень критичности 0–4 */
export const SEV_TO_LEVEL: Record<Severity, number> = { crit: 4, high: 3, med: 2, low: 1 };
export const CAT_LABEL: Record<Category, string> = {
  save: "Сейв и данные",
  stability: "Стабильность",
  ui: "Интерфейс и управление",
  gameplay: "Геймплей и контент",
  audio: "Звук",
  perf: "Производительность",
  code: "Код",
};
export const VERIFY_LABEL: Record<Verify, string> = { runtime: "браузер", test: "тест", code: "код", manual: "проверить" };

export const LEVELS: { v: number; icon: string; label: string }[] = [
  { v: 0, icon: "0️⃣", label: "проблемы нет / отложено" },
  { v: 1, icon: "1️⃣", label: "низкий" },
  { v: 2, icon: "2️⃣", label: "средний" },
  { v: 3, icon: "3️⃣", label: "высокий" },
  { v: 4, icon: "4️⃣", label: "критичный" },
];
export const levelLabel = (v: number) => LEVELS[Math.max(0, Math.min(4, Math.round(v)))];

export const EXISTS_ICON: Record<Exists, string> = { yes: "✅", doubt: "⚠️", no: "⛔" };
export const FIX_ICON: Record<FixVerdict, string> = { ok: "✅", alt: "⚠️", harm: "⛔" };
export const EXISTS_TEXT: Record<Exists, string> = { yes: "Баг существует", doubt: "Баг под вопросом", no: "Бага нет" };
export const FIX_TEXT: Record<FixVerdict, string> = { ok: "решение верное", alt: "решение спорное, есть лучше", harm: "решение навредит" };
/** Фраза для GitHub: «Баг существует, решение верное.» */
export const verdictPhrase = (e: Exists, f: FixVerdict) => `${EXISTS_TEXT[e]}, ${FIX_TEXT[f]}.`;
export const verdictIcons = (e: Exists, f: FixVerdict) => `${EXISTS_ICON[e]}${FIX_ICON[f]}`;

export const MARKS: { id: Mark; icon: string; label: string; short: string; group: "state" | "focus" | "flag" }[] = [
  { id: "done", icon: "✔️", label: "Фикс принят и отправлен на GitHub (закрыто)", short: "принят", group: "state" },
  { id: "rejected", icon: "❌", label: "Фикс отклонён в текущем варианте (закрыто)", short: "отклонён", group: "state" },
  { id: "paused", icon: "⏸️", label: "Пауза: новая информация и отзывы не требуются", short: "пауза", group: "state" },
  { id: "deep", icon: "🔬", label: "Максимально комплексное исследование: агенты работают только над этим багом", short: "🔬 только этот баг", group: "focus" },
  { id: "details", icon: "👁️‍🗨️", label: "Нужно более тщательное исследование", short: "глубже исследовать", group: "focus" },
  { id: "seen", icon: "👓", label: "Баг замечен главным разработчиком (существование подтверждено)", short: "замечен", group: "flag" },
  { id: "unseen", icon: "🕶️", label: "Баг не обнаружен главным разработчиком (существование под вопросом или плохое объяснение)", short: "не обнаружен", group: "flag" },
  { id: "shots", icon: "📷", label: "Нужны скриншоты: все агенты прикладывают их, пока отметка не снята", short: "нужны скриншоты", group: "flag" },
  { id: "more", icon: "💬", label: "Разработчик ждёт больше отзывов для окончательного решения", short: "ждём отзывов", group: "flag" },
];

export const markOf = (m?: Mark) => MARKS.find((x) => x.id === m);

export interface Seal {
  closed: boolean;
  reason?: string;
}
/** Закрыт: ✔️, ❌, ⏸️ или серьёзность 0 (от разработчика или общая). */
export function sealOf(marks: Mark[] | undefined, effectiveSev: number): Seal {
  if (marks?.includes("done")) return { closed: true, reason: "фикс принят" };
  if (marks?.includes("rejected")) return { closed: true, reason: "фикс отклонён" };
  if (marks?.includes("paused")) return { closed: true, reason: "пауза" };
  if (effectiveSev === 0) return { closed: true, reason: "серьёзность 0" };
  return { closed: false };
}

export const PROJECT = {
  repo: "porter-prog/Sonic-game",
  commit: "4272773",
  url: "https://github.com/porter-prog/Sonic-game",
  newIssue: "https://github.com/porter-prog/Sonic-game/issues/new",
};

export const agentTitle = (a: { index: number; name: string | null }) => (a.name ? `№${a.index} ${a.name}` : `№${a.index} (имя будет добавлено)`);
export const agentShort = (a: { name: string | null; score: number | null } | undefined) => (a ? `${a.name ?? "без имени"} ${a.score ?? "—"}/10` : "неизвестная модель");
