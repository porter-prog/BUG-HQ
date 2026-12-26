import type { AgentInfo, Category, Exists, FixVerdict, Mark, Severity, Verify } from "./types.ts";

export const SEVERITIES: Severity[] = ["crit", "high", "med", "low"];
export const CATEGORIES: Category[] = ["save", "stability", "ui", "gameplay", "audio", "perf", "code"];
export const SEV_TO_LEVEL: Record<Severity, number> = { crit: 4, high: 3, med: 2, low: 1 };
export const CAT_LABEL: Record<Category, string> = {
  save: "Сейв и данные", stability: "Стабильность", ui: "Интерфейс и управление", gameplay: "Геймплей и контент",
  audio: "Звук", perf: "Производительность", code: "Код",
};
export const VERIFY_LABEL: Record<Verify, string> = { runtime: "браузер", test: "тест", code: "код", manual: "проверить" };

export const LEVELS = [
  { v: 0, icon: "0️⃣", label: "проблемы нет / отложено", title: "Нет проблемы", color: "var(--color-ink-3)" },
  { v: 1, icon: "1️⃣", label: "низкий", title: "Низкий", color: "var(--color-low)" },
  { v: 2, icon: "2️⃣", label: "средний", title: "Средний", color: "var(--color-med)" },
  { v: 3, icon: "3️⃣", label: "высокий", title: "Высокий", color: "var(--color-high)" },
  { v: 4, icon: "4️⃣", label: "критичный", title: "Критичный", color: "var(--color-crit)" },
];
export const level = (v: number) => LEVELS[Math.max(0, Math.min(4, Math.round(v)))];

export const EXISTS_ICON: Record<Exists, string> = { yes: "✅", doubt: "⚠️", no: "⛔" };
export const FIX_ICON: Record<FixVerdict, string> = { ok: "✅", alt: "⚠️", harm: "⛔" };
export const EXISTS_TEXT: Record<Exists, string> = { yes: "Баг существует", doubt: "Баг под вопросом", no: "Бага нет" };
export const FIX_TEXT: Record<FixVerdict, string> = { ok: "решение верное", alt: "решение спорное, есть лучше", harm: "решение навредит" };

export const MARKS: { id: Mark; icon: string; label: string; short: string }[] = [
  { id: "done", icon: "✔️", label: "Фикс принят и отправлен на GitHub (закрыто)", short: "принят" },
  { id: "rejected", icon: "❌", label: "Фикс отклонён в текущем варианте (закрыто)", short: "отклонён" },
  { id: "details", icon: "👁️‍🗨️", label: "Нужно более детальное и тщательное исследование", short: "глубже исследовать" },
  { id: "paused", icon: "⏸️", label: "Пауза: новая информация и отзывы не требуются", short: "пауза" },
  { id: "deep", icon: "🔬", label: "Максимально комплексное исследование: агенты работают только над этим багом", short: "только этот баг" },
  { id: "seen", icon: "👓", label: "Баг замечен главным разработчиком (существование подтверждено)", short: "замечен" },
  { id: "unseen", icon: "🕶️", label: "Не обнаружен главным разработчиком (существование под вопросом или плохое объяснение)", short: "не обнаружен" },
  { id: "shots", icon: "📷", label: "Нужны скриншоты: все агенты прикладывают их, пока отметка не снята", short: "нужны скриншоты" },
  { id: "more", icon: "💬", label: "Разработчик ждёт больше отзывов для окончательного решения", short: "ждём отзывов" },
  { id: "recheck", icon: "📝", label: "Повторная проверка: готово ли решение к отправке", short: "проверить готовность" },
];
export const ALL_MARKS: Mark[] = MARKS.map((m) => m.id);
export const markOf = (m: Mark) => MARKS.find((x) => x.id === m)!;

export const PROJECT = {
  repo: "porter-prog/Sonic-game",
  commit: "4272773",
  url: "https://github.com/porter-prog/Sonic-game",
  newIssue: "https://github.com/porter-prog/Sonic-game/issues/new",
};

export const agentOf = (agents: AgentInfo[], index: number): AgentInfo =>
  agents.find((a) => a.index === index) ?? { index, name: null, score: null };
export const agentName = (a: AgentInfo) => a.name ?? "без имени";
export const agentTitle = (a: AgentInfo) => `№${a.index} ${agentName(a)}`;
export const agentScore = (a: AgentInfo) => `${a.score ?? "—"}/10`;
