import type { ServerTextParams } from "./server-text.ts";
/** Durable progress receipt for one goal-driven channel run. */
export type GroupGoalRunStatus =
  | "working"
  | "completed"
  | "needs-input"
  | "blocked"
  | "limit-reached"
  /** The operator (or a guard) parked the run. */
  | "paused"
  | "stopped"
  | "failed";

/** A step the lead finished, in its own words, and when it finished. */
export interface GroupGoalRunStep {
  text: string;
  at: number;
}

/** Something the run delivered; `url` is always an http(s) link. */
export interface GroupGoalRunResult {
  label: string;
  url?: string;
}

export interface GroupGoalRunCardData {
  runId: string;
  goal: string;
  status: GroupGoalRunStatus;
  coordinatorBotId: string;
  coordinatorName: string;
  turnCount: number;
  maxTurns: number;
  detail?: string;
  /** Fixed detail words, used only while they reconstruct the stored English. */
  detailCode?: string;
  detailParams?: ServerTextParams;
  startedAt: number;
  finishedAt?: number;
  steps?: GroupGoalRunStep[];
  /** Set when the run completed. */
  results?: GroupGoalRunResult[];
}
