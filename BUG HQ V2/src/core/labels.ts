import type { Category, Exists, FixVerdict, Mark, Severity, Verify } from "./types";

export const SEVERITIES: Severity[] = ["crit", "high", "med", "low"];
export const CATEGORIES: Category[] = ["save", "stability", "ui", "gameplay", "audio", "perf", "code"];
export const SEV_LABEL: Record<Severity, string> = { crit: "Критический", high: "Высокий", med: "Средний", low: "Низкий" };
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

export const EXISTS_ICON: Record<Exists, string> = { yes: "✅", doubt: "⚠️", no: "⛔" };
export const FIX_ICON: Record<FixVerdict, string> = { ok: "✅", alt: "⚠️", harm: "⛔" };
export const EXISTS_TEXT: Record<Exists, string> = { yes: "баг есть", doubt: "баг под вопросом", no: "бага нет" };
export const FIX_TEXT: Record<FixVerdict, string> = { ok: "решение верное", alt: "решение спорное / есть лучше", harm: "решение навредит" };

export const MARKS: { id: Mark; icon: string; label: string }[] = [
  { id: "done", icon: "✔️", label: "Фикс принят и отправлен на GitHub (закрыто)" },
  { id: "rejected", icon: "❌", label: "Фикс отклонён в текущем варианте (закрыто)" },
  { id: "details", icon: "👁️‍🗨️", label: "Нужно более тщательное исследование" },
  { id: "paused", icon: "⏸️", label: "Пауза: новая информация и отзывы не требуются" },
  { id: "deep", icon: "🔬", label: "Максимально комплексное исследование: агенты работают только над этим багом" },
];
export const markOf = (m?: Mark) => MARKS.find((x) => x.id === m);
/** Закрытые и поставленные на паузу не требуют отзывов */
export const needsReview = (m?: Mark) => m !== "done" && m !== "rejected" && m !== "paused";

export const PROJECT = {
  repo: "porter-prog/Sonic-game",
  commit: "4272773",
  url: "https://github.com/porter-prog/Sonic-game",
  newIssue: "https://github.com/porter-prog/Sonic-game/issues/new",
};

export const agentTitle = (a: { index: number; name: string | null }) => (a.name ? `№${a.index} ${a.name}` : `№${a.index} (имя будет добавлено)`);
