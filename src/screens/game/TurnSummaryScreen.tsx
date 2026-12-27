import { useMemo } from 'react';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import { TimeBar } from '../../components/ui/TimeBar';
import { useCountdown } from '../../hooks/useCountdown';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import { TURN_SUMMARY_SECONDS, getAvatarColor } from '../../lib/constants';
import { formatPoints, rankStandings, type PlayerScore } from '../../lib/standings';
import { TEAM_IDS, TEAM_META } from '../../lib/teams';
import type {
  TeamAssignments,
  TeamDrawers,
  TeamId,
  TeamScores,
  TurnEndReason,
} from '../../types/room';

export interface TurnEarnedItem {
  playerId: string;
  playerName: string;
  colorIndex: number;
  points: number;
  role: 'guesser' | 'drawer' | 'near_miss';
}

const ROLE_LABELS: Record<TurnEarnedItem['role'], string> = {
  guesser: 'Adivinó',
  drawer: 'Dibujante',
  near_miss: 'Casi lo adivina',
};

interface TurnSummaryScreenProps {
  round: number;
  totalRounds: number;
  drawerName: string;
  reason: TurnEndReason;
  /** Who guessed the word, when `reason === 'word_guessed'`. */
  winnerName?: string | null;
  secretWord: string | null;
  earnedPoints: TurnEarnedItem[];
  standings: PlayerScore[];
  currentPlayerId: string;
  nextDrawerName: string | null;
  nextDrawerColorIndex?: number;
  isFinalTurn: boolean;
  summarySeconds?: number;
  /** Props opcionales para resumen por equipos (SPEC 26). */
  teamScores?: TeamScores;
  winnerTeamId?: TeamId | null;
  winnerTeamPoints?: number;
  teams?: TeamAssignments;
  nextTeamDrawers?: TeamDrawers | null;
  currentTeamId?: TeamId | null;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
}

