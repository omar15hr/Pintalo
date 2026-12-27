import { useMemo, useState } from 'react';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import { getAvatarColor } from '../../lib/constants';
import {
  buildPodiumModel,
  formatPoints,
  formatResultsHeadline,
  type PlayerScore,
  type RankedPlayerScore,
} from '../../lib/standings';
import { TEAM_META } from '../../lib/teams';
import type { TeamId } from '../../types/room';

export type { PlayerScore } from '../../lib/standings';

/** Resultado agregado de un equipo en el podio final (SPEC 26). */
export interface TeamResultEntry {
  teamId: TeamId;
  score: number;
  members: PlayerScore[];
}

/** What the host can do from the podium; guests only wait (SPEC 11). */
export type PlayAgainMode = 'restart' | 'lobby' | 'waiting';

interface ResultsScreenProps {
  totalRounds: number;
  standings: PlayerScore[];
  /** Si se pasa, renderiza el podio por equipos en lugar del podio individual (SPEC 26). */
  teamResults?: readonly TeamResultEntry[];
  currentPlayerId: string;
  fastestGuesserLabel: string;
  fastestDrawingLabel: string;
  playAgainMode: PlayAgainMode;
  onPlayAgain: () => void | Promise<void>;
  onLeaveRoom: () => void | Promise<void>;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
}

const PODIUM_RANK_BG: Record<number, string> = {
  1: 'bg-sun',
  2: 'bg-grape-soft',
  3: 'bg-tangerine',
};

