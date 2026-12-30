import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Clock,
  Dices,
  Flag,
  Loader2,
  Search,
  ShieldCheck,
  Swords,
  Trophy,
  Users,
  X,
} from 'lucide-react';
import { fmtIQD, sfx } from '../lib/db';
import {
  abortOnlineMatch,
  claimOnlinePayout,
  confirmOnlineMatch,
  dismissOnlineMatch,
  fetchOnlineStats,
  forfeitOnlineMatch,
  joinOnlineQueue,
  leaveOnlineQueue,
  rollBackgammonDice,
  sendOnlineHeartbeat,
  submitOnlineMove,
  type BgColor,
  type OnlineGameId,
  type OnlineMatch,
  type OnlineStateSnapshot,
} from '../lib/onlineApi';
import { Backgammon3DStage } from './Backgammon3DStage';
import { PlayerAvatar } from './PlayerAvatar';

interface OnlineGamesViewProps {
  phone: string;
  userName: string;
  userAvatar?: string;
  balance: number;
  isAdmin: boolean;
  onDeduct: (amount: number) => Promise<boolean>;
  onSettleWin: (payout: number, netDelta: number, note: string) => Promise<void>;
  onRecordLoss: (bet: number, note: string) => Promise<void>;
  onOpenProfile?: () => void;
  onBack: () => void;
  onToast: (text: string, type?: 'info' | 'success' | 'error') => void;
}

const FIXED_BET_FALLBACK = 500;

const GAME_META: Record<
  OnlineGameId,
  { title: string; subtitle: string; turnSec: number; modeLabel: string }
> = {
  backgammon_3d: {
    title: 'طاولة زهر',
    subtitle: 'طاولة حقيقية مع رمي نرد مباشر وقوانين الطاولة الكاملة.',
    turnSec: 45,
    modeLabel: 'مباشر · 1 ضد 1',
  },
  xo_duel: {
    title: 'تحدي إكس أو',
    subtitle: 'مواجهة سريعة وجهاً لوجه على شبكة 3×3 بين حسابين حقيقيين نشطين.',
    turnSec: 20,
    modeLabel: 'سريعة · 1 ضد 1',
  },
};

