import { useState, type ReactNode } from 'react';
import type { Announcement } from '../../components/game/TurnAnnouncement';
import { ConnectionBanner } from '../../components/overlays/ConnectionBanner';
import { ExitConfirmDialog, type ExitDialogContext } from '../../components/overlays/ExitConfirmDialog';
import { LazyHowToPlaySheet } from '../../components/overlays/LazyHowToPlaySheet';
import { RoomMenuSheet } from '../../components/overlays/RoomMenuSheet';
import type { ExitGuardStatus } from '../../hooks/useExitGuard';
import type { SoundControls } from '../../hooks/useSound';
import {
  CHOOSE_WORD_SECONDS,
  DEFAULT_GAME_MODE,
  DEFAULT_TOTAL_ROUNDS,
  DEFAULT_TURN_DURATION,
  TEAM_INTRO_SECONDS,
} from '../../lib/constants';
import { canUseTeamMode, getOpposingTeam } from '../../lib/teams';
import { DrawerCanvasScreen } from '../../screens/game/DrawerCanvasScreen';
import { GuesserScreen } from '../../screens/game/GuesserScreen';
import { RejoiningScreen } from '../../screens/game/RejoiningScreen';
import { ResultsScreen } from '../../screens/game/ResultsScreen';
import { SecretWordScreen } from '../../screens/game/SecretWordScreen';
import { TeamIntroScreen } from '../../screens/game/TeamIntroScreen';
import { TurnSummaryScreen } from '../../screens/game/TurnSummaryScreen';
import { HomeScreen } from '../../screens/home/HomeScreen';
import { LobbyScreen } from '../../screens/lobby/LobbyScreen';
import type { DrawStroke, GameMode, TeamId, TotalRounds } from '../../types/room';
import {
  PREVIEW_GUESSES,
  PREVIEW_PLAYERS,
  PREVIEW_RIVAL_STROKES,
  PREVIEW_STANDINGS,
  PREVIEW_SUMMARY_EARNED,
  PREVIEW_SUMMARY_STANDINGS,
  PREVIEW_TEAM_GUESSES,
  PREVIEW_TEAM_PLAYERS,
  PREVIEW_TIE_STANDINGS,
  PREVIEW_USED_WORDS,
  buildPreviewTeamFixtures,
} from './previewData';
import {
  getPreviewAnnouncementFromUrl,
  getPreviewConnectionLostFromUrl,
  getPreviewExitDialogFromUrl,
  getPreviewGuestFromUrl,
  getPreviewKeyboardOpenFromUrl,
  getPreviewMenuOpenFromUrl,
  getPreviewRejoinFailedFromUrl,
  getPreviewSummaryReasonFromUrl,
  getPreviewTeamIdFromUrl,
  getPreviewTeamsEnabledFromUrl,
  getPreviewTieModeFromUrl,
  type PreviewTieMode,
} from './previewParams';

