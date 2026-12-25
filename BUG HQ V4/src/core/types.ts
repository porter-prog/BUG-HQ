export type Severity = "crit" | "high" | "med" | "low";
export type SevLevel = 0 | 1 | 2 | 3 | 4;
export type Category = "save" | "stability" | "ui" | "gameplay" | "audio" | "perf" | "code";
export type Verify = "test" | "code" | "manual" | "runtime";

/** Согласие с наличием бага: ✅ / ⚠️ / ⛔ */
export type Exists = "yes" | "doubt" | "no";
/** Оценка предложенного решения: ✅ / ⚠️ (есть лучше) / ⛔ (навредит) */
export type FixVerdict = "ok" | "alt" | "harm";

/**
 * Отметки главного разработчика. У бага их может быть несколько.
 * Решения: done, rejected, paused. Фокус: deep, details, recheck (📝 готово ли решение к отправке).
 * Флаги: seen (👓 замечен), unseen (🕶️ не обнаружен), shots (📷 нужны скриншоты), more (💬 ждёт отзывов).
 */
export type Mark = "done" | "rejected" | "details" | "paused" | "deep" | "recheck" | "seen" | "unseen" | "shots" | "more";

export const ALL_MARKS: Mark[] = ["done", "rejected", "paused", "deep", "details", "recheck", "seen", "unseen", "shots", "more"];

export interface AgentInfo {
  index: number;
  name: string | null;
  /** Индекс интеллекта/эффективности 1–10, выставляет главный разработчик */
  score: number | null;
}

export interface Bug {
  id: string;
  severity: Severity;
  category: Category;
  verify: Verify[];
  title: string;
  summary: string;
  files: string[];
  steps: string[];
  expected: string;
  actual: string;
  cause: string;
  before?: string;
  fix: string;
  after?: string;
  tests?: string[];
}

/** Собственное решение рецензента («Подробнее»). У решения есть фикс; без detail в отзыве нет своего решения. */
export interface Detail {
  steps?: string[];
  cause?: string;
  fix: string;
  before?: string;
  after?: string;
}

export interface Review {
  bugId: string;
  exists: Exists;
  fix: FixVerdict;
  /** Критичность по шкале 0–4: 0 — проблемы нет, 4 — критично */
  sev: SevLevel;
  text: string;
  evidence?: string;
  detail?: Detail;
}

/** Голос за решение: ofAgent = чьё решение (номер автора карточки или рецензента со своим решением) */
export interface SolutionVote {
  bugId: string;
  ofAgent: number;
  byAgent: number;
  value: 1 | -1;
}

/** ☎️ RED LINE ALERT: принятый фикс нужно срочно отозвать */
export interface Alert {
  bugId: string;
  agent: number;
  text: string;
}

export interface Shot {
  bugId: string;
  agent: number;
  label: string;
  file: string;
}

export interface TestResult {
  id: string;
  name: string;
  status: "PASS" | "FAIL" | "INFO";
  detail: string;
  bug?: string;
}

export interface DevComment {
  id: string;
  bugId: string;
  text: string;
  date: string;
}

/** Что и когда зафиксировано в src/data/packs/developer.json. Нужно для «экспорта только изменённого». */
export interface DevStamp {
  marks: Record<string, Mark[]>;
  devSeverity: Record<string, number>;
  comments: string[];
  submitted: string[];
  solutions: Record<string, "accept" | "reject">;
  ignoredAlerts: string[];
  agents: Record<string, { name?: string; score?: number }>;
  groups: string[];
}

export interface DevState {
  /** У бага может быть несколько отметок */
  marks: Record<string, Mark[]>;
  /** Зафиксированная разработчиком серьёзность 0–4 */
  devSeverity: Record<string, number>;
  comments: DevComment[];
  /** Отмеченные «уже на GitHub» */
  submitted: string[];
  /** Имя/оценка моделей; может быть заранее для будущих агентов */
  agents: Record<string, { name?: string; score?: number }>;
  /** Решение разработчика по предложению: accept | reject. Ключ — bugId|номер агента */
  solutions: Record<string, "accept" | "reject">;
  /** Снятые разработчиком RED LINE ALERT. Ключ — bugId|номер агента */
  ignoredAlerts: string[];
  /** Снятые локально значения из зафиксированных в проекте: "mark:B-01", "sev:B-01", "sol:...", "ign:..." */
  unset: string[];
  /** Объединённые карточки: одна общая карточка по нескольким багам. Агенты решают проблему целиком. */
  groups: { id: string; title: string; members: string[] }[];
  /** Отзыв агента (номер), который разработчик решил включить в текст issue. Ключ — bugId */
  issueReview: Record<string, number>;
  /** Не отправлять отзыв этого агента в issue. Ключ — bugId|номер агента */
  issueSkip: string[];
  /** Момент последнего экспорта; для «только изменённого» */
  exportedAt: number;
  /** Снимок данных проекта, с которым сравнивается «только изменённое» */
  base?: DevStamp;
}

export interface Pack {
  format: "sonic-qa-pack/1";
  agent?: AgentInfo;
  commit?: string;
  bugs?: Bug[];
  reviews?: Review[];
  tests?: TestResult[];
  solutionVotes?: SolutionVote[];
  alerts?: Alert[];
  shots?: Shot[];
  developer?: Partial<DevState>;
}

export interface MergedBug extends Bug {
  authorIndex: number;
}
export interface MergedReview extends Review {
  agentIndex: number;
}
export interface MergedTest extends TestResult {
  agentIndex: number;
}
export interface MergedGroup {
  id: string;
  title: string;
  members: string[];
  /** Из зафиксированного в проекте (его нельзя удалить, только разделить) */
  baked: boolean;
}
export interface Db {
  agents: AgentInfo[];
  bugs: MergedBug[];
  reviews: MergedReview[];
  tests: MergedTest[];
  solutionVotes: SolutionVote[];
  alerts: Alert[];
  shots: Shot[];
  groups: MergedGroup[];
  developer: DevState;
  warnings: string[];
}
