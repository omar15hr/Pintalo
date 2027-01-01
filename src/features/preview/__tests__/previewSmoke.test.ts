import { createElement, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { ConnectionBanner } from '../../../components/overlays/ConnectionBanner';
import { ExitConfirmDialog } from '../../../components/overlays/ExitConfirmDialog';
import { HowToPlaySheet } from '../../../components/overlays/HowToPlaySheet';
import { RoomMenuSheet } from '../../../components/overlays/RoomMenuSheet';
import { DrawerCanvasScreen } from '../../../screens/game/DrawerCanvasScreen';
import { GuesserScreen } from '../../../screens/game/GuesserScreen';
import { RejoiningScreen } from '../../../screens/game/RejoiningScreen';
import { ResultsScreen } from '../../../screens/game/ResultsScreen';
import { SecretWordScreen } from '../../../screens/game/SecretWordScreen';
import { TeamIntroScreen } from '../../../screens/game/TeamIntroScreen';
import { TurnSummaryScreen } from '../../../screens/game/TurnSummaryScreen';
import { WaitingForWordScreen } from '../../../screens/game/WaitingForWordScreen';
import { HomeScreen } from '../../../screens/home/HomeScreen';
import { LobbyScreen } from '../../../screens/lobby/LobbyScreen';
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
  buildPreviewTeamFixtures,
} from '../previewData';

const mockSound = {
  supported: true,
  muted: false,
  toggleMuted: () => {},
  play: () => {},
};