export function PreviewRouter({ screen, sound }: { screen: string; sound: SoundControls }) {
  const [step, setStep] = useState(screen);
  const [totalRounds, setTotalRounds] = useState<TotalRounds>(DEFAULT_TOTAL_ROUNDS);
  const [initialTeamsFlag] = useState(() => screen === '10' || getPreviewTeamsEnabledFromUrl());
  const [gameMode, setGameMode] = useState<GameMode>(() =>
    screen === '10' || getPreviewTeamsEnabledFromUrl() ? 'teams' : DEFAULT_GAME_MODE,
  );
  const [previewTeamId] = useState<TeamId>(() => getPreviewTeamIdFromUrl());
  const [previewStrokes, setPreviewStrokes] = useState<DrawStroke[] | undefined>(undefined);
  const [rivalPipCollapsed, setRivalPipCollapsed] = useState<boolean>(false);
  const [isGuest] = useState(() => getPreviewGuestFromUrl());
  const [announcement] = useState<Announcement | null>(() =>
    getPreviewAnnouncementFromUrl(
      screen === '10' || getPreviewTeamsEnabledFromUrl(),
      getPreviewTeamIdFromUrl(),
    ),
  );
  const [keyboardOpen] = useState(() => getPreviewKeyboardOpenFromUrl());
  const [connectionLost] = useState(() => getPreviewConnectionLostFromUrl());
  const [rejoinFailed, setRejoinFailed] = useState(() => getPreviewRejoinFailedFromUrl());
  const [tieMode] = useState<PreviewTieMode | null>(() => getPreviewTieModeFromUrl());
  const [summaryReason] = useState<'word_guessed' | 'time_up'>(() =>
    getPreviewSummaryReasonFromUrl(),
  );
  const [exitDialogStatus, setExitDialogStatus] = useState<ExitGuardStatus>(() =>
    getPreviewExitDialogFromUrl() ? 'confirm' : 'closed',
  );
  const [gameOverlay, setGameOverlay] = useState<'none' | 'menu' | 'help'>(() =>
    screen !== '1' && screen !== '2' && screen !== '7' && getPreviewMenuOpenFromUrl()
      ? 'menu'
      : 'none',
  );

  const previewRound = Math.min(2, totalRounds);
  const isTeamPreview = gameMode === 'teams';
  const previewRivalTeamId = isTeamPreview ? getOpposingTeam(previewTeamId) : undefined;
  const isGamePreview = step !== '1' && step !== '2' && step !== '7';
  const exitContext: ExitDialogContext =
    step === '1' || step === '7' ? 'home' : step === '2' ? 'lobby' : 'game';

  const teamFixtures = buildPreviewTeamFixtures(previewTeamId, tieMode, summaryReason);

  const handleOpenRoomMenu = () => {
    const active = document.activeElement;
    if (
      active instanceof HTMLElement &&
      (active.tagName === 'INPUT' ||
        active.tagName === 'TEXTAREA' ||
        active.isContentEditable)
    ) {
      active.blur();
    }
    setGameOverlay('menu');
  };
  const isRoomMenuOpen = isGamePreview && gameOverlay === 'menu';

  let content: ReactNode;

  if (step === '1' || step === '7') {
    content = (
      <HomeScreen
        defaultHelpOpen={step === '7'}
        initialRoomCode="KPL"
        defaultNickname="Sofía"
        isJoining={false}
        error={null}
        errorMessage={null}
        onCreateRoom={async () => {
          setStep('2');
          return true;
        }}
        onJoinRoom={async () => {
          setStep('2');
          return true;
        }}
        onClearError={() => {}}
        sound={sound}
      />
    );
  } else if (step === '2') {
    const lobbyPlayers = initialTeamsFlag ? PREVIEW_TEAM_PLAYERS : PREVIEW_PLAYERS;
    content = (
      <LobbyScreen
        code="KPLM"
        players={lobbyPlayers}
        currentPlayerId="p-sofia"
        hostId={isGuest ? 'p-martina' : 'p-sofia'}
        isHost={!isGuest}
        canStartGame={!isGuest}
        totalRounds={totalRounds}
        gameMode={gameMode}
        onChangeTotalRounds={async (r) => setTotalRounds(r)}
        onChangeGameMode={async (m) => {
          if (m === 'teams' && !canUseTeamMode(lobbyPlayers.length)) return;
          setGameMode(m);
        }}
        onStartGame={async () => setStep(gameMode === 'teams' ? '10' : '3')}
        onLeaveRoom={async () => setStep('1')}
        sound={sound}
      />
    );
  } else if (step === '10') {
    content = (
      <TeamIntroScreen
        totalRounds={totalRounds}
        blueMembers={teamFixtures.blueIntro}
        pinkMembers={teamFixtures.pinkIntro}
        currentPlayerId="p-sofia"
        initialSeconds={TEAM_INTRO_SECONDS}
        onContinuePreview={() => setStep('4')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '3') {
    content = (
      <SecretWordScreen
        round={previewRound}
        totalRounds={totalRounds}
        initialSeconds={CHOOSE_WORD_SECONDS}
        totalChooseSeconds={CHOOSE_WORD_SECONDS}
        initialWord="jirafa"
        usedWords={PREVIEW_USED_WORDS}
        onSubmitWord={() => setStep('4')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '4') {
    content = (
      <DrawerCanvasScreen
        secretWord="JIRAFA"
        round={previewRound}
        totalRounds={totalRounds}
        totalSeconds={DEFAULT_TURN_DURATION}
        initialSeconds={47}
        recentAttempts={['caballo', 'llama', 'dinosaurio']}
        chat={isTeamPreview ? PREVIEW_TEAM_GUESSES : undefined}
        previewIllustration={true}
        locked={announcement !== null}
        announcement={announcement}
        teamId={isTeamPreview ? previewTeamId : undefined}
        rivalTeamId={previewRivalTeamId}
        rivalLiveStrokes={isTeamPreview ? PREVIEW_RIVAL_STROKES : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={() => setRivalPipCollapsed((prev) => !prev)}
        onViewAsGuesser={(_dataUrl, drawnStrokes) => {
          setPreviewStrokes(drawnStrokes.length > 0 ? drawnStrokes : undefined);
          setStep('5');
        }}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '5') {
    content = (
      <GuesserScreen
        drawerName={isTeamPreview ? 'Diego' : 'Martina'}
        drawerColorIndex={isTeamPreview ? 2 : 1}
        round={previewRound}
        totalRounds={totalRounds}
        secretWord="jirafa"
        totalSeconds={DEFAULT_TURN_DURATION}
        initialSeconds={32}
        liveStrokes={previewStrokes}
        initialGuesses={isTeamPreview ? PREVIEW_TEAM_GUESSES : PREVIEW_GUESSES}
        previewIllustration={true}
        revealedPositions={[2]}
        locked={announcement !== null}
        winnerName={announcement?.kind === 'guessed' ? announcement.winnerName : null}
        announcement={announcement}
        previewKeyboardOpen={keyboardOpen}
        teamId={isTeamPreview ? previewTeamId : undefined}
        rivalTeamId={previewRivalTeamId}
        rivalLiveStrokes={isTeamPreview ? PREVIEW_RIVAL_STROKES : undefined}
        rivalPipCollapsed={rivalPipCollapsed}
        onToggleRivalPip={() => setRivalPipCollapsed((prev) => !prev)}
        onFinishGame={() => setStep('6')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '8') {
    content = (
      <RejoiningScreen
        round={previewRound}
        totalRounds={totalRounds}
        mode="rejoin"
        failed={rejoinFailed}
        onRetry={() => setRejoinFailed(false)}
        onLeaveRoom={() => setStep('1')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else if (step === '9') {
    content = (
      <TurnSummaryScreen
        round={previewRound}
        totalRounds={totalRounds}
        drawerName="Martina"
        reason={summaryReason}
        winnerName={summaryReason === 'word_guessed' ? 'Sofía' : null}
        secretWord="JIRAFA"
        earnedPoints={
          isTeamPreview
            ? []
            : summaryReason === 'word_guessed'
              ? PREVIEW_SUMMARY_EARNED
              : []
        }
        standings={isTeamPreview ? teamFixtures.teamStandings : PREVIEW_SUMMARY_STANDINGS}
        currentPlayerId="p-sofia"
        nextDrawerName="Diego"
        nextDrawerColorIndex={2}
        isFinalTurn={false}
        teamScores={isTeamPreview ? teamFixtures.summaryScores : undefined}
        winnerTeamId={
          isTeamPreview && summaryReason === 'word_guessed' ? previewTeamId : undefined
        }
        winnerTeamPoints={isTeamPreview && summaryReason === 'word_guessed' ? 175 : undefined}
        teams={isTeamPreview ? teamFixtures.teamsMap : undefined}
        nextTeamDrawers={isTeamPreview ? teamFixtures.nextTeamDrawers : undefined}
        currentTeamId={isTeamPreview ? previewTeamId : undefined}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  } else {
    const resultsStandings = tieMode ? PREVIEW_TIE_STANDINGS[tieMode] : PREVIEW_STANDINGS;
    content = (
      <ResultsScreen
        totalRounds={totalRounds}
        standings={resultsStandings}
        teamResults={isTeamPreview ? teamFixtures.teamResults : undefined}
        currentPlayerId="p-sofia"
        fastestGuesserLabel={tieMode === 'cero' ? 'Sin aciertos' : 'Sofía · 4 s'}
        fastestDrawingLabel={
          tieMode === 'cero' ? 'Sin dibujos adivinados' : 'Martina · jirafa · 8 s'
        }
        playAgainMode="restart"
        onPlayAgain={() => setStep('2')}
        onLeaveRoom={() => setStep('1')}
        onOpenRoomMenu={handleOpenRoomMenu}
        isRoomMenuOpen={isRoomMenuOpen}
        sound={sound}
      />
    );
  }

  return (
    <>
      {content}
      {isGamePreview && (
        <>
          <RoomMenuSheet
            open={gameOverlay === 'menu'}
            code="KPLM"
            onClose={() => setGameOverlay('none')}
            onOpenHelp={() => setGameOverlay('help')}
            onLeaveRoom={() => {
              setGameOverlay('none');
              setStep('1');
            }}
          />
          <LazyHowToPlaySheet
            open={gameOverlay === 'help'}
            onClose={() => setGameOverlay('none')}
          />
        </>
      )}
      <ConnectionBanner visible={connectionLost} />
      <ExitConfirmDialog
        status={exitDialogStatus}
        context={exitContext}
        onStay={() => setExitDialogStatus('closed')}
        onConfirmExit={() => setExitDialogStatus('cannot-close')}
      />
    </>
  );
}
