export type OnlineGameId = 'xo_duel' | 'backgammon_3d';
export type OnlineCellMark = 'X' | 'O' | null;
export type BgColor = 'white' | 'black';

export interface BgMove {
  from: number | 'bar';
  to: number | 'off';
  die: number;
}

export interface BackgammonState {
  points: number[]; // length 24; >0 white count, <0 black count
  bar: { white: number; black: number };
  borneOff: { white: number; black: number };
  dice: [number, number] | null;
  remainingDice: number[];
  needsRoll: boolean;
  validMoves: BgMove[];
  rollId: number;
  lastMove: { from: number | 'bar'; to: number | 'off'; hit: boolean; color: BgColor } | null;
  statusText: string | null;
}

export interface OnlineRules {
  betAmount: number;
  totalPot: number;
  commissionPct: number;
  commissionAmount: number;
  winnerPayout: number;
  turnTimeoutSec: number;
}

export interface OnlineMatchPlayer {
  phone: string;
  maskedPhone: string;
  name: string;
  avatar?: string;
  symbol: 'X' | 'O';
  color?: BgColor;
  ratingBefore: number;
  ratingDelta: number;
  confirmed: boolean;
  aborted: boolean;
  payoutClaimed: boolean;
}

export interface OnlineMatch {
  id: string;
  gameId: OnlineGameId;
  status: 'confirming' | 'active' | 'finished' | 'cancelled';
  betAmount: number;
  totalPot: number;
  commissionPct: number;
  commissionAmount: number;
  winnerPayout: number;
  turnTimeoutSec: number;
  players: [OnlineMatchPlayer, OnlineMatchPlayer];
  board: OnlineCellMark[];
  backgammon?: BackgammonState;
  currentTurnPhone: string;
  turnDeadline: number;
  confirmDeadline: number;
  winnerPhone: string | null;
  winLine: number[] | null;
  endReason: 'win' | 'draw' | 'forfeit' | 'timeout' | 'confirm_failed' | null;
  createdAt: number;
  finishedAt: number | null;
  commissionRecorded: boolean;
}

export interface OnlineQueueState {
  gameId: OnlineGameId;
  joinedAt: number;
  waitMs: number;
  searchWindow: number;
}

export interface OnlineStateSnapshot {
  rules: OnlineRules;
  onlineCount: number;
  queueCount: number;
  queueByGame: Record<OnlineGameId, number>;
  activeMatchesCount: number;
  completedMatchesCount: number;
  totalCommissionIQD: number;
  totalVolumeIQD: number;
  myRating: number;
  myRecord: { wins: number; losses: number; draws: number };
  myAvatar?: string;
  queueState: OnlineQueueState | null;
  activeMatch: OnlineMatch | null;
  serverTime: number;
}

export interface OnlineClaimResult {
  ok: boolean;
  alreadyClaimed?: boolean;
  amount: number;
  kind?: 'win' | 'draw_refund' | 'cancel_refund' | 'loss';
  commissionAmount?: number;
}

async function postJson<T>(url: string, body: Record<string, unknown>): Promise<T> {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  return (await res.json()) as T;
}

export async function fetchOnlineStats(
  phone: string
): Promise<(OnlineStateSnapshot & { ok: boolean }) | null> {
  try {
    const res = await fetch(`/api/online/stats?phone=${encodeURIComponent(phone)}&t=${Date.now()}`, {
      cache: 'no-store',
    });
    if (!res.ok) return null;
    return (await res.json()) as OnlineStateSnapshot & { ok: boolean };
  } catch {
    return null;
  }
}

export function sendOnlineHeartbeat(
  phone: string,
  name: string,
  gameId: OnlineGameId = 'xo_duel',
  avatar = ''
) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/heartbeat', {
    phone,
    name,
    gameId,
    avatar,
  });
}

export function joinOnlineQueue(
  phone: string,
  name: string,
  balance: number,
  gameId: OnlineGameId,
  avatar = ''
) {
  return postJson<
    OnlineStateSnapshot & { ok: boolean; status?: 'searching' | 'matched'; reason?: string }
  >('/api/online/queue/join', { phone, name, balance, gameId, avatar });
}

export function leaveOnlineQueue(phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/queue/leave', { phone });
}

export function confirmOnlineMatch(matchId: string, phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/match/confirm', {
    matchId,
    phone,
  });
}

export function abortOnlineMatch(matchId: string, phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/match/abort', {
    matchId,
    phone,
  });
}

export function rollBackgammonDice(matchId: string, phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean; reason?: string }>('/api/online/match/roll', {
    matchId,
    phone,
  });
}

export function submitOnlineMove(
  matchId: string,
  phone: string,
  payload: { cellIndex?: number; from?: number | 'bar'; to?: number | 'off' }
) {
  return postJson<OnlineStateSnapshot & { ok: boolean; reason?: string }>('/api/online/match/move', {
    matchId,
    phone,
    ...payload,
  });
}

export function forfeitOnlineMatch(matchId: string, phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/match/forfeit', {
    matchId,
    phone,
  });
}

export function claimOnlinePayout(matchId: string, phone: string) {
  return postJson<OnlineClaimResult>('/api/online/match/claim', { matchId, phone });
}

export function dismissOnlineMatch(matchId: string, phone: string) {
  return postJson<OnlineStateSnapshot & { ok: boolean }>('/api/online/match/dismiss', {
    matchId,
    phone,
  });
}
