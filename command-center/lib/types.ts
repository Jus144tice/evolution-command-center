// Shared types (client-safe: no Node imports). Mirrors the Command Center spec §7,
// extended with a unique path-based `id` (the spec's short ids are not unique
// across the tree) plus a `name` for display.

export type ExperimentState =
  | "not_started"
  | "running"
  | "stopping"
  | "paused"
  | "completed"
  | "killing"
  | "error";

export interface Organism {
  id: string; // unique key (path token), used in URLs
  name: string; // short display id, e.g. "seed" or "child-000001"
  parentId: string | null; // unique key of parent, or null for the seed
  parentName: string | null;
  generation: number;
  status: string; // running | viable | failed | rejected | ...
  path: string; // human-readable relative path
  sourceHash: string | null;
  parentHash: string | null;
  mutationRate: number | null;
  mutationCount: number | null;
  createdAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  endedReason: string | null;
  runtimeSeconds: number | null;
  exitCode: number | null;
  processIndex: number | null;
  lastError: string | null;
  lastReproductionAt: string | null;
  childrenAttempted: number;
  childrenViable: number;
  childrenFailed: number;
  childrenRejected: number;
  hasSource: boolean;
}

export interface TreeNode {
  organismId: string;
  name: string;
  parentId: string | null;
  generation: number;
  status: string;
  childrenViable: number;
  childrenFailed: number;
  childrenRejected: number;
  children: TreeNode[];
}

export interface ExperimentStatus {
  status: ExperimentState;
  mode: string | null;
  startedAt: string | null;
  updatedAt: string | null;
  daemonAlive: boolean;
  totalOrganisms: number;
  runningOrganisms: number;
  viableOrganisms: number;
  failedOrganisms: number;
  rejectedOrganisms: number;
  totalReproductionAttempts: number;
  currentGenerationDepth: number;
}

export interface GlobalStats {
  totalOrganisms: number;
  viableOrganisms: number;
  failedOrganisms: number;
  rejectedOrganisms: number;
  runningOrganisms: number;
  totalReproductionAttempts: number;
  averageMutationRate: number;
  averageMutationCount: number;
  medianMutationCount: number;
  maxGeneration: number;
  averageChildrenPerViable: number;
  viabilityRate: number;
  failureRate: number;
  mostProlificOrganismId: string | null;
  mostProlificOrganismName: string | null;
  mostProlificChildren: number;
  mostSuccessfulLineage: string[]; // organism ids, root -> ... -> tip
}

export interface SystemStats {
  cpuPercent: number | null;
  memoryUsedMb: number | null;
  memoryLimitMb: number;
  diskUsedMb: number;
  diskLimitMb: number;
  activeProcessCount: number;
  maxProcessCount: number;
  containerUptimeSeconds: number;
  daemonAlive: boolean;
}

export interface TimeseriesPoint {
  ts: string;
  organisms: number;
  viable: number;
  failed: number;
  rejected: number;
  live: number;
  total_processes: number;
  max_generation: number;
  avg_mutation_count: number;
  disk_used_mb: number;
  cpu_percent: number | null;
  memory_used_mb: number | null;
}

export interface ExperimentEvent {
  ts: string;
  event: string;
  [k: string]: unknown;
}

export interface LogBundle {
  stdout: string;
  stderr: string;
  events: string;
}

export interface Snapshot {
  status: ExperimentStatus;
  system: SystemStats;
  recentEvents: ExperimentEvent[];
}