describe('SSR render smoke tests (all 10 screens, game modes & 4 overlays)', () => {
  const originalWindow = globalThis.window;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: {
        innerWidth: 390,
        innerHeight: 844,
        visualViewport: { height: 844, offsetTop: 0 },
      },
    });
  });

  afterEach(() => {
    Object.defineProperty(globalThis, 'window', {
      configurable: true,
      value: originalWindow,
    });
  });

  it('renders HomeScreen and LobbyScreen in classic and team configurations', () => {
    const homeHtml = renderToStaticMarkup(
      createElement(HomeScreen, {
        initialRoomCode: 'KPLM',
        isJoining: false,
        isRejoining: true,
        error: 'ROOM_FULL',
        errorMessage: 'La sala está llena',
        onCreateRoom: async () => true,
        onJoinRoom: async () => true,
        onClearError: () => {},
        defaultNickname: 'Sofía',
        sound: mockSound,
      }),
    );
    expect(homeHtml).toContain('Píntalo');
    expect(homeHtml).toContain('De 2 a 12 jugadores');
    expect(homeHtml).toContain('La sala está llena');
    expect(homeHtml).toContain('Cómo se juega');

    const lobbyOnePlayerHtml = renderToStaticMarkup(
      createElement(LobbyScreen, {
        code: 'KPLM',
        players: PREVIEW_PLAYERS.slice(0, 1),
        currentPlayerId: 'p-sofia',
        hostId: 'p-sofia',
        isHost: true,
        canStartGame: false,
        totalRounds: 3,
        gameMode: 'classic',
        onChangeTotalRounds: async () => {},
        onChangeGameMode: async () => {},
        onStartGame: async () => {},
        onLeaveRoom: async () => {},
        sound: mockSound,
      }),
    );
    expect(lobbyOnePlayerHtml).toContain('Se necesitan al menos 2 jugadores (falta 1)');

    const lobbyTwoPlayersHtml = renderToStaticMarkup(
      createElement(LobbyScreen, {
        code: 'KPLM',
        players: PREVIEW_PLAYERS.slice(0, 2),
        currentPlayerId: 'p-sofia',
        hostId: 'p-sofia',
        isHost: true,
        canStartGame: true,
        totalRounds: 3,
        gameMode: 'classic',
        onChangeTotalRounds: async () => {},
        onChangeGameMode: async () => {},
        onStartGame: async () => {},
        onLeaveRoom: async () => {},
        sound: mockSound,
      }),
    );
    expect(lobbyTwoPlayersHtml).toContain('Cada jugador dibuja 3 veces · 3 rondas');
    expect(lobbyTwoPlayersHtml).toContain('Equipos necesita al menos 4 jugadores');

    const lobbyOddTeamsHtml = renderToStaticMarkup(
      createElement(LobbyScreen, {
        code: 'KPLM',
        players: [
          ...PREVIEW_TEAM_PLAYERS,
          { id: 'p-extra', nickname: 'Lucía', joinedAt: 5 },
        ],
        currentPlayerId: 'p-sofia',
        hostId: 'p-sofia',
        isHost: true,
        canStartGame: true,
        totalRounds: 2,
        gameMode: 'teams',
        onChangeTotalRounds: async () => {},
        onChangeGameMode: async () => {},
        onStartGame: async () => {},
        onLeaveRoom: async () => {},
        sound: mockSound,
      }),
    );
    expect(lobbyOddTeamsHtml).toContain('2 equipos aleatorios (3 vs 2)');

    const lobbyHostHtml = renderToStaticMarkup(
      createElement(LobbyScreen, {
        code: 'KPLM',
        players: PREVIEW_TEAM_PLAYERS,
        currentPlayerId: 'p-sofia',
        hostId: 'p-sofia',
        isHost: true,
        canStartGame: true,
        totalRounds: 2,
        gameMode: 'teams',
        onChangeTotalRounds: async () => {},
        onChangeGameMode: async () => {},
        onStartGame: async () => {},
        onLeaveRoom: async () => {},
        sound: mockSound,
      }),
    );
    expect(lobbyHostHtml).toContain('Empezar partida');
    expect(lobbyHostHtml).toContain('2 equipos aleatorios');

    const lobbyGuestHtml = renderToStaticMarkup(
      createElement(LobbyScreen, {
        code: 'KPLM',
        players: PREVIEW_PLAYERS,
        currentPlayerId: 'p-sofia',
        hostId: 'p-martina',
        isHost: false,
        canStartGame: false,
        totalRounds: 3,
        gameMode: 'classic',
        onChangeTotalRounds: async () => {},
        onChangeGameMode: async () => {},
        onStartGame: async () => {},
        onLeaveRoom: async () => {},
        sound: mockSound,
      }),
    );
    expect(lobbyGuestHtml).toContain('Esperando a que el anfitrión');
    expect(lobbyGuestHtml).not.toContain('Equipos necesita al menos 4 jugadores');
  });

  it('renders SecretWordScreen, WaitingForWordScreen, TeamIntroScreen, DrawerCanvasScreen & GuesserScreen', () => {
    const secretWordHtml = renderToStaticMarkup(
      createElement(SecretWordScreen, {
        round: 2,
        totalRounds: 3,
        drawNumber: 2,
        initialWord: 'jirafa',
        usedWords: ['elefante'],
        onSubmitWord: () => {},
        onOpenRoomMenu: () => {},
        sound: mockSound,
      }),
    );
    expect(secretWordHtml).toContain('¡Te toca dibujar!');
    expect(secretWordHtml).toContain('6 letras');

    const waitingHtml = renderToStaticMarkup(
      createElement(WaitingForWordScreen, {
        round: 1,
        totalRounds: 3,
        drawerName: 'Martina',
        drawerColorIndex: 1,
        currentPlayerId: 'p-sofia',
        players: PREVIEW_PLAYERS.map((p, i) => ({
          player: p,
          colorIndex: i,
          score: i * 100,
          drawsCompleted: 0,
          isDrawer: i === 1,
          isNextUp: i === 2,
        })),
        onOpenRoomMenu: () => {},
        sound: mockSound,
      }),
    );
    expect(waitingHtml).toContain('Turno de Martina');

    const teamFixtures = buildPreviewTeamFixtures('blue', null, 'word_guessed');
    const teamIntroHtml = renderToStaticMarkup(
      createElement(TeamIntroScreen, {
        totalRounds: 3,
        blueMembers: teamFixtures.blueIntro,
        pinkMembers: teamFixtures.pinkIntro,
        currentPlayerId: 'p-sofia',
        secondsLeft: 4,
        onOpenRoomMenu: () => {},
        sound: mockSound,
      }),
    );
    expect(teamIntroHtml).toContain('¡Equipos listos!');
    expect(teamIntroHtml).toContain('Equipo Azul');
    expect(teamIntroHtml).toContain('Equipo Rosa');

    const drawerHtml = renderToStaticMarkup(
      createElement(DrawerCanvasScreen, {
        secretWord: 'JIRAFA',
        round: 1,
        totalRounds: 3,
        totalSeconds: 90,
        secondsLeft: 45,
        recentAttempts: ['caballo'],
        chat: PREVIEW_TEAM_GUESSES,
        locked: true,
        announcement: {
          kind: 'guessed',
          winnerName: 'Diego',
          isOwn: false,
          word: 'jirafa',
          winnerTeamId: 'blue',
          isOwnTeam: true,
        },
        teamId: 'blue',
        rivalTeamId: 'pink',
        rivalLiveStrokes: PREVIEW_RIVAL_STROKES,
        rivalPipCollapsed: false,
        onOpenRoomMenu: () => {},
        sound: mockSound,
      }),
    );
    expect(drawerHtml).toContain('JIRAFA');
    expect(drawerHtml).toContain('¡Tu equipo adivinó!');

    const guesserHtml = renderToStaticMarkup(
      createElement(GuesserScreen, {
        drawerName: 'Diego',
        drawerColorIndex: 2,
        round: 1,
        totalRounds: 3,
        secretWord: 'jirafa',
        totalSeconds: 90,
        secondsLeft: 30,
        liveStrokes: PREVIEW_RIVAL_STROKES,
        guesses: PREVIEW_GUESSES,
        revealedPositions: [2],
        previewKeyboardOpen: true,
        teamId: 'blue',
        rivalTeamId: 'pink',
        rivalLiveStrokes: PREVIEW_RIVAL_STROKES,
        rivalPipCollapsed: true,
        onOpenRoomMenu: () => {},
        sound: mockSound,
      }),
    );
    expect(guesserHtml).toContain('6 letras');
    expect(guesserHtml).toContain('¡casi!');
  });

  it('renders TurnSummaryScreen, ResultsScreen (all tie modes & teams), RejoiningScreen & all Overlays', () => {
    const teamFixtures = buildPreviewTeamFixtures('pink', 'primero', 'word_guessed');

    const summaryClassicHtml = renderToStaticMarkup(
      createElement(TurnSummaryScreen, {
        round: 2,
        totalRounds: 3,
        drawerName: 'Martina',
        reason: 'word_guessed',
        winnerName: 'Sofía',
        secretWord: 'JIRAFA',
        earnedPoints: PREVIEW_SUMMARY_EARNED,
        standings: PREVIEW_SUMMARY_STANDINGS,
        currentPlayerId: 'p-sofia',
        nextDrawerName: 'Diego',
        isFinalTurn: false,
        sound: mockSound,
      }),
    );
    expect(summaryClassicHtml).toContain('¡Sofía adivinó!');

    const summaryTeamsHtml = renderToStaticMarkup(
      createElement(TurnSummaryScreen, {
        round: 2,
        totalRounds: 3,
        drawerName: 'Martina',
        reason: 'word_guessed',
        winnerName: 'Sofía',
        secretWord: 'JIRAFA',
        earnedPoints: [],
        standings: teamFixtures.teamStandings,
        currentPlayerId: 'p-sofia',
        nextDrawerName: null,
        isFinalTurn: false,
        teamScores: teamFixtures.summaryScores,
        winnerTeamId: 'pink',
        winnerTeamPoints: 175,
        teams: teamFixtures.teamsMap,
        nextTeamDrawers: teamFixtures.nextTeamDrawers,
        currentTeamId: 'pink',
        sound: mockSound,
      }),
    );
    expect(summaryTeamsHtml).toContain('Marcador por equipos');

    for (const mode of ['primero', 'triple', 'segundo', 'tercero', 'cero'] as const) {
      const resultsHtml = renderToStaticMarkup(
        createElement(ResultsScreen, {
          totalRounds: 3,
          standings: PREVIEW_TIE_STANDINGS[mode],
          currentPlayerId: 'p-sofia',
          fastestGuesserLabel: 'Sofía · 4 s',
          fastestDrawingLabel: 'Martina · jirafa · 8 s',
          playAgainMode: 'restart',
          onPlayAgain: () => {},
          onLeaveRoom: () => {},
          sound: mockSound,
        }),
      );
      expect(resultsHtml).toContain('Jugar otra vez');
    }

    const twoPlayerResultsHtml = renderToStaticMarkup(
      createElement(ResultsScreen, {
        totalRounds: 3,
        standings: PREVIEW_STANDINGS.slice(0, 2),
        currentPlayerId: 'p-sofia',
        fastestGuesserLabel: 'Sofía · 4 s',
        fastestDrawingLabel: 'Martina · jirafa · 8 s',
        playAgainMode: 'restart',
        onPlayAgain: () => {},
        onLeaveRoom: () => {},
        sound: mockSound,
      }),
    );
    expect(twoPlayerResultsHtml).toContain('¡Ganó Sofía!');
    expect(twoPlayerResultsHtml).toContain('grid-cols-2 items-end');
    expect(twoPlayerResultsHtml).not.toContain('grid-cols-3 items-end');

    const teamResultsHtml = renderToStaticMarkup(
      createElement(ResultsScreen, {
        totalRounds: 3,
        standings: PREVIEW_STANDINGS,
        teamResults: teamFixtures.teamResults,
        currentPlayerId: 'p-sofia',
        fastestGuesserLabel: 'Sofía · 4 s',
        fastestDrawingLabel: 'Martina · jirafa · 8 s',
        playAgainMode: 'waiting',
        onPlayAgain: () => {},
        onLeaveRoom: () => {},
        sound: mockSound,
      }),
    );
    expect(teamResultsHtml).toContain('Empate entre Equipo Azul y Equipo Rosa');

    const rejoiningHtml = renderToStaticMarkup(
      createElement(RejoiningScreen, {
        round: 2,
        totalRounds: 3,
        mode: 'join',
        failed: true,
        onRetry: () => {},
        onLeaveRoom: () => {},
      }),
    );
    expect(rejoiningHtml).toContain('No pudimos sincronizar la partida');

    const overlaysHtml = renderToStaticMarkup(
      createElement(
        Fragment,
        null,
        createElement(ConnectionBanner, { visible: true }),
        createElement(ExitConfirmDialog, {
          status: 'confirm',
          context: 'game',
          onStay: () => {},
          onConfirmExit: () => {},
        }),
        createElement(RoomMenuSheet, {
          open: true,
          code: 'KPLM',
          onClose: () => {},
          onOpenHelp: () => {},
          onLeaveRoom: () => {},
        }),
        createElement(HowToPlaySheet, {
          open: true,
          onClose: () => {},
        }),
      ),
    );
    expect(overlaysHtml).toContain('Sin conexión');
    expect(overlaysHtml).toContain('¿Salir de Píntalo?');
    expect(overlaysHtml).toContain('Menú de sala');
    expect(overlaysHtml).toContain('Cómo se juega');
    expect(overlaysHtml).toContain('al menos 2 jugadores');
    expect(overlaysHtml).toContain('loading="lazy"');
    expect(overlaysHtml).toContain('decoding="async"');
  });
});
