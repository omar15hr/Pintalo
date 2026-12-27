import { useEffect, useState } from 'react';
import { RoomMenuButton } from '../../components/ui/RoomMenuButton';
import { SoundToggleButton } from '../../components/ui/SoundToggleButton';
import { TimeBar } from '../../components/ui/TimeBar';
import { useScreenPaint } from '../../hooks/useScreenPaint';
import type { SoundControls } from '../../hooks/useSound';
import { TEAM_INTRO_SECONDS, getAvatarColor } from '../../lib/constants';
import { TEAM_IDS, TEAM_META } from '../../lib/teams';
import type { TeamId } from '../../types/room';

export interface TeamIntroMember {
  id: string;
  nickname: string;
  colorIndex: number;
  isDrawer: boolean;
}

interface TeamIntroScreenProps {
  totalRounds: number;
  blueMembers: TeamIntroMember[];
  pinkMembers: TeamIntroMember[];
  currentPlayerId: string;
  initialSeconds?: number;
  secondsLeft?: number;
  onOpenRoomMenu?: () => void;
  isRoomMenuOpen?: boolean;
  sound?: SoundControls;
  /** Solo vista previa: permite saltar directamente al lienzo del dibujante. */
  onContinuePreview?: () => void;
}

export function TeamIntroScreen({
  totalRounds,
  blueMembers,
  pinkMembers,
  currentPlayerId,
  initialSeconds = TEAM_INTRO_SECONDS,
  secondsLeft: controlledSecondsLeft,
  onOpenRoomMenu,
  isRoomMenuOpen = false,
  sound,
  onContinuePreview,
}: TeamIntroScreenProps) {
  useScreenPaint('sky');

  const [internalSecondsLeft, setInternalSecondsLeft] = useState(initialSeconds);
  const secondsLeft = controlledSecondsLeft ?? internalSecondsLeft;

  useEffect(() => {
    if (controlledSecondsLeft !== undefined) return;
    setInternalSecondsLeft(initialSeconds);
  }, [controlledSecondsLeft, initialSeconds]);

  useEffect(() => {
    if (controlledSecondsLeft !== undefined) return;
    if (internalSecondsLeft <= 0) return;
    const timer = window.setInterval(() => {
      setInternalSecondsLeft((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [controlledSecondsLeft, internalSecondsLeft]);

  const membersByTeam: Record<TeamId, TeamIntroMember[]> = {
    blue: blueMembers,
    pink: pinkMembers,
  };

  const myTeamId: TeamId | null = blueMembers.some((m) => m.id === currentPlayerId)
    ? 'blue'
    : pinkMembers.some((m) => m.id === currentPlayerId)
      ? 'pink'
      : null;

  const roundsLabel = totalRounds === 1 ? '1 ronda' : `${totalRounds} rondas`;

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-97.5 flex-col px-5 py-5">
      <header>
        <div className="flex items-center justify-between gap-1.5">
          <span className="min-w-0 truncate text-[13.5px] font-bold text-ink">
            {roundsLabel}
          </span>

          <div className="flex shrink-0 items-center gap-1.5">
            <div className="flex items-center rounded-full bg-ink px-2.5 py-1.5 text-[12.5px] font-bold text-white tabular-nums">
              Empezamos en {secondsLeft}s
            </div>

            <SoundToggleButton sound={sound} />

            {onOpenRoomMenu && (
              <RoomMenuButton onClick={onOpenRoomMenu} expanded={isRoomMenuOpen} />
            )}
          </div>
        </div>

        <div className="mt-3.5">
          <TimeBar progress={secondsLeft / Math.max(1, initialSeconds)} calm />
        </div>
      </header>

      <section className="mt-6 text-center">
        <h1 className="text-sticker font-display text-[34px] leading-tight font-bold tracking-[0.01em]">
          ¡Equipos listos!
        </h1>
        <p className="mt-1.5 text-[14.5px] font-semibold text-ink">
          {myTeamId
            ? `Te tocó el ${TEAM_META[myTeamId].name} · ambos equipos dibujan a la vez`
            : 'Ambos equipos dibujan la misma palabra a la vez'}
        </p>
      </section>

      <div className="mt-5 space-y-4">
        {TEAM_IDS.map((teamId) => {
          const meta = TEAM_META[teamId];
          const members = membersByTeam[teamId];
          const isMyTeam = myTeamId === teamId;

          return (
            <section
              key={teamId}
              aria-label={meta.name}
              className={`overflow-hidden rounded-[22px] border-2 border-ink shadow-[4px_5px_0_var(--color-ink)] ${meta.softBgClass}`}
            >
              <div
                className={`flex items-center justify-between gap-2 border-b-2 border-ink px-4 py-2.5 ${meta.bgClass}`}
              >
                <h2 className="font-display text-[20px] leading-tight font-bold text-ink">
                  {meta.name}
                </h2>
                {isMyTeam && (
                  <span className="shrink-0 rounded-full border-2 border-ink bg-sun px-2.5 py-0.5 text-[11.5px] leading-none font-bold text-ink">
                    Tu equipo
                  </span>
                )}
              </div>

              <ul className="space-y-2 p-3">
                {members.map((member) => {
                  const isCurrent = member.id === currentPlayerId;
                  return (
                    <li
                      key={member.id}
                      className={`flex items-center justify-between gap-2 rounded-[14px] border-2 px-3 py-2 ${
                        isCurrent
                          ? 'border-ink bg-sun-soft shadow-[2px_2px_0_var(--color-ink)]'
                          : 'border-ink/20 bg-paper'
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

                      {member.isDrawer && (
                        <span className="shrink-0 rounded-full border-2 border-ink bg-sun px-2.5 py-0.5 text-[11.5px] leading-none font-bold text-ink">
                          Dibuja 1.º
                        </span>
                      )}
                    </li>
                  );
                })}
              </ul>
            </section>
          );
        })}
      </div>

      <footer className="mt-auto pt-5">
        <p className="text-center text-[13px] font-semibold text-ink">
          Palabra automática · gana el primer equipo en adivinar
        </p>

        {onContinuePreview && (
          <div className="mt-3 text-center">
            <button
              type="button"
              onClick={onContinuePreview}
              className="btn-ink h-12 w-full rounded-2xl bg-sun px-4 font-display text-[16px] font-bold text-ink hover:bg-sun-hover"
            >
              Empezar a dibujar →
            </button>
          </div>
        )}
      </footer>
    </main>
  );
}
