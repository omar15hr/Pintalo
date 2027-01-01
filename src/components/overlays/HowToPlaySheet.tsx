import { useEffect, useRef } from 'react';
import { MIN_PLAYERS } from '../../lib/constants';
import { trapTabKey } from '../../lib/focusTrap';
import { lockBodyScroll } from '../../lib/scrollLock';
import adivinarImg from '../../assets/help/adivinar.webp';
import compartirImg from '../../assets/help/compartir.webp';
import dibujarImg from '../../assets/help/dibujar.webp';
import empezarImg from '../../assets/help/empezar.webp';
import palabraImg from '../../assets/help/palabra.webp';
import puntosImg from '../../assets/help/puntos.webp';
import unirseImg from '../../assets/help/unirse.webp';

interface HowToPlaySheetProps {
  open: boolean;
  onClose: () => void;
}

/** Captura real de la app, recortada a 390 px de ancho (la imagen va a 2x). */
interface HelpShot {
  src: string;
  height: number;
  alt: string;
  caption: string;
  /** Ocupa media fila, junto a la captura siguiente. */
  half?: boolean;
}

interface HelpSection {
  title: string;
  paragraphs: string[];
  shots?: HelpShot[];
}

const SHOT_WIDTH = 390;

const SECTIONS: HelpSection[] = [
  {
    title: '¿De qué va?',
    paragraphs: [
      'Por turnos, un jugador dibuja una palabra secreta y el resto intenta adivinarla escribiendo en el chat.',
    ],
  },
  {
    title: 'Si creas la sala (anfitrión)',
    paragraphs: [
      'Escribe tu nombre y pulsa "Crear sala nueva".',
      'Comparte el código de 4 letras o el enlace con tu grupo.',
      'En el lobby eliges cuántas veces dibuja cada jugador y el modo de juego.',
      `Pulsa "Empezar partida" cuando haya al menos ${MIN_PLAYERS} jugadores.`,
      'Si sales, otro jugador pasa a ser anfitrión.',
    ],
    shots: [
      {
        src: compartirImg,
        height: 191,
        alt: 'Sala de espera con el código KPLM y los botones Copiar y Compartir enlace',
        caption: 'Comparte el código o el enlace',
      },
      {
        src: empezarImg,
        height: 215,
        alt: 'Ajustes de la sala y botón Empezar partida',
        caption: 'Elige los ajustes y empieza',
      },
    ],
  },
  {
    title: 'Si te unes (invitado)',
    paragraphs: [
      'Escribe tu nombre y el código de 4 letras, o abre el enlace que te pasaron.',
      'Si la sala está en el lobby, espera a que el anfitrión inicie la partida. También puedes entrar con el código a una partida ya empezada.',
      'Solo se bloquea la entrada si la sala está llena (12 jugadores).',
    ],
    shots: [
      {
        src: unirseImg,
        height: 394,
        alt: 'Formulario para unirse con el nombre, el código de 4 letras y el botón Entrar a la sala',
        caption: 'Pon tu nombre y el código',
      },
    ],
  },
  {
    title: 'Cómo es un turno',
    paragraphs: [
      'El dibujante escribe en secreto la palabra que va a dibujar (o elige y renueva sugerencias variadas) y tiene 90 segundos para dibujarla.',
      'Los demás escriben sus intentos. El primero que adivina cierra el turno.',
      'Con el paso del tiempo se revelan algunas letras como pista.',
      'Si nadie acierta, el turno termina al acabarse el tiempo.',
      'Cada jugador dibuja una vez por ronda, tantas rondas como eligió el anfitrión. Cuando todos terminan sus turnos, se acaba la partida.',
    ],
    shots: [
      {
        src: palabraImg,
        height: 420,
        alt: 'Campo para escribir la palabra secreta, tres sugerencias y vista previa de las rayas que verán los demás',
        caption: 'Si te toca dibujar, escribe tu palabra',
      },
      {
        src: dibujarImg,
        height: 664,
        alt: 'Lienzo con una jirafa dibujada, los colores, los grosores y la goma',
        caption: 'Dibújala antes de que acabe el tiempo',
        half: true,
      },
      {
        src: adivinarImg,
        height: 664,
        alt: 'Dibujo de otro jugador con una letra de pista y el campo para escribir la respuesta',
        caption: 'Si no dibujas, escribe tu respuesta',
        half: true,
      },
    ],
  },
  {
    title: 'Puntos',
    paragraphs: [
      'Cuanto antes aciertes, más puntos ganas.',
      'El dibujante también gana más puntos cuanto más rápido adivinen su dibujo.',
      'Si te quedas muy cerca de la palabra, también sumas algunos puntos.',
      'Gana quien tenga más puntos al final.',
    ],
    shots: [
      {
        src: puntosImg,
        height: 423,
        alt: 'Podio final con los puntos de cada jugador',
        caption: 'El podio al final de la partida',
      },
    ],
  },
  {
    title: 'Modo por equipos',
    paragraphs: [
      'Cuando haya al menos 4 jugadores, el anfitrión puede activar «Equipos» en el lobby (si son impares, un equipo tendrá un jugador más).',
      'Al empezar, la sala se reparte al azar en Equipo Azul y Equipo Rosa. Ambos dibujantes reciben automáticamente la misma palabra secreta y dibujan en paralelo.',
      'Cada equipo juega sobre su propia pizarra (identificada con el borde de su color) y escribe en su chat separado. En la esquina de la pizarra puedes ver en vivo el dibujo del equipo rival y ocultarlo o volver a mostrarlo con un toque.',
      'El primer equipo en adivinar suma puntos por rapidez y cierra el turno para todos; después rotan los dos dibujantes. Si se acaba el tiempo, nadie suma y también cambian ambos dibujantes.',
    ],
  },
];

