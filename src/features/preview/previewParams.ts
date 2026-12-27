import type { Announcement } from '../../components/game/TurnAnnouncement';
import { getOpposingTeam } from '../../lib/teams';
import type { TeamId } from '../../types/room';

export type PreviewTieMode = 'primero' | 'triple' | 'segundo' | 'tercero' | 'cero';

const VALID_PREVIEW_SCREENS = new Set(['1', '2', '3', '4', '5', '6', '7', '8', '9', '10']);

export function getPreviewScreenFromUrl(): string | null {
  const screen = new URLSearchParams(window.location.search).get('preview');
  return screen && VALID_PREVIEW_SCREENS.has(screen) ? screen : null;
}

/** `&equipos=1`: vista previa en modo por equipos (SPEC 26). */
export function getPreviewTeamsEnabledFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('equipos') === '1';
}

/** `&equipo=azul|rosa`: equipo del jugador actual en vista previa por equipos (por defecto `azul`). */
export function getPreviewTeamIdFromUrl(): TeamId {
  return new URLSearchParams(window.location.search).get('equipo') === 'rosa' ? 'pink' : 'blue';
}

/** `&anuncio=acierto|rival|tiempo`: tarjeta de fin de turno en las vistas previas 4 y 5. */
export function getPreviewAnnouncementFromUrl(
  teamsEnabled: boolean,
  teamId: TeamId,
): Announcement | null {
  const kind = new URLSearchParams(window.location.search).get('anuncio');
  if (kind === 'acierto') {
    return teamsEnabled
      ? {
          kind: 'guessed',
          winnerName: 'Diego',
          isOwn: false,
          word: 'jirafa',
          winnerTeamId: teamId,
          isOwnTeam: true,
        }
      : { kind: 'guessed', winnerName: 'Diego', isOwn: false, word: 'jirafa' };
  }
  if (kind === 'rival' && teamsEnabled) {
    return {
      kind: 'guessed',
      winnerName: 'Tomás',
      isOwn: false,
      word: 'jirafa',
      winnerTeamId: getOpposingTeam(teamId),
      isOwnTeam: false,
    };
  }
  if (kind === 'tiempo') return { kind: 'time_up', word: 'jirafa' };
  return null;
}

/** `&teclado=1`: vista previa 5 como si el teclado del móvil estuviera abierto (SPEC 13). */
export function getPreviewKeyboardOpenFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('teclado') === '1';
}

/** `&salir=1`: diálogo de confirmación al salir abierto sobre la vista previa (SPEC 15). */
export function getPreviewExitDialogFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('salir') === '1';
}

/** `&red=1`: aviso de conexión perdida sobre cualquier pantalla de vista previa (SPEC 17). */
export function getPreviewConnectionLostFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('red') === '1';
}

/** `&estado=error`: estado de fallo en la vista previa 8 (`RejoiningScreen`, SPEC 17). */
export function getPreviewRejoinFailedFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('estado') === 'error';
}

/** `&invitado=1`: vista previa 2 (`LobbyScreen`) como invitado en solo lectura (SPEC 18). */
export function getPreviewGuestFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('invitado') === '1';
}

/** `&menu=1`: menú de sala abierto sobre las pantallas de partida en vista previa (SPEC 19). */
export function getPreviewMenuOpenFromUrl(): boolean {
  return new URLSearchParams(window.location.search).get('menu') === '1';
}

/** `&empate=primero|triple|segundo|tercero|cero`: escenarios de empate en `?preview=6` (SPEC 23). */
export function getPreviewTieModeFromUrl(): PreviewTieMode | null {
  const value = new URLSearchParams(window.location.search).get('empate');
  if (
    value === 'primero' ||
    value === 'triple' ||
    value === 'segundo' ||
    value === 'tercero' ||
    value === 'cero'
  ) {
    return value;
  }
  return null;
}

/** `&motivo=acierto|tiempo`: motivo del fin de turno en `?preview=9` (`TurnSummaryScreen`, SPEC 23). */
export function getPreviewSummaryReasonFromUrl(): 'word_guessed' | 'time_up' {
  return new URLSearchParams(window.location.search).get('motivo') === 'tiempo'
    ? 'time_up'
    : 'word_guessed';
}