function XMarkSvg({ win }: { win?: boolean }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`w-10 h-10 sm:w-12 sm:h-12 transition-transform duration-150 ${
        win ? 'text-amber-300 scale-110' : 'text-sky-400'
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth="7.5"
      strokeLinecap="round"
    >
      <path d="M16 16 L48 48" />
      <path d="M48 16 L16 48" />
    </svg>
  );
}

function OMarkSvg({ win }: { win?: boolean }) {
  return (
    <svg
      viewBox="0 0 64 64"
      className={`w-10 h-10 sm:w-12 sm:h-12 transition-transform duration-150 ${
        win ? 'text-amber-300 scale-110' : 'text-emerald-400'
      }`}
      fill="none"
      stroke="currentColor"
      strokeWidth="7.5"
    >
      <circle cx="32" cy="32" r="18" />
    </svg>
  );
}

function BackgammonPreviewArt() {
  return (
    <svg viewBox="0 0 320 180" className="w-full h-full max-h-[195px]" aria-hidden="true">
      <defs>
        <linearGradient id="bgWalnut" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#653b22" />
          <stop offset="100%" stopColor="#351c0f" />
        </linearGradient>
        <radialGradient id="bgFelt" cx="50%" cy="50%" r="70%">
          <stop offset="0%" stopColor="#146353" />
          <stop offset="100%" stopColor="#0a332b" />
        </radialGradient>
        <linearGradient id="bgIvory" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#fdf8ed" />
          <stop offset="100%" stopColor="#d7c7aa" />
        </linearGradient>
      </defs>
      {/* Walnut Case */}
      <rect x="14" y="10" width="292" height="160" rx="12" fill="url(#bgWalnut)" stroke="#9a643c" strokeWidth="2.5" />
      {/* Felt Bed */}
      <rect x="26" y="22" width="126" height="136" rx="4" fill="url(#bgFelt)" />
      <rect x="168" y="22" width="126" height="136" rx="4" fill="url(#bgFelt)" />
      {/* Brass Hinges */}
      <rect x="156" y="34" width="8" height="22" rx="3" fill="#d9a441" />
      <rect x="156" y="124" width="8" height="22" rx="3" fill="#d9a441" />
      {/* Top Triangles */}
      {[0, 1, 2, 3, 4, 5].map((i) => {
        const lx = 26 + i * 21;
        const rx = 168 + i * 21;
        const c1 = i % 2 === 0 ? '#802d23' : '#e4cca8';
        const c2 = i % 2 === 0 ? '#e4cca8' : '#802d23';
        return (
          <g key={`t-${i}`}>
            <polygon points={`${lx},22 ${lx + 21},22 ${lx + 10.5},78`} fill={c1} />
            <polygon points={`${rx},22 ${rx + 21},22 ${rx + 10.5},78`} fill={c2} />
            <polygon points={`${lx},158 ${lx + 21},158 ${lx + 10.5},102`} fill={c2} />
            <polygon points={`${rx},158 ${rx + 21},158 ${rx + 10.5},102`} fill={c1} />
          </g>
        );
      })}
      {/* Sample Checkers */}
      {[36, 52, 68].map((cy, idx) => (
        <circle key={`w1-${idx}`} cx="36.5" cy={cy} r="8" fill="url(#bgIvory)" stroke="#9a825c" strokeWidth="1.2" />
      ))}
      {[146, 130].map((cy, idx) => (
        <circle key={`b1-${idx}`} cx="283.5" cy={cy} r="8" fill="#1f252e" stroke="#64748b" strokeWidth="1.2" />
      ))}
      {[146, 130, 114].map((cy, idx) => (
        <circle key={`w2-${idx}`} cx="178.5" cy={cy} r="8" fill="url(#bgIvory)" stroke="#9a825c" strokeWidth="1.2" />
      ))}
      {[36, 52].map((cy, idx) => (
        <circle key={`b2-${idx}`} cx="141.5" cy={cy} r="8" fill="#1f252e" stroke="#64748b" strokeWidth="1.2" />
      ))}
      {/* Twin Dice */}
      <g transform="translate(205, 76) rotate(-10)">
        <rect x="0" y="0" width="26" height="26" rx="5" fill="#faf5ea" stroke="#c5b495" strokeWidth="1.4" />
        <circle cx="8" cy="8" r="2.4" fill="#1f252e" />
        <circle cx="18" cy="18" r="2.4" fill="#1f252e" />
        <circle cx="13" cy="13" r="2.4" fill="#1f252e" />
      </g>
      <g transform="translate(242, 82) rotate(14)">
        <rect x="0" y="0" width="26" height="26" rx="5" fill="#faf5ea" stroke="#c5b495" strokeWidth="1.4" />
        <circle cx="8" cy="8" r="2.4" fill="#1f252e" />
        <circle cx="18" cy="8" r="2.4" fill="#1f252e" />
        <circle cx="8" cy="18" r="2.4" fill="#1f252e" />
        <circle cx="18" cy="18" r="2.4" fill="#1f252e" />
        <circle cx="13" cy="13" r="2.4" fill="#1f252e" />
      </g>
    </svg>
  );
}

function DiePipFace({ value, used }: { value: number; used?: boolean }) {
  const coords: Record<number, [number, number][]> = {
    1: [[50, 50]],
    2: [[28, 28], [72, 72]],
    3: [[28, 28], [50, 50], [72, 72]],
    4: [[28, 28], [72, 28], [28, 72], [72, 72]],
    5: [[28, 28], [72, 28], [50, 50], [28, 72], [72, 72]],
    6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
  };
  return (
    <div
      className={`w-10 h-10 rounded-lg border flex items-center justify-center transition-all ${
        used
          ? 'bg-slate-800/70 border-white/10 opacity-40'
          : 'bg-[#faf5ea] border-amber-300/80 shadow-[0_3px_10px_rgba(0,0,0,0.35)]'
      }`}
    >
      <svg viewBox="0 0 100 100" className="w-8 h-8" aria-label={`نرد ${value}`}>
        {(coords[value] || []).map(([cx, cy], idx) => (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={value === 1 ? 12 : 9.5}
            fill={used ? '#94a3b8' : value === 1 ? '#b91c1c' : '#1e232a'}
          />
        ))}
      </svg>
    </div>
  );
}

export function OnlineGamesView({
  phone,
  userName,
  userAvatar = '',
  balance,
  isAdmin,
  onDeduct,
  onSettleWin,
  onRecordLoss,
  onOpenProfile,
  onBack,
  onToast,
}: OnlineGamesViewProps) {
  const [snapshot, setSnapshot] = useState<OnlineStateSnapshot | null>(null);
  const [selectedGame, setSelectedGame] = useState<OnlineGameId>('backgammon_3d');
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [busyAction, setBusyAction] = useState(false);
  const [confirmingForfeit, setConfirmingForfeit] = useState(false);
  const [connOk, setConnOk] = useState(true);
  const serverOffsetRef = useRef(0);

  const confirmedMatchesRef = useRef<Set<string>>(new Set());
  const claimedMatchesRef = useRef<Set<string>>(new Set());
  const prevPhaseRef = useRef<string>('lobby');

  const applySnapshot = useCallback((next: OnlineStateSnapshot) => {
    if (next.serverTime) {
      serverOffsetRef.current = next.serverTime - Date.now();
    }
    setSnapshot(next);
    setConnOk(true);
  }, []);

  const match = snapshot?.activeMatch ?? null;

  useEffect(() => {
    if (!match) {
      setConfirmingForfeit(false);
      return;
    }

    const me = match.players.find((p) => p.phone === phone);
    if (!me) return;

    const gameLabel = GAME_META[match.gameId]?.title ?? 'أونلاين';

    // 1. Atomic stake deduction & confirmation when matched
    if (
      match.status === 'confirming' &&
      !me.confirmed &&
      !me.aborted &&
      !confirmedMatchesRef.current.has(match.id)
    ) {
      confirmedMatchesRef.current.add(match.id);
      void (async () => {
        const ok = await onDeduct(match.betAmount);
        if (!ok) {
          onToast(`رصيدك غير كافٍ للانضمام (${fmtIQD(match.betAmount)})`, 'error');
          const res = await abortOnlineMatch(match.id, phone);
          if (res?.ok) applySnapshot(res);
          return;
        }
        const res = await confirmOnlineMatch(match.id, phone);
        if (res?.ok) applySnapshot(res);
      })();
    }

    // 2. Idempotent payout/refund settlement once finished or cancelled
    if (
      (match.status === 'finished' || match.status === 'cancelled') &&
      !me.payoutClaimed &&
      !claimedMatchesRef.current.has(match.id)
    ) {
      claimedMatchesRef.current.add(match.id);
      void (async () => {
        const claim = await claimOnlinePayout(match.id, phone);
        if (!claim?.ok || claim.alreadyClaimed) return;

        if (claim.kind === 'win' && claim.amount > 0) {
          sfx.win();
          const net = claim.amount - match.betAmount;
          await onSettleWin(
            claim.amount,
            net,
            `فوز في ${gameLabel} أونلاين (بعد خصم عمولة ${match.commissionPct}%)`
          );
          onToast(
            `مبروك الفوز! تمت إضافة ${fmtIQD(claim.amount)} (عمولة المنصة ${fmtIQD(match.commissionAmount)})`,
            'success'
          );
        } else if (claim.kind === 'draw_refund' && claim.amount > 0) {
          await onSettleWin(claim.amount, 0, `استرجاع رهان ${gameLabel} (تعادل)`);
          onToast(`انتهت بالتعادل — تم استرجاع ${fmtIQD(claim.amount)}`, 'info');
        } else if (claim.kind === 'cancel_refund' && claim.amount > 0) {
          await onSettleWin(claim.amount, 0, `استرجاع رهان ${gameLabel} (إلغاء المطابقة)`);
          onToast(`تم إلغاء المطابقة واسترجاع ${fmtIQD(claim.amount)}`, 'info');
        } else if (claim.kind === 'loss') {
          sfx.lose();
          await onRecordLoss(match.betAmount, `خسارة في ${gameLabel} أونلاين`);
          onToast(`انتهت الجولة بالخسارة (-${fmtIQD(match.betAmount)})`, 'info');
        }

        const latest = await fetchOnlineStats(phone);
        if (latest?.ok) applySnapshot(latest);
      })();
    }
  }, [match, phone, onDeduct, onSettleWin, onRecordLoss, onToast, applySnapshot]);

  useEffect(() => {
    const phase = match
      ? match.status
      : snapshot?.queueState
        ? 'searching'
        : 'lobby';
    if (prevPhaseRef.current === 'searching' && (phase === 'confirming' || phase === 'active')) {
      sfx.win();
      onToast('تم العثور على خصم حقيقي نشط!', 'success');
    }
    prevPhaseRef.current = phase;
  }, [match, snapshot?.queueState, onToast]);

  // Real-time SSE stream + heartbeat polling
  const selectedGameRef = useRef<OnlineGameId>(selectedGame);
  selectedGameRef.current = selectedGame;
  const userAvatarRef = useRef(userAvatar);
  userAvatarRef.current = userAvatar;

  useEffect(() => {
    let active = true;
    let source: EventSource | null = null;

    const connectSse = () => {
      try {
        source = new EventSource(`/api/online/stream?phone=${encodeURIComponent(phone)}`);
        source.addEventListener('state', (ev) => {
          if (!active) return;
          try {
            const data = JSON.parse((ev as MessageEvent).data) as OnlineStateSnapshot;
            applySnapshot(data);
          } catch {
            // ignore malformed packet
          }
        });
        source.addEventListener('matched', () => {
          if (!active) return;
          void fetchOnlineStats(phone).then((res) => {
            if (active && res?.ok) applySnapshot(res);
          });
        });
        source.onerror = () => {
          if (active) setConnOk(false);
        };
      } catch {
        setConnOk(false);
      }
    };

    void sendOnlineHeartbeat(phone, userName, selectedGameRef.current, userAvatarRef.current)
      .then((res) => {
        if (active && res?.ok) applySnapshot(res);
      })
      .catch(() => {
        if (active) setConnOk(false);
      });

    connectSse();

    const hbTimer = window.setInterval(() => {
      void sendOnlineHeartbeat(phone, userName, selectedGameRef.current, userAvatarRef.current)
        .then((res) => {
          if (active && res?.ok) applySnapshot(res);
        })
        .catch(() => {
          if (active) setConnOk(false);
        });
    }, 3000);

    return () => {
      active = false;
      window.clearInterval(hbTimer);
      source?.close();
    };
  }, [phone, userName, applySnapshot]);

  // Immediately push updated avatar to active presence/match when player changes their photo
  useEffect(() => {
    if (!phone) return;
    void sendOnlineHeartbeat(phone, userName, selectedGameRef.current, userAvatar)
      .then((res) => {
        if (res?.ok) applySnapshot(res);
      })
      .catch(() => {
        // will retry on next heartbeat tick
      });
  }, [phone, userName, userAvatar, applySnapshot]);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now() + serverOffsetRef.current);
    }, 250);
    return () => window.clearInterval(id);
  }, []);

  const rules = snapshot?.rules ?? {
    betAmount: FIXED_BET_FALLBACK,
    totalPot: 1000,
    commissionPct: 25,
    commissionAmount: 250,
    winnerPayout: 750,
    turnTimeoutSec: 20,
  };

  const queueByGame = snapshot?.queueByGame ?? { xo_duel: 0, backgammon_3d: 0 };
  const isSearching =
    Boolean(snapshot?.queueState) &&
    (!match || match.status === 'finished' || match.status === 'cancelled');

  const handleJoinSearch = async (gameId: OnlineGameId) => {
    if (busyAction) return;
    if (balance < rules.betAmount) {
      onToast(`تحتاج إلى ${fmtIQD(rules.betAmount)} على الأقل للانضمام`, 'error');
      return;
    }
    setSelectedGame(gameId);
    sfx.click();
    setBusyAction(true);
    try {
      if (match && (match.status === 'finished' || match.status === 'cancelled')) {
        await dismissOnlineMatch(match.id, phone);
      }
      const res = await joinOnlineQueue(phone, userName, balance, gameId, userAvatarRef.current);
      if (!res.ok) {
        onToast(
          res.reason === 'insufficient_balance'
            ? `رصيدك غير كافٍ للرهان الثابت (${fmtIQD(rules.betAmount)})`
            : 'تعذر الدخول إلى قائمة البحث',
          'error'
        );
        return;
      }
      applySnapshot(res);
      if (res.status === 'searching') {
        onToast(`بدأ البحث عن خصم في ${GAME_META[gameId].title}...`, 'info');
      }
    } catch {
      onToast('تعذر الاتصال بخادم المطابقة', 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleCancelSearch = async () => {
    if (busyAction) return;
    sfx.click();
    setBusyAction(true);
    try {
      const res = await leaveOnlineQueue(phone);
      if (res?.ok) applySnapshot(res);
    } finally {
      setBusyAction(false);
    }
  };

  const handleXoMove = async (cellIndex: number) => {
    if (!match || match.status !== 'active' || busyAction) return;
    if (match.currentTurnPhone !== phone) return;
    if (match.board[cellIndex] !== null) return;
    sfx.click();
    setBusyAction(true);
    try {
      const res = await submitOnlineMove(match.id, phone, { cellIndex });
      if (res?.ok) {
        applySnapshot(res);
      } else {
        onToast('تعذر تنفيذ الحركة، حاول مجدداً', 'error');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleBgRoll = async () => {
    if (!match || match.status !== 'active' || busyAction) return;
    if (match.currentTurnPhone !== phone || !match.backgammon?.needsRoll) return;
    sfx.click();
    setBusyAction(true);
    try {
      const res = await rollBackgammonDice(match.id, phone);
      if (res?.ok) {
        applySnapshot(res);
      } else {
        onToast('تعذر رمي النرد، حاول مجدداً', 'error');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleBgMove = async (from: number | 'bar', to: number | 'off') => {
    if (!match || match.status !== 'active' || busyAction) return;
    if (match.currentTurnPhone !== phone) return;
    sfx.click();
    setBusyAction(true);
    try {
      const res = await submitOnlineMove(match.id, phone, { from, to });
      if (res?.ok) {
        applySnapshot(res);
      } else {
        onToast('حركة غير مسموحة، اختر نقطة مظللة بالأخضر', 'error');
      }
    } finally {
      setBusyAction(false);
    }
  };

  const handleForfeit = async () => {
    if (!match || busyAction) return;
    sfx.click();
    setBusyAction(true);
    setConfirmingForfeit(false);
    try {
      const res = await forfeitOnlineMatch(match.id, phone);
      if (res?.ok) applySnapshot(res);
    } finally {
      setBusyAction(false);
    }
  };

  const handleDismissFinished = async () => {
    if (!match) return;
    sfx.click();
    const res = await dismissOnlineMatch(match.id, phone);
    if (res?.ok) applySnapshot(res);
  };

  const renderMatchArena = (m: OnlineMatch) => {
    const me = m.players.find((p) => p.phone === phone) ?? m.players[0];
    const opp = m.players.find((p) => p.phone !== phone) ?? m.players[1];
    const isMyTurn = m.status === 'active' && m.currentTurnPhone === phone;
    const turnTimeoutSec = m.turnTimeoutSec || GAME_META[m.gameId].turnSec;
    const remainingSec = Math.max(0, Math.ceil((m.turnDeadline - nowMs) / 1000));
    const turnPct = Math.min(
      100,
      Math.max(0, ((m.turnDeadline - nowMs) / (turnTimeoutSec * 1000)) * 100)
    );
    const didWin = m.status === 'finished' && m.winnerPhone === phone;
    const isDraw = m.status === 'finished' && m.winnerPhone === 'draw';
    const isCancelled = m.status === 'cancelled';
    const isBg = m.gameId === 'backgammon_3d' && Boolean(m.backgammon);
    const myBgColor: BgColor = me.color ?? 'white';
    const oppBgColor: BgColor = opp.color ?? (myBgColor === 'white' ? 'black' : 'white');
    const bg = m.backgammon;

    // Build visual dice usage status for backgammon
    const diceUsageFlags = (() => {
      if (!bg?.dice) return [];
      const rem = [...bg.remainingDice];
      return bg.dice.map((d) => {
        const idx = rem.indexOf(d);
        if (idx >= 0) {
          rem.splice(idx, 1);
          return { value: d, used: false };
        }
        return { value: d, used: true };
      });
    })();

    return (
      <div className="space-y-4">
        {/* VS Header */}
        <div className="studio-frame rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-11 items-center gap-2">
            {/* Me */}
            <div
              className={`col-span-5 rounded-xl p-2.5 sm:p-3 border transition-colors ${
                m.status === 'active' && isMyTurn
                  ? 'bg-sky-500/15 border-sky-400/60'
                  : 'bg-navy-950/70 border-white/10'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="relative shrink-0">
                  <PlayerAvatar
                    name={me.name}
                    avatar={me.avatar || userAvatar || snapshot?.myAvatar}
                    size="md"
                    className={isMyTurn && m.status === 'active' ? 'border-sky-400' : ''}
                  />
                  {isBg ? (
                    <span
                      className={`absolute -bottom-1 -left-1 w-5 h-5 rounded-full border flex items-center justify-center text-[9px] font-black shadow ${
                        myBgColor === 'white'
                          ? 'bg-[#f4eee0] border-amber-400 text-slate-900'
                          : 'bg-[#1c2129] border-slate-400 text-slate-100'
                      }`}
                      title={myBgColor === 'white' ? 'أبيض' : 'أسود'}
                    >
                      {bg && bg.bar[myBgColor] > 0
                        ? bg.bar[myBgColor]
                        : myBgColor === 'white'
                          ? 'أ'
                          : 'س'}
                    </span>
                  ) : (
                    <span
                      className={`absolute -bottom-1 -left-1 w-5 h-5 rounded-full border flex items-center justify-center font-black text-[10px] shadow ${
                        me.symbol === 'X'
                          ? 'bg-sky-600 text-white border-sky-300'
                          : 'bg-emerald-600 text-white border-emerald-300'
                      }`}
                      dir="ltr"
                    >
                      {me.symbol}
                    </span>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="text-xs sm:text-sm font-black text-white truncate">
                    {me.name}
                  </div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono tabular-nums truncate" dir="ltr">
                    {me.ratingBefore} ELO
                    {m.status === 'finished' && me.ratingDelta !== 0 && (
                      <span className={me.ratingDelta > 0 ? ' text-emerald-400' : ' text-rose-400'}>
                        {' '}
                        ({me.ratingDelta > 0 ? `+${me.ratingDelta}` : me.ratingDelta})
                      </span>
                    )}
                    {isBg && bg && (
                      <span className="text-amber-300">
                        {' '}
                        · {bg.borneOff[myBgColor]}/15
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>

            {/* VS / Pot */}
            <div className="col-span-1 flex flex-col items-center justify-center text-center">
              <Swords className="w-5 h-5 text-amber-300" />
              <span className="text-[10px] font-mono text-amber-300 mt-0.5 tabular-nums hidden sm:inline">
                {fmtIQD(m.winnerPayout)}
              </span>
            </div>

            {/* Opponent */}
            <div
              className={`col-span-5 rounded-xl p-2.5 sm:p-3 border transition-colors ${
                m.status === 'active' && !isMyTurn
                  ? 'bg-amber-500/15 border-amber-400/60'
                  : 'bg-navy-950/70 border-white/10'
              }`}
            >
              <div className="flex items-center justify-end gap-2.5 min-w-0">
                <div className="min-w-0 flex-1 text-left">
                  <div className="text-xs sm:text-sm font-black text-white truncate">{opp.name}</div>
                  <div className="text-[10px] sm:text-[11px] text-slate-400 font-mono tabular-nums truncate" dir="ltr">
                    {opp.ratingBefore} ELO
                    {isBg && bg && (
                      <span className="text-amber-300">
                        {' '}
                        · {bg.borneOff[oppBgColor]}/15
                      </span>
                    )}
                  </div>
                </div>
                <div className="relative shrink-0">
                  <PlayerAvatar
                    name={opp.name}
                    avatar={opp.avatar}
                    size="md"
                    className={!isMyTurn && m.status === 'active' ? 'border-amber-400' : ''}
                  />
                  {isBg ? (
                    <span
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border flex items-center justify-center text-[9px] font-black shadow ${
                        oppBgColor === 'white'
                          ? 'bg-[#f4eee0] border-amber-400 text-slate-900'
                          : 'bg-[#1c2129] border-slate-400 text-slate-100'
                      }`}
                      title={oppBgColor === 'white' ? 'أبيض' : 'أسود'}
                    >
                      {bg && bg.bar[oppBgColor] > 0
                        ? bg.bar[oppBgColor]
                        : oppBgColor === 'white'
                          ? 'أ'
                          : 'س'}
                    </span>
                  ) : (
                    <span
                      className={`absolute -bottom-1 -right-1 w-5 h-5 rounded-full border flex items-center justify-center font-black text-[10px] shadow ${
                        opp.symbol === 'X'
                          ? 'bg-sky-600 text-white border-sky-300'
                          : 'bg-emerald-600 text-white border-emerald-300'
                      }`}
                      dir="ltr"
                    >
                      {opp.symbol}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* Pot & Timer Strip */}
          <div className="flex items-center justify-between gap-3 text-xs flex-wrap border-t border-white/10 pt-2.5">
            <div className="flex items-center gap-2 text-slate-300 flex-wrap">
              <strong className="text-white">{GAME_META[m.gameId].title}</strong>
              <span aria-hidden="true">·</span>
              <span>الجائزة</span>
              <strong className="font-mono text-amber-300 tabular-nums" dir="ltr">
                {fmtIQD(m.winnerPayout)}
              </strong>
              <span aria-hidden="true">·</span>
              <span className="text-slate-400">
                الرهان {fmtIQD(m.betAmount)} · العمولة {m.commissionPct}% ({fmtIQD(m.commissionAmount)})
              </span>
            </div>
            {m.status === 'active' && (
              <div className="flex items-center gap-2 font-mono font-bold tabular-nums">
                <Clock
                  className={`w-3.5 h-3.5 ${remainingSec <= 6 ? 'text-rose-400' : 'text-sky-300'}`}
                />
                <span className={remainingSec <= 6 ? 'text-rose-400' : 'text-white'}>
                  {remainingSec}s
                </span>
              </div>
            )}
          </div>

          {m.status === 'active' && (
            <div className="h-1.5 w-full rounded-full bg-navy-950 overflow-hidden">
              <div
                className={`h-full transition-all duration-200 ${
                  isMyTurn
                    ? remainingSec <= 6
                      ? 'bg-rose-500'
                      : 'bg-sky-400'
                    : 'bg-amber-400'
                }`}
                style={{ width: `${turnPct}%` }}
              />
            </div>
          )}
        </div>

        {/* Confirming Escrow State */}
        {m.status === 'confirming' && (
          <div className="studio-frame rounded-2xl p-6 sm:p-8 text-center space-y-4">
            <div className="flex items-center justify-center gap-5 sm:gap-8">
              <div className="flex flex-col items-center gap-2 min-w-0 max-w-[120px]">
                <PlayerAvatar
                  name={me.name}
                  avatar={me.avatar || userAvatar || snapshot?.myAvatar}
                  size="lg"
                  className={me.confirmed ? 'border-emerald-400' : ''}
                />
                <span className="text-xs font-black text-white truncate w-full">{me.name}</span>
                <span
                  className={`text-[11px] font-bold ${
                    me.confirmed ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {me.confirmed ? '✓ جاهز' : 'جارٍ التأكيد...'}
                </span>
              </div>
              <div className="flex flex-col items-center gap-2 shrink-0">
                <Loader2 className="w-7 h-7 text-amber-300 animate-spin" />
                <span className="text-[10px] font-black text-amber-300">VS</span>
              </div>
              <div className="flex flex-col items-center gap-2 min-w-0 max-w-[120px]">
                <PlayerAvatar
                  name={opp.name}
                  avatar={opp.avatar}
                  size="lg"
                  className={opp.confirmed ? 'border-emerald-400' : ''}
                />
                <span className="text-xs font-black text-white truncate w-full">{opp.name}</span>
                <span
                  className={`text-[11px] font-bold ${
                    opp.confirmed ? 'text-emerald-400' : 'text-slate-400'
                  }`}
                >
                  {opp.confirmed ? '✓ جاهز' : 'بانتظار التأكيد...'}
                </span>
              </div>
            </div>
            <div className="space-y-1">
              <h3 className="text-base sm:text-lg font-black text-white">
                جارٍ تثبيت الرهان وربط الحسابين
              </h3>
              <p className="text-xs sm:text-sm text-slate-300">
                تم العثور على الخصم <strong className="text-amber-300">{opp.name}</strong> في{' '}
                {GAME_META[m.gameId].title} — يتم خصم {fmtIQD(m.betAmount)} تلقائياً من كل حساب قبل
                بدء الجولة.
              </p>
            </div>
          </div>
        )}

        {/* Active / Finished Backgammon 3D Arena */}
        {m.status !== 'confirming' && isBg && bg && (
          <div className="space-y-3">
            {/* Turn Banner + Dice Controls */}
            <div className="studio-frame rounded-2xl p-3.5 sm:px-5 flex items-center justify-between gap-3 flex-wrap">
              <div className="min-w-0 space-y-0.5">
                {m.status === 'active' ? (
                  <div
                    className={`text-sm font-black ${
                      isMyTurn ? 'text-sky-300' : 'text-amber-300'
                    }`}
                  >
                    {isMyTurn
                      ? bg.needsRoll
                        ? `دورك (${myBgColor === 'white' ? 'أبيض' : 'أسود'}) — ارمِ النرد الآن`
                        : `دورك — حرّك أحجارك (${bg.remainingDice.length} متبقي)`
                      : `دور ${opp.name} (${oppBgColor === 'white' ? 'أبيض' : 'أسود'})...`}
                  </div>
                ) : isCancelled ? (
                  <div className="text-sm sm:text-base font-black text-slate-300">
                    تم إلغاء المطابقة — لم يتم خصم أي عمولة
                  </div>
                ) : isDraw ? (
                  <div className="text-sm sm:text-base font-black text-amber-300">
                    تعادل! تم استرجاع {fmtIQD(m.betAmount)} لكل لاعب
                  </div>
                ) : didWin ? (
                  <div className="text-sm sm:text-base font-black text-emerald-400">
                    مبروك الفوز! +{fmtIQD(m.winnerPayout)} (بعد عمولة {fmtIQD(m.commissionAmount)})
                  </div>
                ) : (
                  <div className="text-sm sm:text-base font-black text-rose-400">
                    {m.endReason === 'forfeit'
                      ? 'انسحبت من الجولة'
                      : m.endReason === 'timeout'
                        ? 'انتهى الوقت المحدد لدورك'
                        : `فاز ${opp.name} بطاولة الزهر`}
                  </div>
                )}
                {bg.statusText && m.status === 'active' && (
                  <div className="text-[11px] text-amber-200/90 font-bold truncate">
                    {bg.statusText}
                  </div>
                )}
              </div>

              <div className="flex items-center gap-3 flex-wrap">
                {/* Dice Readout */}
                {bg.dice && (
                  <div className="flex items-center gap-1.5" dir="ltr">
                    {diceUsageFlags.map((d, idx) => (
                      <DiePipFace key={idx} value={d.value} used={d.used} />
                    ))}
                    {bg.dice[0] === bg.dice[1] && bg.remainingDice.length > 2 && (
                      <span className="text-[11px] font-black text-amber-300 px-1.5 font-mono tabular-nums">
                        ×{bg.remainingDice.length}
                      </span>
                    )}
                  </div>
                )}

                {/* Roll Dice Button */}
                {m.status === 'active' && isMyTurn && bg.needsRoll && (
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleBgRoll()}
                    className="crash-orange-btn text-white font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl inline-flex items-center gap-2 disabled:opacity-60"
                  >
                    {busyAction ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Dices className="w-4 h-4" />
                    )}
                    <span>ارمِ النرد</span>
                  </button>
                )}
              </div>
            </div>

            {/* Real 3D Three.js Backgammon Stage */}
            <Backgammon3DStage
              state={bg}
              myColor={myBgColor}
              isMyTurn={isMyTurn}
              disabled={busyAction || m.status !== 'active'}
              onMove={(from, to) => void handleBgMove(from, to)}
            />

            {/* Match Controls */}
            <div className="flex items-center justify-center gap-3 pt-1 flex-wrap">
              {m.status === 'active' &&
                (confirmingForfeit ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleForfeit()}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition-colors"
                    >
                      تأكيد الانسحاب (-{fmtIQD(m.betAmount)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingForfeit(false)}
                      className="px-4 py-2 rounded-xl bg-navy-950 border border-white/15 text-slate-200 text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingForfeit(true)}
                    className="px-4 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/30 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>انسحاب</span>
                  </button>
                ))}

              {(m.status === 'finished' || m.status === 'cancelled') && (
                <>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleJoinSearch(m.gameId)}
                    className="crash-orange-btn text-white font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl inline-flex items-center gap-2"
                  >
                    <Search className="w-4 h-4" />
                    <span>ابحث عن خصم جديد ({fmtIQD(rules.betAmount)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDismissFinished()}
                    className="px-4 py-2.5 rounded-xl bg-navy-950 hover:bg-navy-800 border border-white/15 text-slate-200 text-xs font-bold transition-colors"
                  >
                    العودة للصالة
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Active / Finished XO Board */}
        {m.status !== 'confirming' && !isBg && (
          <div className="studio-frame rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="text-center">
              {m.status === 'active' ? (
                <div
                  className={`text-sm sm:text-base font-black ${
                    isMyTurn ? 'text-sky-300' : 'text-amber-300'
                  }`}
                >
                  {isMyTurn
                    ? `دورك الآن (${me.symbol}) — اختر مربعاً`
                    : `بانتظار حركة ${opp.name} (${opp.symbol})...`}
                </div>
              ) : isCancelled ? (
                <div className="text-base font-black text-slate-300">
                  تم إلغاء المطابقة — لم يتم خصم أي عمولة
                </div>
              ) : isDraw ? (
                <div className="text-lg font-black text-amber-300">
                  تعادل! تم استرجاع {fmtIQD(m.betAmount)} لكل لاعب
                </div>
              ) : didWin ? (
                <div className="text-lg font-black text-emerald-400">
                  مبروك الفوز! +{fmtIQD(m.winnerPayout)} (بعد عمولة المنصة{' '}
                  {fmtIQD(m.commissionAmount)})
                </div>
              ) : (
                <div className="text-lg font-black text-rose-400">
                  {m.endReason === 'forfeit'
                    ? 'انسحبت من الجولة'
                    : m.endReason === 'timeout'
                      ? 'انتهى الوقت المحدد لدورك'
                      : `فاز ${opp.name} بهذه الجولة`}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3 max-w-[330px] mx-auto" dir="ltr">
              {m.board.map((cell, idx) => {
                const winning = Boolean(m.winLine && m.winLine.includes(idx));
                const canClick =
                  m.status === 'active' && isMyTurn && cell === null && !busyAction;
                return (
                  <button
                    key={idx}
                    type="button"
                    disabled={!canClick}
                    onClick={() => void handleXoMove(idx)}
                    aria-label={`مربع ${idx + 1}`}
                    className={`aspect-square rounded-2xl border-2 flex items-center justify-center transition-all duration-150 ${
                      winning
                        ? 'bg-amber-400/20 border-amber-300 shadow-[0_0_20px_rgba(251,191,36,0.28)]'
                        : cell !== null
                          ? 'bg-[#0b1c31] border-white/15'
                          : canClick
                            ? 'bg-[#102948] border-sky-400/35 hover:bg-[#173963] hover:border-sky-300 active:scale-95'
                            : 'bg-[#0d223b] border-white/10 opacity-85 cursor-not-allowed'
                    }`}
                  >
                    {cell === 'X' && <XMarkSvg win={winning} />}
                    {cell === 'O' && <OMarkSvg win={winning} />}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center justify-center gap-3 pt-2 flex-wrap">
              {m.status === 'active' &&
                (confirmingForfeit ? (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busyAction}
                      onClick={() => void handleForfeit()}
                      className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-black transition-colors"
                    >
                      تأكيد الانسحاب (-{fmtIQD(m.betAmount)})
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmingForfeit(false)}
                      className="px-4 py-2 rounded-xl bg-navy-950 border border-white/15 text-slate-200 text-xs font-bold"
                    >
                      إلغاء
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmingForfeit(true)}
                    className="px-4 py-2 rounded-xl bg-rose-500/12 hover:bg-rose-500/22 border border-rose-400/30 text-rose-200 text-xs font-bold inline-flex items-center gap-1.5 transition-colors"
                  >
                    <Flag className="w-3.5 h-3.5" />
                    <span>انسحاب</span>
                  </button>
                ))}

              {(m.status === 'finished' || m.status === 'cancelled') && (
                <>
                  <button
                    type="button"
                    disabled={busyAction}
                    onClick={() => void handleJoinSearch(m.gameId)}
                    className="crash-orange-btn text-white font-black text-xs sm:text-sm px-5 py-2.5 rounded-xl inline-flex items-center gap-2"
                  >
                    <Search className="w-4 h-4" />
                    <span>ابحث عن خصم جديد ({fmtIQD(rules.betAmount)})</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDismissFinished()}
                    className="px-4 py-2.5 rounded-xl bg-navy-950 hover:bg-navy-800 border border-white/15 text-slate-200 text-xs font-bold transition-colors"
                  >
                    العودة للصالة
                  </button>
                </>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  const activeSearchGame: OnlineGameId = snapshot?.queueState?.gameId ?? selectedGame;
  const waitSec = snapshot?.queueState
    ? Math.max(0, Math.floor((nowMs - snapshot.queueState.joinedAt) / 1000))
    : 0;
  const searchWindowText = !snapshot?.queueState
    ? '±120'
    : snapshot.queueState.searchWindow > 1000
      ? 'أي خصم نشط'
      : `±${snapshot.queueState.searchWindow}`;

  return (
    <section className="space-y-5">
      {/* Compact Header Strip */}
      <div className="studio-frame rounded-2xl px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => {
              if (snapshot?.queueState) void leaveOnlineQueue(phone);
              onBack();
            }}
            className="h-9 bg-navy-950 hover:bg-navy-800 border border-white/15 text-sky-300 font-black text-xs px-3 rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors"
          >
            <ArrowRight className="w-3.5 h-3.5" />
            <span>رجوع</span>
          </button>
          <div className="min-w-0">
            <h1 className="font-black text-base sm:text-lg text-white truncate">أونلاين</h1>
            <p className="text-[11px] text-slate-300 truncate">
              مواجهات مباشرة بين حسابات حقيقية نشطة
            </p>
          </div>
        </div>
        <div className="flex items-center gap-3 text-xs font-mono tabular-nums flex-wrap">
          {onOpenProfile ? (
            <button
              type="button"
              onClick={onOpenProfile}
              className="flex items-center gap-2 pr-1 pl-2.5 py-1 rounded-full bg-navy-950/80 hover:bg-navy-800 border border-white/15 transition-colors max-w-[160px]"
              title="تعديل صورة البروفايل"
            >
              <PlayerAvatar
                name={userName}
                avatar={userAvatar || snapshot?.myAvatar}
                size="xs"
              />
              <span className="font-sans font-bold text-white truncate">{userName}</span>
            </button>
          ) : (
            <div className="flex items-center gap-2 max-w-[150px]">
              <PlayerAvatar
                name={userName}
                avatar={userAvatar || snapshot?.myAvatar}
                size="xs"
              />
              <span className="font-sans font-bold text-white truncate">{userName}</span>
            </div>
          )}
          <span className={connOk ? 'text-emerald-400 font-sans' : 'text-amber-300 font-sans'}>
            {connOk ? 'متصل مباشر' : 'إعادة اتصال...'}
          </span>
          <span aria-hidden="true" className="text-slate-600">
            ·
          </span>
          <span className="text-white font-bold" dir="ltr">
            {fmtIQD(balance)}
          </span>
        </div>
      </div>

      {/* Live Match / Matchmaking Radar / Clean Organized Lobby */}
      {match &&
      (match.status === 'confirming' ||
        match.status === 'active' ||
        match.status === 'finished' ||
        match.status === 'cancelled') &&
      !snapshot?.queueState ? (
        renderMatchArena(match)
      ) : isSearching ? (
        <div className="studio-frame rounded-2xl p-8 text-center space-y-5">
          <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
            <div className="absolute inset-0 rounded-full border-2 border-sky-400/25 animate-ping" />
            <div className="absolute inset-2 rounded-full border-2 border-amber-400/40" />
            <div className="relative w-14 h-14 rounded-full bg-navy-950 border border-sky-400/50 flex items-center justify-center">
              <Search className="w-6 h-6 text-sky-300" />
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="text-xs font-bold text-amber-300">
              {GAME_META[activeSearchGame].title}
            </div>
            <h2 className="text-xl font-black text-white">جارٍ البحث عن خصم حقيقي نشط...</h2>
            <p className="text-xs sm:text-sm text-slate-300 max-w-md mx-auto leading-relaxed">
              خوارزمية المطابقة تبحث عن حساب آخر نشط في نفس اللعبة وتطابق حسب التصنيف بدون أي
              روبوتات.
            </p>
          </div>

          <div className="flex items-center justify-center gap-4 sm:gap-6 text-xs font-mono tabular-nums flex-wrap border-y border-white/10 py-3">
            <span className="text-slate-300">
              الانتظار: <strong className="text-white">{waitSec}s</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-300">
              النطاق: <strong className="text-sky-300">{searchWindowText}</strong>
            </span>
            <span aria-hidden="true" className="text-slate-600">
              ·
            </span>
            <span className="text-slate-300">
              يبحثون في هذه اللعبة:{' '}
              <strong className="text-amber-300">{queueByGame[activeSearchGame] ?? 1}</strong>
            </span>
          </div>

          <button
            type="button"
            disabled={busyAction}
            onClick={() => void handleCancelSearch()}
            className="px-6 py-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/25 border border-rose-400/35 text-rose-200 font-black text-xs inline-flex items-center gap-2 transition-colors"
          >
            <X className="w-4 h-4" />
            <span>إلغاء البحث</span>
          </button>
        </div>
      ) : (
        <div className="space-y-5">
          {/* Clean Rules & Presence Bar */}
          <div className="studio-frame rounded-2xl p-4 sm:p-5 space-y-4">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-center">
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400 font-bold">الدخول الثابت</div>
                <div
                  className="text-base sm:text-lg font-black text-white font-mono tabular-nums"
                  dir="ltr"
                >
                  {fmtIQD(rules.betAmount)}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400 font-bold">مجموع الطاولة</div>
                <div
                  className="text-base sm:text-lg font-black text-sky-300 font-mono tabular-nums"
                  dir="ltr"
                >
                  {fmtIQD(rules.totalPot)}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400 font-bold">
                  عمولة المنصة ({rules.commissionPct}%)
                </div>
                <div
                  className="text-base sm:text-lg font-black text-amber-300 font-mono tabular-nums"
                  dir="ltr"
                >
                  {fmtIQD(rules.commissionAmount)}
                </div>
              </div>
              <div className="space-y-0.5">
                <div className="text-[11px] text-slate-400 font-bold">جائزة الفائز</div>
                <div
                  className="text-base sm:text-lg font-black text-emerald-400 font-mono tabular-nums"
                  dir="ltr"
                >
                  {fmtIQD(rules.winnerPayout)}
                </div>
              </div>
            </div>

            <div className="border-t border-white/10 pt-3 flex items-center justify-between gap-3 flex-wrap text-xs text-slate-300">
              <div className="flex items-center gap-3 flex-wrap">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="w-3.5 h-3.5 text-emerald-400" />
                  <span>المتصلون:</span>
                  <strong className="font-mono text-white tabular-nums">
                    {snapshot?.onlineCount ?? 1}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  في الانتظار:{' '}
                  <strong className="font-mono text-amber-300 tabular-nums">
                    {snapshot?.queueCount ?? 0}
                  </strong>
                </span>
                <span aria-hidden="true" className="text-slate-600">
                  ·
                </span>
                <span>
                  مكتملة:{' '}
                  <strong className="font-mono text-white tabular-nums">
                    {snapshot?.completedMatchesCount ?? 0}
                  </strong>
                </span>
              </div>
              <div className="font-mono tabular-nums text-slate-300" dir="ltr">
                {snapshot?.myRating ?? 1000} ELO · {snapshot?.myRecord.wins ?? 0}W /{' '}
                {snapshot?.myRecord.losses ?? 0}L / {snapshot?.myRecord.draws ?? 0}D
              </div>
            </div>
          </div>

          {/* 2-Column Organized Online Games Grid */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {/* Game Card 1: Real 3D Backgammon */}
            <article className="studio-frame rounded-2xl overflow-hidden flex flex-col border border-amber-400/25">
              <div className="bg-gradient-to-br from-[#23150e] via-[#132928] to-[#0b1b2e] p-5 flex items-center justify-center min-h-[210px]">
                <BackgammonPreviewArt />
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="text-amber-300">{GAME_META.backgammon_3d.modeLabel}</span>
                    <span className="text-slate-300 font-mono tabular-nums">
                      منتظرون: {queueByGame.backgammon_3d}
                    </span>
                  </div>
                  <h2 className="text-xl font-black text-white">{GAME_META.backgammon_3d.title}</h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {GAME_META.backgammon_3d.subtitle}
                  </p>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap pt-1">
                    <span>مهلة الدور: 45 ثانية</span>
                    <span aria-hidden="true">·</span>
                    <span>الأكل وإعادة الدخول والإخراج</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400 font-bold">
                      الفائز: {fmtIQD(rules.winnerPayout)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleJoinSearch('backgammon_3d')}
                  className="w-full crash-orange-btn text-white font-black text-sm px-5 py-3 rounded-xl inline-flex items-center justify-center gap-2 disabled:opacity-70"
                >
                  {busyAction && selectedGame === 'backgammon_3d' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Dices className="w-4 h-4" />
                  )}
                  <span>ابحث والعب — طاولة زهر ({fmtIQD(rules.betAmount)})</span>
                </button>
              </div>
            </article>

            {/* Game Card 2: XO Duel */}
            <article className="studio-frame rounded-2xl overflow-hidden flex flex-col">
              <div className="bg-gradient-to-br from-[#0e2d4f] via-[#0b1f38] to-[#082c2a] p-5 flex items-center justify-center min-h-[210px]">
                <div className="grid grid-cols-3 gap-2 w-40" dir="ltr">
                  <div className="aspect-square rounded-xl bg-navy-950/90 border border-sky-400/40 flex items-center justify-center">
                    <XMarkSvg />
                  </div>
                  <div className="aspect-square rounded-xl bg-navy-950/60 border border-white/10" />
                  <div className="aspect-square rounded-xl bg-navy-950/90 border border-emerald-400/40 flex items-center justify-center">
                    <OMarkSvg />
                  </div>
                  <div className="aspect-square rounded-xl bg-navy-950/60 border border-white/10" />
                  <div className="aspect-square rounded-xl bg-amber-400/15 border border-amber-300/60 flex items-center justify-center">
                    <XMarkSvg win />
                  </div>
                  <div className="aspect-square rounded-xl bg-navy-950/60 border border-white/10" />
                  <div className="aspect-square rounded-xl bg-navy-950/90 border border-emerald-400/40 flex items-center justify-center">
                    <OMarkSvg />
                  </div>
                  <div className="aspect-square rounded-xl bg-navy-950/60 border border-white/10" />
                  <div className="aspect-square rounded-xl bg-navy-950/90 border border-sky-400/40 flex items-center justify-center">
                    <XMarkSvg />
                  </div>
                </div>
              </div>
              <div className="p-5 flex-1 flex flex-col justify-between gap-4">
                <div className="space-y-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold">
                    <span className="text-sky-300">{GAME_META.xo_duel.modeLabel}</span>
                    <span className="text-slate-300 font-mono tabular-nums">
                      منتظرون: {queueByGame.xo_duel}
                    </span>
                  </div>
                  <h2 className="text-xl font-black text-white">{GAME_META.xo_duel.title}</h2>
                  <p className="text-xs sm:text-sm text-slate-300 leading-relaxed">
                    {GAME_META.xo_duel.subtitle}
                  </p>
                  <div className="text-[11px] text-slate-400 flex items-center gap-2 flex-wrap pt-1">
                    <span>مهلة الدور: 20 ثانية</span>
                    <span aria-hidden="true">·</span>
                    <span>تعادل = استرجاع كامل</span>
                    <span aria-hidden="true">·</span>
                    <span className="text-emerald-400 font-bold">
                      الفائز: {fmtIQD(rules.winnerPayout)}
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={busyAction}
                  onClick={() => void handleJoinSearch('xo_duel')}
                  className="w-full bg-sky-600 hover:bg-sky-500 text-white font-black text-sm px-5 py-3 rounded-xl inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-70"
                >
                  {busyAction && selectedGame === 'xo_duel' ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Swords className="w-4 h-4" />
                  )}
                  <span>ابحث والعب — إكس أو ({fmtIQD(rules.betAmount)})</span>
                </button>
              </div>
            </article>
          </div>

          {/* Compact Fairness & Matchmaking Strip */}
          <div className="studio-frame rounded-2xl p-5 grid grid-cols-1 md:grid-cols-3 gap-4 text-xs">
            <div className="space-y-1">
              <div className="font-black text-white inline-flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-sky-400" />
                <span>خوارزمية المطابقة</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                تربط كل حساب نشط بخصم قريب بالتصنيف (±120 ثم ±300 ثم أي خصم نشط في نفس اللعبة).
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-black text-white inline-flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                <span>تحكيم على الخادم</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                رمي النرد والحركات وحساب الجائزة تتم بالكامل على الخادم مع منع الصرف المزدوج.
              </p>
            </div>
            <div className="space-y-1">
              <div className="font-black text-white inline-flex items-center gap-1.5">
                <CheckCircle2 className="w-3.5 h-3.5 text-amber-300" />
                <span>التعادل والانسحاب</span>
              </div>
              <p className="text-slate-300 leading-relaxed">
                التعادل أو الإلغاء يرجع 500 د.ع كاملة بدون عمولة. الانسحاب أو انتهاء الوقت يمنح الفوز
                للخصم.
              </p>
            </div>
          </div>

          {/* Admin-only Commission Ledger */}
          {isAdmin && (
            <div className="studio-frame rounded-2xl p-4 flex items-center justify-between gap-4 flex-wrap border border-amber-400/30">
              <div className="flex items-center gap-2 text-xs font-black text-amber-300">
                <Trophy className="w-4 h-4" />
                <span>سجل عمولات الأونلاين للمدير (25%)</span>
              </div>
              <div
                className="flex items-center gap-5 text-xs font-mono tabular-nums flex-wrap"
                dir="ltr"
              >
                <span className="text-slate-300">
                  Volume:{' '}
                  <strong className="text-white">{fmtIQD(snapshot?.totalVolumeIQD ?? 0)}</strong>
                </span>
                <span className="text-amber-300 font-black">
                  Commission: {fmtIQD(snapshot?.totalCommissionIQD ?? 0)}
                </span>
                <span className="text-emerald-400">
                  Active Rooms: {snapshot?.activeMatchesCount ?? 0}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
