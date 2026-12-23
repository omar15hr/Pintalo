/**
 * Palabras cómicas de dificultad media para quien no quiere pensar una.
 * Siempre de una sola palabra, de 3 a 20 letras, sin números ni símbolos.
 */
const FUNNY_WORDS = [
  'Suegra',
  'Chancla',
  'Calzoncillos',
  'Inodoro',
  'Pedo',
  'Moco',
  'Eructo',
  'Estornudo',
  'Cosquillas',
  'Ronquido',
  'Bigote',
  'Peluca',
  'Calvo',
  'Dentadura',
  'Sobaco',
  'Ombligo',
  'Papada',
  'Verruga',
  'Juanete',
  'Pulgas',
  'Momia',
  'Vampiro',
  'Zombi',
  'Fantasma',
  'Bruja',
  'Payaso',
  'Pirata',
  'Sirena',
  'Unicornio',
  'Extraterrestre',
  'Luchador',
  'Ninja',
  'Mimo',
  'Niñera',
  'Dentista',
  'Peluquero',
  'Borracho',
  'Chismosa',
  'Dormilón',
  'Forzudo',
  'Mofeta',
  'Avestruz',
  'Ornitorrinco',
  'Pavo',
  'Llama',
  'Perezoso',
  'Hipopótamo',
  'Salchicha',
  'Albóndiga',
  'Espagueti',
  'Cebolla',
  'Aguacate',
  'Chicle',
  'Supositorio',
  'Desatascador',
  'Pañal',
  'Faja',
  'Tanga',
  'Espantapájaros',
  'Resbalón',
];

let deck: string[] = [];

function shuffle(words: readonly string[]): string[] {
  const result = [...words];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Reparte de una baraja mezclada para no repetir palabras hasta agotarla. */
export function drawWordSuggestions(count = 3): string[] {
  if (deck.length < count) deck = shuffle(FUNNY_WORDS);
  return deck.splice(0, count);
}