export function TurnSummaryScreen({
  round,
  totalRounds,
  drawerName,
  reason,
  winnerName = null,
  secretWord,
  earnedPoints,
  standings,
  currentPlayerId,
  nextDrawerName,
  nextDrawerColorIndex = 0,
  isFinalTurn,
  summarySeconds = TURN_SUMMARY_SECONDS,
  teamScores,
  winnerTeamId = null,
  winnerTeamPoints = 0,
  teams,
  nextTeamDrawers = null,
  currentTeamId = null,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: TurnSummaryScreenProps) {
  useScreenPaint(reason === 'word_guessed' ? 'mint' : 'sun');

  const secondsLeft = useCountdown({
    initialSeconds: summarySeconds,
    resetKey: `${round}-${drawerName}-${reason}`,
  });

  const isTeamSummary = teamScores !== undefined;
  const rankedStandings = useMemo(
    () => (isTeamSummary ? [] : rankStandings(standings)),
    [isTeamSummary, standings],
  );
  const standingsById = useMemo(() => {
    const map = new Map<string, PlayerScore>();
    for (const player of standings) {
      map.set(player.id, player);
    }
    return map;
  }, [standings]);
  const earnedByPlayerId = useMemo(() => {
    const map = new Map<string, TurnEarnedItem>();
    for (const item of earnedPoints) {
      map.set(item.playerId, item);
    }
    return map;
  }, [earnedPoints]);
  const teamMembersByTeam = useMemo(() => {
    const grouped: Record<TeamId, PlayerScore[]> = { blue: [], pink: [] };
    if (!isTeamSummary || !teams) return grouped;
    for (const player of standings) {
      const assignedTeam = teams[player.id];
      if (assignedTeam === 'blue' || assignedTeam === 'pink') {
        grouped[assignedTeam].push(player);
      }
    }
    return grouped;
  }, [isTeamSummary, teams, standings]);

  const headline = isTeamSummary
    ? reason === 'word_guessed' && winnerTeamId
      ? winnerTeamId === currentTeamId
        ? '¡Tu equipo adivinó!'
        : `¡Ganó ${TEAM_META[winnerTeamId].name}!`
      : reason === 'time_up'
        ? '¡Se acabó el tiempo!'
        : reason === 'drawer_left'
          ? `${drawerName} salió de la sala`
          : 'Turno terminado'
    : reason === 'word_guessed'
      ? `¡${winnerName ?? 'Alguien'} adivinó!`
      : reason === 'time_up'
        ? '¡Se acabó el tiempo!'
        : reason === 'word_timeout'
          ? `${drawerName} perdió el turno`
          : `${drawerName} salió de la sala`;

  const subtitle = isTeamSummary
    ? reason === 'word_guessed' && winnerTeamId
      ? winnerName
        ? `Acertó ${winnerName} para ${TEAM_META[winnerTeamId].name}.`
        : `Puntos para ${TEAM_META[winnerTeamId].name}.`
      : reason === 'time_up'
        ? 'Ningún equipo sumó puntos · cambian ambos dibujantes.'
        : reason === 'drawer_left'
          ? 'Turno sin puntos · ambos equipos cambian de dibujante.'
          : 'Pasando automáticamente al siguiente turno.'
    : reason === 'word_guessed'
      ? `Gran dibujo de ${drawerName}.`
      : reason === 'time_up'
        ? `Terminó el turno de ${drawerName}.`
        : reason === 'word_timeout'
          ? 'No alcanzó a escribir su palabra a tiempo.'
          : 'Pasando automáticamente al siguiente jugador.';

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-1.5">
          <span className="min-w-0 truncate text-[13.5px] font-bold text-ink">
            Ronda {round} de {totalRounds}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center gap-1.5 rounded-full bg-ink px-2.5 py-1.5 text-[12.5px] font-bold text-white">
              <span>
                {isFinalTurn ? `Podio en ${secondsLeft}s` : `Siguiente en ${secondsLeft}s`}
              </span>
            </div>

            <SoundToggleButton sound={sound} />

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-3.5">
          <TimeBar progress={secondsLeft / Math.max(1, summarySeconds)} calm />
        </div>
      </header>

      <section className="mt-7 text-center">
        <div
          className="mx-auto flex h-18.5 w-18.5 items-center justify-center rounded-full border-2 border-ink bg-paper shadow-[3px_4px_0_var(--color-ink)]"
          aria-hidden="true"
        >
          {reason === 'word_guessed' ? (
            <svg width="34" height="34" viewBox="0 0 24 24" fill="none">
              <path
                d="M5 13L9.5 17.5L19 7.5"
                className="stroke-mint-ink"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          ) : (
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none">
              <circle cx="12" cy="13" r="7.5" stroke="currentColor" strokeWidth="2.4" />
              <path
                d="M12 9V13L14.8 14.8M9.5 3H14.5"
                stroke="currentColor"
                strokeWidth="2.4"
                strokeLinecap="round"
              />
            </svg>
          )}
        </div>

        <h1 className="text-sticker mt-4 font-display text-[33px] leading-tight font-bold tracking-[0.01em] [overflow-wrap:anywhere]">
          {headline}
        </h1>
        <p className="mt-2 text-[15px] font-medium text-ink">{subtitle}</p>
      </section>

      {secretWord && (
        <section className="card-ink mt-6 px-5 py-4 text-center">
          <p className="text-[12.5px] font-bold text-muted">La palabra secreta era</p>
          <p className="mt-1 font-display text-[30px] leading-tight font-bold tracking-wide text-ink uppercase">
            {secretWord}
          </p>
        </section>
      )}

      {isTeamSummary ? (
        <section
          className="mt-5 overflow-hidden rounded-[20px] border-2 border-ink bg-paper"
          aria-label="Marcador por equipos"
        >
          <div className="border-b-2 border-ink/10 px-4 py-3">
            <p className="text-[13.5px] font-bold text-muted">Marcador por equipos</p>
            {(!winnerTeamId || winnerTeamPoints <= 0) && (
              <p className="mt-0.5 text-[13px] font-medium text-muted">
                Nadie sumó puntos en este turno.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 gap-2.5 p-3">
            {TEAM_IDS.map((teamId) => {
              const meta = TEAM_META[teamId];
              const isWinner = winnerTeamId === teamId && winnerTeamPoints > 0;
              const isMyTeam = currentTeamId === teamId;
              const teamMembers = teamMembersByTeam[teamId];

              return (
                <div
                  key={teamId}
                  className={`flex flex-col overflow-hidden rounded-2xl border-2 border-ink ${meta.softBgClass}`}
                >
                  <div
                    className={`flex items-center justify-between gap-1 border-b-2 border-ink px-2 py-1.5 ${meta.bgClass}`}
                  >
                    <span className="truncate font-display text-[13.5px] font-bold text-ink">
                      {meta.name}
                    </span>
                    {isMyTeam && (
                      <span className="shrink-0 rounded-full border-2 border-ink bg-sun px-1.5 py-0.5 text-[10px] leading-none font-bold text-ink">
                        Tú
                      </span>
                    )}
                  </div>

                  <div className="flex flex-1 flex-col items-center justify-center px-2.5 py-3 text-center">
                    <span className="font-display text-[24px] leading-tight font-bold tabular-nums text-ink">
                      {formatPoints(teamScores[teamId] ?? 0)}
                    </span>

                    {isWinner && (
                      <span className="mt-1.5 rounded-full border-2 border-ink bg-mint px-2.5 py-0.5 text-[12px] leading-tight font-bold text-ink">
                        +{winnerTeamPoints}
                      </span>
                    )}

                    {teamMembers.length > 0 && (
                      <p className="mt-2 w-full truncate text-[11.5px] font-medium text-muted">
                        {teamMembers.map((member) => member.nickname).join(' · ')}
                      </p>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      ) : (
        <section
          className="mt-5 overflow-hidden rounded-[20px] border-2 border-ink bg-paper"
          aria-label="Clasificación"
        >
          <div
            className={`px-4 py-3 ${rankedStandings.length > 0 ? 'border-b-2 border-ink/10' : ''}`}
          >
            <p className="text-[13.5px] font-bold text-muted">Clasificación</p>
            {earnedPoints.length === 0 && (
              <p className="mt-0.5 text-[13px] font-medium text-muted">
                Nadie sumó puntos en este turno.
              </p>
            )}
          </div>

          {rankedStandings.length > 0 && (
            <ul className="divide-y-2 divide-ink/10">
              {rankedStandings.map((player) => {
                const isCurrent = player.id === currentPlayerId;
                const earned = earnedByPlayerId.get(player.id);

                return (
                  <li
                    key={player.id}
                    className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                      isCurrent ? 'bg-sun-soft' : ''
                    }`}
                  >
                    <div className="flex min-w-0 flex-1 items-center gap-2.5">
                      <span
                        className={`w-5 shrink-0 text-center text-[13.5px] font-bold tabular-nums ${
                          isCurrent ? 'text-ink' : 'text-muted'
                        }`}
                      >
                        {player.rank}
                      </span>
                      <span
                        className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[13px] font-bold text-ink uppercase"
                        style={{ backgroundColor: getAvatarColor(player.colorIndex) }}
                      >
                        {player.nickname.charAt(0)}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <p className="truncate text-[14.5px] leading-tight font-bold text-ink">
                            {player.nickname}
                            {isCurrent ? ' (tú)' : ''}
                          </p>
                          {player.isDisconnected && (
                            <span className="shrink-0 rounded-full bg-disabled px-2 py-0.5 text-[11px] leading-none font-bold text-disabled-ink">
                              Salió
                            </span>
                          )}
                        </div>
                        {earned && (
                          <p className="mt-0.5 truncate text-[12px] leading-tight font-medium text-muted">
                            {ROLE_LABELS[earned.role]}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="flex shrink-0 items-center gap-2">
                      {earned && (
                        <span
                          className={`shrink-0 rounded-full border-2 border-ink px-2 py-0.5 text-[12px] leading-tight font-bold text-ink ${
                            earned.role === 'near_miss' ? 'bg-tangerine' : 'bg-mint'
                          }`}
                        >
                          +{earned.points}
                        </span>
                      )}
                      <span className="shrink-0 text-right text-[14px] font-bold tabular-nums text-ink">
                        {formatPoints(player.score)}
                      </span>
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      )}

      <footer className="mt-auto pt-6">
        {isTeamSummary && !isFinalTurn && nextTeamDrawers ? (
          <div className="rounded-[18px] bg-ink px-3.5 py-3 text-white">
            <p className="text-[12px] font-semibold text-sun">Próximos en dibujar</p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {TEAM_IDS.map((teamId) => {
                const meta = TEAM_META[teamId];
                const nextId = nextTeamDrawers[teamId];
                const nextPlayer = standingsById.get(nextId);
                const nextName = nextPlayer?.nickname ?? 'Siguiente';
                const nextColorIdx = nextPlayer?.colorIndex ?? 0;
                const isNextMe = nextId === currentPlayerId;

                return (
                  <div
                    key={teamId}
                    className={`flex min-w-0 items-center gap-2 rounded-xl border-2 border-paper/30 px-2.5 py-2 text-ink ${meta.bgClass}`}
                  >
                    <span
                      className="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[13px] font-bold text-ink uppercase"
                      style={{ backgroundColor: getAvatarColor(nextColorIdx) }}
                    >
                      {nextName.charAt(0)}
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] leading-none font-bold uppercase">{meta.shortName}</p>
                      <p className="mt-0.5 truncate text-[13px] leading-tight font-bold">
                        {nextName}
                        {isNextMe ? ' (tú)' : ''}
                      </p>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="flex items-center justify-between gap-3 rounded-[18px] bg-ink px-4 py-3.5 text-white">
            <div className="min-w-0">
              <p className="text-[12px] font-semibold text-sun">
                {isFinalTurn ? 'Fin de la partida' : 'Siguiente en dibujar'}
              </p>
              <p className="truncate font-display text-[18px] font-bold text-white">
                {isFinalTurn ? '¡Vamos al podio final!' : nextDrawerName ?? 'Siguiente jugador'}
              </p>
            </div>

            {!isFinalTurn && nextDrawerName && (
              <span
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-white font-display text-[16px] font-bold text-ink uppercase"
                style={{ backgroundColor: getAvatarColor(nextDrawerColorIndex) }}
              >
                {nextDrawerName.charAt(0)}
              </span>
            )}
          </div>
        )}
      </footer>
    </main>
  );
}
