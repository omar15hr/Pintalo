import { useEffect, useRef } from 'react';

interface HowToPlaySheetProps {
  open: boolean;
  onClose: () => void;
}

interface HelpSection {
  title: string;
  paragraphs: string[];
}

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
      'En el lobby eliges la duración del turno.',
      'Pulsa "Iniciar partida" cuando haya al menos 3 jugadores.',
      'Si sales, otro jugador pasa a ser anfitrión.',
    ],
  },
  {
    title: 'Si te unes (invitado)',
    paragraphs: [
      'Escribe tu nombre y el código de 4 letras, o abre el enlace que te pasaron.',
      'Espera en el lobby a que el anfitrión inicie la partida.',
      'No se puede entrar si la sala está llena (12 jugadores) o si la partida ya empezó, salvo que ya estuvieras jugando en ella.',
    ],
  },
  {
    title: 'Cómo es un turno',
    paragraphs: [
      'El dibujante escribe en secreto la palabra que va a dibujar y luego la dibuja.',
      'Los demás escriben sus intentos. El primero que adivina cierra el turno.',
      'Con el paso del tiempo se revelan algunas letras como pista.',
      'Si nadie acierta, el turno termina al acabarse el tiempo.',
      'Todos dibujan una vez por ronda y la partida tiene varias rondas.',
    ],
  },
  {
    title: 'Puntos',
    paragraphs: [
      'Cuanto antes aciertes, más puntos ganas.',
      'El dibujante también suma si adivinan su dibujo.',
      'Si te quedas muy cerca de la palabra, también sumas algunos puntos.',
      'Gana quien tenga más puntos al final.',
    ],
  },
];

const TITLE_ID = 'how-to-play-title';

export function HowToPlaySheet({ open, onClose }: HowToPlaySheetProps) {
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    closeButtonRef.current?.focus();

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', handleKeyDown);

    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.style.overflow = previousOverflow;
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
        role="dialog"
        aria-modal="true"
        aria-labelledby={TITLE_ID}
        className="relative flex max-h-[85dvh] w-full max-w-97.5 flex-col rounded-t-3xl border-2 border-b-0 border-ink bg-[#FFFDF8]"
      >
        <div className="flex shrink-0 items-center justify-between gap-3 border-b-[1.5px] border-track px-5 pt-5 pb-3">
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
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-white text-[16px] font-bold text-ink transition hover:bg-cream focus:outline-none focus-visible:ring-2 focus-visible:ring-coral focus-visible:ring-offset-2"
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
            </section>
          ))}
        </div>
      </div>
    </div>
  );
}