export function ResultsScreen({
  totalRounds,
  standings,
  teamResults,
  currentPlayerId,
  fastestGuesserLabel,
  fastestDrawingLabel,
  playAgainMode,
  onPlayAgain,
  onLeaveRoom,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
}: ResultsScreenProps) {
  useScreenPaint('sky');

  const [isSubmitting, setIsSubmitting] = useState(false);

  // A second tap would send another `game:start` and restart the new game
  const handlePlayAgain = async () => {
    if (isSubmitting) return;
    setIsSubmitting(true);
    try {
      await onPlayAgain();
    } finally {
      setIsSubmitting(false);
    }
  };

  const isTeamResults = Boolean(teamResults && teamResults.length > 0);
  const blueTeamResult = teamResults?.find((entry) => entry.teamId === 'blue') ?? {
    teamId: 'blue' as const,
    score: 0,
    members: [],
  };
  const pinkTeamResult = teamResults?.find((entry) => entry.teamId === 'pink') ?? {
    teamId: 'pink' as const,
    score: 0,
    members: [],
  };
  const teamAllZero = blueTeamResult.score <= 0 && pinkTeamResult.score <= 0;
  const teamIsTie = !teamAllZero && blueTeamResult.score === pinkTeamResult.score;
  const teamWinnerId: TeamId | null =
    teamAllZero || teamIsTie
      ? null
      : blueTeamResult.score > pinkTeamResult.score
        ? 'blue'
        : 'pink';
  const orderedTeamResults: TeamResultEntry[] =
    teamWinnerId === 'pink'
      ? [pinkTeamResult, blueTeamResult]
      : [blueTeamResult, pinkTeamResult];

  const podium = useMemo(
    () => (isTeamResults ? null : buildPodiumModel(standings)),
    [isTeamResults, standings],
  );
  const headline = isTeamResults
    ? teamAllZero
      ? '¡Nadie sumó puntos!'
      : teamIsTie
        ? '¡Empate entre Equipo Azul y Equipo Rosa!'
        : `¡Ganó ${TEAM_META[teamWinnerId!].name}!`
    : formatResultsHeadline(podium!);
  const firstGroup = podium?.podiumGroups.find((group) => group.rank === 1);
  const first = firstGroup?.players[0];
  const second = podium?.podiumGroups.find((group) => group.rank === 2)?.players[0];
  const third = podium?.podiumGroups.find((group) => group.rank === 3)?.players[0];

  const headlineSizeClass = isTeamResults
    ? teamIsTie
      ? 'text-[28px]'
      : teamAllZero
        ? 'text-[34px]'
        : 'text-[36px]'
    : firstGroup && firstGroup.players.length === 2
      ? 'text-[30px]'
      : podium?.mode === 'all-zero' || (firstGroup && firstGroup.players.length >= 3)
        ? 'text-[34px]'
        : 'text-[40px]';

  const renderStandingsList = (
    players: RankedPlayerScore[],
    options: { dashRank?: boolean; roundedTop: boolean },
  ) => (
    <ul
      className={`divide-y-2 divide-ink/10 overflow-hidden border-2 border-ink bg-paper ${
        options.roundedTop ? 'rounded-[20px]' : 'rounded-b-[20px]'
      }`}
    >
      {players.map((player) => {
        const isCurrent = player.id === currentPlayerId;
        return (
          <li
            key={player.id}
            className={`flex items-center justify-between gap-3 px-4 py-3 ${
              isCurrent ? 'bg-sun-soft' : ''
            }`}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span
                className={`w-5 shrink-0 text-center text-[14px] font-bold tabular-nums ${
                  isCurrent ? 'text-ink' : 'text-muted'
                }`}
              >
                {options.dashRank ? '—' : player.rank}
              </span>
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[14px] font-bold text-ink uppercase"
                style={{ backgroundColor: getAvatarColor(player.colorIndex) }}
              >
                {player.nickname.charAt(0)}
              </span>
              <span className="truncate text-[15px] font-bold text-ink">
                {player.nickname}
                {isCurrent ? ' (tú)' : ''}
              </span>
            </div>
            <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink">
              {formatPoints(player.score)}
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <main className="relative mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-6">
      {(sound?.supported || onOpenRoomMenu) && (
        <div className="absolute top-4 right-4 flex items-center gap-2">
          <SoundToggleButton sound={sound} />
          {onOpenRoomMenu && (
            <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
          )}
        </div>
      )}

      <header className="px-2 pt-10 text-center">
        <p className="text-[14px] font-bold text-ink">
          Fin de la partida · {totalRounds === 1 ? '1 ronda' : `${totalRounds} rondas`}
        </p>
        <h1
          className={`text-sticker mt-1.5 font-display ${headlineSizeClass} leading-tight font-bold tracking-[0.01em] [overflow-wrap:anywhere]`}
        >
          {headline}
        </h1>
      </header>

      {isTeamResults ? (
        <section className="mt-5 space-y-3" aria-label="Resultados por equipos">
          {orderedTeamResults.map((entry) => {
            const meta = TEAM_META[entry.teamId];
            const isWinnerCard = !teamAllZero && (teamIsTie || teamWinnerId === entry.teamId);
            const isMyTeam = entry.members.some((member) => member.id === currentPlayerId);

            return (
              <div
                key={entry.teamId}
                className={`overflow-hidden rounded-[22px] border-2 border-ink shadow-[4px_5px_0_var(--color-ink)] ${meta.softBgClass}`}
              >
                <div
                  className={`flex items-center justify-between gap-2 border-b-2 border-ink px-3 py-2.5 ${meta.bgClass}`}
                >
                  <div className="flex min-w-0 items-center gap-1.5">
                    {isWinnerCard && (
                      <svg
                        width="22"
                        height="16"
                        viewBox="0 0 34 24"
                        fill="none"
                        className="shrink-0 text-ink"
                        aria-hidden="true"
                      >
                        <path
                          d="M3 20L5.5 6L12 13L17 4L22 13L28.5 6L31 20H3Z"
                          className="fill-sun"
                          stroke="currentColor"
                          strokeWidth="2.6"
                          strokeLinejoin="round"
                        />
                      </svg>
                    )}
                    <h2 className="truncate font-display text-[17.5px] leading-tight font-bold text-ink">
                      {meta.name}
                    </h2>
                    {teamIsTie ? (
                      <span className="shrink-0 rounded-full border-2 border-ink bg-paper px-1.5 py-0.5 text-[10.5px] leading-none font-bold text-ink">
                        Empate
                      </span>
                    ) : isMyTeam ? (
                      <span className="shrink-0 rounded-full border-2 border-ink bg-sun px-1.5 py-0.5 text-[10.5px] leading-none font-bold text-ink">
                        Tu equipo
                      </span>
                    ) : null}
                  </div>

                  <span className="shrink-0 font-display text-[17.5px] leading-none font-bold tabular-nums text-ink">
                    {formatPoints(entry.score)}
                  </span>
                </div>

                <ul className="divide-y-2 divide-ink/10 bg-paper">
                  {entry.members.map((member) => {
                    const isCurrent = member.id === currentPlayerId;
                    return (
                      <li
                        key={member.id}
                        className={`flex items-center justify-between gap-2 px-3.5 py-2.5 ${
                          isCurrent ? 'bg-sun-soft' : ''
                        }`}
                      >
                        <div className="flex min-w-0 items-center gap-2.5">
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[13.5px] font-bold text-ink uppercase"
                            style={{ backgroundColor: getAvatarColor(member.colorIndex) }}
                          >
                            {member.nickname.charAt(0)}
                          </span>
                          <span className="truncate text-[14.5px] font-bold text-ink">
                            {member.nickname}
                            {isCurrent ? ' (tú)' : ''}
                          </span>
                        </div>
                        {member.isDisconnected && (
                          <span className="shrink-0 rounded-full bg-disabled px-2 py-0.5 text-[11px] leading-none font-bold text-disabled-ink">
                            Salió
                          </span>
                        )}
                      </li>
                    );
                  })}
                </ul>
              </div>
            );
          })}
        </section>
      ) : podium?.mode === 'all-zero' ? (
        <section className="mt-5" aria-label="Clasificación final">
          {renderStandingsList(podium.rest, { dashRank: true, roundedTop: true })}
        </section>
      ) : podium?.mode === 'tied-podium' ? (
        <section className="mt-5" aria-label="Podio de ganadores">
          <div className="space-y-2.5">
            {podium.podiumGroups.map((group) => {
              const cardBg = PODIUM_RANK_BG[group.rank] ?? 'bg-paper';
              const isTied = group.players.length >= 2;

              return (
                <div
                  key={group.rank}
                  className={`rounded-[20px] border-2 border-ink p-3.5 ${cardBg}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      {group.rank === 1 && (
                        <svg
                          width="26"
                          height="19"
                          viewBox="0 0 34 24"
                          fill="none"
                          className="shrink-0 text-ink"
                          aria-hidden="true"
                        >
                          <path
                            d="M3 20L5.5 6L12 13L17 4L22 13L28.5 6L31 20H3Z"
                            className="fill-paper"
                            stroke="currentColor"
                            strokeWidth="2.6"
                            strokeLinejoin="round"
                          />
                        </svg>
                      )}
                      <span className="font-display text-[22px] leading-none font-bold text-ink">
                        {group.rank}.º
                      </span>
                      {isTied && (
                        <span className="rounded-full border-2 border-ink bg-paper px-2.5 py-0.5 text-[11.5px] leading-none font-bold text-ink">
                          Empate
                        </span>
                      )}
                    </div>
                    <span className="shrink-0 text-[15px] font-bold tabular-nums text-ink">
                      {formatPoints(group.score)}
                    </span>
                  </div>

                  <ul className="mt-2.5 space-y-1.5">
                    {group.players.map((player) => {
                      const isCurrent = player.id === currentPlayerId;
                      const highlightClass = isCurrent
                        ? group.rank === 1
                          ? 'border-ink bg-paper'
                          : 'border-ink bg-sun-soft'
                        : 'border-transparent';

                      return (
                        <li
                          key={player.id}
                          className={`flex items-center gap-2.5 rounded-[14px] border-2 px-2.5 py-1.5 ${highlightClass}`}
                        >
                          <span
                            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border-2 border-ink font-display text-[14px] font-bold text-ink uppercase"
                            style={{ backgroundColor: getAvatarColor(player.colorIndex) }}
                          >
                            {player.nickname.charAt(0)}
                          </span>
                          <span className="min-w-0 truncate text-[15px] font-bold text-ink">
                            {player.nickname}
                            {isCurrent ? ' (tú)' : ''}
                          </span>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </div>

          {podium.rest.length > 0 && (
            <div className="mt-3">
              {renderStandingsList(podium.rest, { roundedTop: true })}
            </div>
          )}
        </section>
      ) : podium ? (
        <section className="mt-5" aria-label="Podio de ganadores">
          {podium.podiumGroups.length > 0 && (() => {
            const firstColumn = (
              <div className="flex flex-col items-center">
                {first && (
                  <>
                    <svg
                      width="34"
                      height="24"
                      viewBox="0 0 34 24"
                      fill="none"
                      className="mb-1"
                      aria-hidden="true"
                    >
                      <path
                        d="M3 20L5.5 6L12 13L17 4L22 13L28.5 6L31 20H3Z"
                        className="fill-sun"
                        stroke="currentColor"
                        strokeWidth="2.4"
                        strokeLinejoin="round"
                      />
                    </svg>
                    <span
                      className="flex h-16 w-16 items-center justify-center rounded-full border-2 border-ink font-display text-[24px] font-bold text-ink uppercase"
                      style={{ backgroundColor: getAvatarColor(first.colorIndex) }}
                    >
                      {first.nickname.charAt(0)}
                    </span>
                    <p className="mt-1.5 max-w-full truncate text-[15px] font-bold text-ink">
                      {first.nickname}
                      {first.id === currentPlayerId ? ' (tú)' : ''}
                    </p>
                    <div className="mt-2 flex h-38 w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-ink bg-sun px-2">
                      <span className="font-display text-[36px] leading-none font-bold text-ink">
                        1
                      </span>
                      <span className="mt-1.5 text-[13.5px] font-bold tabular-nums text-ink">
                        {formatPoints(first.score)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            );

            const secondColumn = (
              <div className="flex flex-col items-center">
                {second && (
                  <>
                    <span
                      className="flex h-13 w-13 items-center justify-center rounded-full border-2 border-ink font-display text-[20px] font-bold text-ink uppercase"
                      style={{ backgroundColor: getAvatarColor(second.colorIndex) }}
                    >
                      {second.nickname.charAt(0)}
                    </span>
                    <p className="mt-1.5 max-w-full truncate text-[14px] font-bold text-ink">
                      {second.nickname}
                      {second.id === currentPlayerId ? ' (tú)' : ''}
                    </p>
                    <div className="mt-2 flex h-28 w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-ink bg-grape-soft px-2">
                      <span className="font-display text-[30px] leading-none font-bold text-ink">
                        2
                      </span>
                      <span className="mt-1.5 text-[13px] font-bold tabular-nums text-ink">
                        {formatPoints(second.score)}
                      </span>
                    </div>
                  </>
                )}
              </div>
            );

            return (
              <>
                {third ? (
                  <div className="grid grid-cols-3 items-end gap-1.5">
                    {secondColumn}
                    {firstColumn}
                    <div className="flex flex-col items-center">
                      <span
                        className="flex h-12.5 w-12.5 items-center justify-center rounded-full border-2 border-ink font-display text-[19px] font-bold text-ink uppercase"
                        style={{ backgroundColor: getAvatarColor(third.colorIndex) }}
                      >
                        {third.nickname.charAt(0)}
                      </span>
                      <p className="mt-1.5 max-w-full truncate text-[14px] font-bold text-ink">
                        {third.nickname}
                        {third.id === currentPlayerId ? ' (tú)' : ''}
                      </p>
                      <div className="mt-2 flex h-22.5 w-full flex-col items-center justify-center rounded-t-[18px] border-2 border-b-0 border-ink bg-tangerine px-2">
                        <span className="font-display text-[28px] leading-none font-bold text-ink">
                          3
                        </span>
                        <span className="mt-1.5 text-[13px] font-bold tabular-nums text-ink">
                          {formatPoints(third.score)}
                        </span>
                      </div>
                    </div>
                  </div>
                ) : second ? (
                  <div className="grid grid-cols-2 items-end gap-2.5">
                    {firstColumn}
                    {secondColumn}
                  </div>
                ) : (
                  <div className="mx-auto max-w-44">{firstColumn}</div>
                )}

                {podium.rest.length > 0 ? (
                  renderStandingsList(podium.rest, { roundedTop: false })
                ) : (
                  <div className="h-0.5 w-full bg-ink" />
                )}
              </>
            );
          })()}
        </section>
      ) : null}

      <section className="mt-4 grid grid-cols-2 gap-3" aria-label="Destacados de la partida">
        <div className="rounded-[18px] border-2 border-ink bg-grape-soft px-3.5 py-3">
          <p className="text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
            Adivinó más rápido
          </p>
          <p className="mt-1 truncate text-[15px] font-bold text-ink">
            {fastestGuesserLabel}
          </p>
        </div>

        <div className="rounded-[18px] border-2 border-ink bg-pink-soft px-3.5 py-3">
          <p className="text-[11px] font-bold tracking-[0.06em] text-muted uppercase">
            Dibujo más rápido
          </p>
          <p className="mt-1 truncate text-[15px] font-bold text-ink">
            {fastestDrawingLabel}
          </p>
        </div>
      </section>

      <footer className="mt-auto space-y-3 pt-6">
        {playAgainMode === 'waiting' ? (
          <p className="flex h-14 w-full items-center justify-center px-4 text-center font-display text-[17.5px] font-bold text-ink">
            Esperando al anfitrión…
          </p>
        ) : (
          <button
            type="button"
            disabled={isSubmitting}
            onClick={() => void handlePlayAgain()}
            className="btn-ink h-14 w-full rounded-2xl bg-sun px-4 font-display text-[17.5px] font-bold text-ink hover:bg-sun-hover"
          >
            {playAgainMode === 'restart' ? 'Jugar otra vez' : 'Volver al lobby'}
          </button>
        )}

        <button
          type="button"
          onClick={() => void onLeaveRoom()}
          className="btn-ink h-14 w-full rounded-2xl bg-paper px-4 font-display text-[17.5px] font-bold text-ink hover:bg-paint-soft"
        >
          Salir de la sala
        </button>
      </footer>
    </main>
  );
}
