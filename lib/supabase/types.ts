import type { PatternId, Variant } from "@/lib/bingo/variants";

export type GameStatus = "lobby" | "running" | "verifying" | "claim_window" | "finished";
export type MarkingMode = "manual" | "auto";
export type CallerMode = "manual" | "auto";

export interface GameRow {
  id: string;
  code: string;
  host_id: string;
  status: GameStatus;
  variant: Variant;
  pattern: PatternId;
  cards_per_player: number;
  marking: MarkingMode;
  caller: CallerMode;
  interval_seconds: number;
  claim_window_seconds: number;
  round: number;
  last_seq: number;
  next_draw_at: string | null;
  claim_seq: number | null;
  claim_window_ends_at: string | null;
  created_at: string;
  started_at: string | null;
  finished_at: string | null;
}

export interface PlayerRow {
  game_id: string;
  user_id: string;
  alias: string;
  joined_at: string;
}

export interface CardRow {
  id: string;
  game_id: string;
  round: number;
  user_id: string;
  position: number;
  cells: number[];
  marked: number[];
  signature: string;
}

export interface DrawRow {
  game_id: string;
  round: number;
  seq: number;
  number: number;
  drawn_at: string;
}

export type ClaimStatus = "pending" | "valid" | "invalid";

export interface ClaimRow {
  id: string;
  game_id: string;
  round: number;
  card_id: string;
  user_id: string;
  alias: string;
  pattern: PatternId;
  ball_seq: number;
  status: ClaimStatus;
  reason: string | null;
  request_id: string;
  card_cells: number[];
  winning_cells: number[];
  created_at: string;
}

export interface BeginClaimResult {
  claim_id: string;
  duplicate: boolean;
  status?: ClaimStatus;
  reason?: string;
  variant?: Variant;
  pattern?: PatternId;
  marking?: MarkingMode;
  ball_seq?: number;
  cells?: number[];
  marked?: number[];
  drawn?: number[];
}
