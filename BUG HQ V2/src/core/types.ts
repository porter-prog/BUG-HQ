export type Severity = "crit" | "high" | "med" | "low";
export type Category = "save" | "stability" | "ui" | "gameplay" | "audio" | "perf" | "code";
export type Verify = "test" | "code" | "manual" | "runtime";

/** Согласие с наличием бага: ✅ / ⚠️ / ⛔ */
export type Exists = "yes" | "doubt" | "no";
/** Оценка предложенного решения: ✅ / ⚠️ (есть лучше) / ⛔ (навредит) */
export type FixVerdict = "ok" | "alt" | "harm";
/** Отметка главного разработчика */
export type Mark = "done" | "rejected" | "details" | "paused" | "deep";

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

/** Собственное решение рецензента («Подробнее») */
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
  text: string;
  /** Что именно проверено: замер, лог, строка кода */
  evidence?: string;
  /** Предлагаемая рецензентом серьёзность, если отличается */
  severity?: Severity;
  detail?: Detail;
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

export interface DevState {
  marks: Record<string, Mark>;
  comments: DevComment[];
  /** Отмеченные «уже на GitHub» */
  submitted: string[];
  /** Имя/оценка моделей, заданные разработчиком */
  agents: Record<string, { name?: string; score?: number }>;
  /** Снятое разработчиком из зафиксированного в проекте: "mark:B-01", "sub:B-01", "com:<id>" */
  unset?: string[];
}

export interface Pack {
  format: "sonic-qa-pack/1";
  agent?: AgentInfo;
  commit?: string;
  bugs?: Bug[];
  reviews?: Review[];
  tests?: TestResult[];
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
export interface Db {
  agents: AgentInfo[];
  bugs: MergedBug[];
  reviews: MergedReview[];
  tests: MergedTest[];
  developer: DevState;
  warnings: string[];
}
