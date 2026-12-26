// Типы штаба. Этот файл (и весь src/core) используется и сайтом, и scripts/check-data.ts.
export type Severity = "crit" | "high" | "med" | "low";
export type Category = "save" | "stability" | "ui" | "gameplay" | "audio" | "perf" | "code";
export type Verify = "test" | "code" | "manual" | "runtime";
export type Exists = "yes" | "doubt" | "no";
export type FixVerdict = "ok" | "alt" | "harm";
export type Mark = "done" | "rejected" | "details" | "paused" | "deep" | "recheck" | "seen" | "unseen" | "shots" | "more";

export interface AgentInfo { index: number; name: string | null; score: number | null }

export interface Bug {
  id: string; severity: Severity; category: Category; verify: Verify[];
  title: string; summary: string; files: string[]; steps: string[];
  expected: string; actual: string; cause: string; before?: string; fix: string; after?: string; tests?: string[];
}
export interface Detail { steps?: string[]; cause?: string; fix: string; before?: string; after?: string }
export interface Review {
  bugId: string; exists: Exists; fix: FixVerdict; sev?: number; text: string; evidence?: string; detail?: Detail;
}
/** Решение без отзыва (выборочный экспорт «только решение») */
export interface SoloSolution extends Detail { bugId: string }
export interface MergedSolo extends SoloSolution { agentIndex: number }
export interface SolutionVote { bugId: string; ofAgent: number; byAgent: number; value: 1 | -1 }
export interface Alert { bugId: string; agent: number; text: string }
export interface Shot { bugId: string; agent: number; label: string; file: string; dataUrl?: string }
export interface TestResult { id: string; name: string; status: "PASS" | "FAIL" | "INFO"; detail: string; bug?: string }
/** Общее решение для объединённой карточки */
export interface GroupSolution { members: string[]; cause: string; fix: string; after?: string; agent?: number }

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
  groupSolutions?: GroupSolution[];
  solutions?: SoloSolution[];
  /** id → название бага: по нему импорт находит тот же баг в другой копии штаба */
  titles?: Record<string, string>;
  developer?: DevPatch;
}

export interface DevComment { id: string; bugId: string; text: string; date: string }
export interface Group { id: string; title: string; members: string[] }

export interface DevState {
  marks: Record<string, Mark[]>;
  devSeverity: Record<string, number>;
  /** Номер последнего агента на момент, когда разработчик поставил 0: только более поздние агенты открывают баг обратно */
  zeroAt: Record<string, number>;
  comments: DevComment[];
  submitted: string[];
  solutions: Record<string, "accept" | "reject">;
  issueReviews: Record<string, number[]>;
  ignoredAlerts: string[];
  groups: Group[];
  agents: Record<string, { name?: string; score?: number }>;
}

/** Изменения разработчика. null / [] означает «снято». replace=true — полное состояние. */
export interface DevPatch {
  replace?: boolean;
  marks?: Record<string, Mark[]>;
  devSeverity?: Record<string, number | null>;
  zeroAt?: Record<string, number>;
  comments?: DevComment[];
  deletedComments?: string[];
  submitted?: string[];
  unsubmitted?: string[];
  solutions?: Record<string, "accept" | "reject" | null>;
  issueReviews?: Record<string, number[]>;
  ignoredAlerts?: string[];
  restoredAlerts?: string[];
  groups?: Group[];
  deletedGroups?: string[];
  agents?: DevState["agents"];
}

export type DevOp =
  | { type: "mark"; bugId: string; mark: Mark; on: boolean }
  | { type: "severity"; bugId: string; value: number | null }
  | { type: "solution"; bugId: string; agent: number; value: "accept" | "reject" | null }
  | { type: "issueReview"; bugId: string; agent: number }
  | { type: "submitted"; bugId: string }
  | { type: "alert"; key: string }
  | { type: "comment"; bugId: string; text: string }
  | { type: "deleteComment"; id: string }
  | { type: "agent"; index: number; name?: string; score?: number | null }
  | { type: "groupCreate"; members: string[]; title: string }
  | { type: "groupAdd"; id: string; bugId: string }
  | { type: "groupRemove"; id: string; bugId: string }
  | { type: "groupRename"; id: string; title: string }
  | { type: "groupDelete"; id: string }
  | { type: "markExported" }
  | { type: "undoExported" };

export interface Flag { agent: number; bugId: string; type: "not-independent"; note: string }

export interface MergedBug extends Bug { authorIndex: number }
export interface MergedReview extends Review { agentIndex: number; flag?: string }
export interface MergedTest extends TestResult { agentIndex: number }

/** Всё, что слито из пакетов агентов (без действий разработчика) */
export interface Data {
  agents: AgentInfo[];
  bugs: MergedBug[];
  reviews: MergedReview[];
  tests: MergedTest[];
  solutionVotes: SolutionVote[];
  alerts: Alert[];
  shots: Shot[];
  groupSolutions: GroupSolution[];
  solutions: MergedSolo[];
  warnings: string[];
}
export interface Db extends Data { dev: DevState }

export interface Snapshot {
  data: Data;
  dev: DevState;
  exported: DevState;
  canUndoExport: boolean;
  integrity: string[];
  suites: { agent: string; file: string }[];
  importedPacks: number;
}