const TITLE_ID = 'how-to-play-title';

export function HowToPlaySheet({ open, onClose }: HowToPlaySheetProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const unlockScroll = lockBodyScroll();
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
        return;
      }

      if (event.key === 'Tab') {
        trapTabKey(event, dialogRef.current);
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      unlockScroll();
    };
  }, [open]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center">
      <div
        className="absolute inset-0 bg-ink/55"
        aria-hidden="true"
        onClick={onClose}
      />

      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        tabIndex={-1}
        className="relative flex max-h-[85dvh] w-full max-w-97.5 flex-col rounded-t-3xl border-2 border-b-0 border-ink bg-paper focus:outline-none"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-2 border-ink/15 px-5 pt-5 pb-3">
          <h2
            id={TITLE_ID}
            className="font-display text-[24px] font-bold leading-tight text-ink"
          >
            Cómo se juega
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Cerrar ayuda"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-paper text-[16px] font-bold text-ink transition hover:bg-sun focus:outline-none focus-visible:ring-2 focus-visible:ring-ink focus-visible:ring-offset-2"
          >
            ✕
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 pt-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]">
          {SECTIONS.map((section) => (
            <section key={section.title} className="mb-5 last:mb-0">
              <h3 className="font-display text-[18px] font-bold text-ink">
                {section.title}
              </h3>
              <div className="mt-1.5 space-y-1.5">
                {section.paragraphs.map((paragraph) => (
                  <p key={paragraph} className="text-[14.5px] leading-normal text-muted">
                    {paragraph}
                  </p>
                ))}
              </div>
              {section.shots && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  {section.shots.map((shot) => (
                    <figure key={shot.src} className={shot.half ? '' : 'col-span-2'}>
                      <img
                        src={shot.src}
                        alt={shot.alt}
                        width={SHOT_WIDTH}
                        height={shot.height}
                        loading="lazy"
                        decoding="async"
                        className="h-auto w-full rounded-2xl border-2 border-ink"
                      />
                      <figcaption className="mt-1.5 text-center text-[13px] font-semibold leading-snug text-ink">
                        {shot.caption}
                      </figcaption>
                    </figure>
                  ))}
                </div>
              )}
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
