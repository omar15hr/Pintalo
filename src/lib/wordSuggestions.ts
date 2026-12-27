import type { WordCategory } from '../types/room';
import { DEFAULT_WORD_CATEGORY } from './constants';
import { toWordKey } from './text';

export interface WordCategoryOption {
  id: WordCategory;
  label: string;
}

export const WORD_CATEGORY_OPTIONS: readonly WordCategoryOption[] = [
  { id: 'variado', label: 'Variado' },
  { id: 'divertidas', label: 'Divertidas' },
  { id: 'animales', label: 'Animales' },
  { id: 'comida', label: 'Comida' },
  { id: 'objetos', label: 'Objetos y casa' },
  { id: 'personajes', label: 'Personajes y acciones' },
];

type ConcreteWordCategory = Exclude<WordCategory, 'variado'>;

/**
 * Palabras cómicas de dificultad media (conserva íntegras las 60 originales).
 * Cada entrada cumple las reglas de SecretWordScreen: 3–20 letras, máximo 2 palabras,
 * solo letras españolas, sin números ni símbolos.
 */
const FUNNY_WORDS: readonly string[] = [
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

const ANIMAL_WORDS: readonly string[] = [
  'Jirafa',
  'Elefante',
  'Pingüino',
  'Pulpo',
  'Tiburón',
  'Cocodrilo',
  'Canguro',
  'Koala',
  'Delfín',
  'Ballena',
  'Tortuga',
  'Mariposa',
  'Caracol',
  'Erizo',
  'Flamenco',
  'Camello',
  'Cebra',
  'Rinoceronte',
  'Gorila',
  'Panda',
  'Murciélago',
  'Búho',
  'Tucán',
  'Loro',
  'Cisne',
  'Rana',
  'Cangrejo',
  'Langosta',
  'Medusa',
  'Pez espada',
  'Oso polar',
  'León marino',
  'Pez globo',
  'Abeja',
  'Hormiga',
  'Araña',
  'Escorpión',
  'Mariquita',
  'Grillo',
  'Serpiente',
  'Camaleón',
  'Iguana',
  'Zorro',
  'Lobo',
  'Ciervo',
  'Ardilla',
  'Castor',
  'Mapache',
  'Nutria',
  'Foca',
  'Morsa',
  'Gallo',
  'Cerdo',
  'Oveja',
  'Vaca',
];

const FOOD_WORDS: readonly string[] = [
  'Pizza',
  'Hamburguesa',
  'Helado',
  'Sandía',
  'Plátano',
  'Piña',
  'Fresa',
  'Cereza',
  'Uvas',
  'Manzana',
  'Naranja',
  'Limón',
  'Coco',
  'Pera',
  'Zanahoria',
  'Brócoli',
  'Maíz',
  'Tomate',
  'Champiñón',
  'Berenjena',
  'Calabaza',
  'Pimiento',
  'Queso',
  'Huevo frito',
  'Perrito caliente',
  'Patatas fritas',
  'Palomitas',
  'Galleta',
  'Magdalena',
  'Rosquilla',
  'Pastel',
  'Flan',
  'Churro',
  'Empanada',
  'Taco',
  'Sushi',
  'Ramen',
  'Paella',
  'Tortilla',
  'Sándwich',
  'Tostada',
  'Panqueque',
  'Gofre',
  'Chocolate',
  'Caramelo',
  'Piruleta',
  'Miel',
  'Café',
  'Batido',
  'Leche',
  'Sopa',
  'Ensalada',
  'Pollo asado',
  'Jamón',
  'Nachos',
];

const OBJECT_WORDS: readonly string[] = [
  'Paraguas',
  'Despertador',
  'Lámpara',
  'Sillón',
  'Espejo',
  'Tijeras',
  'Llave',
  'Candado',
  'Mochila',
  'Maleta',
  'Gafas',
  'Sombrero',
  'Corona',
  'Anillo',
  'Caja fuerte',
  'Botella',
  'Taza',
  'Tetera',
  'Sartén',
  'Olla',
  'Tenedor',
  'Cuchara',
  'Cuchillo',
  'Escoba',
  'Aspiradora',
  'Lavadora',
  'Nevera',
  'Microondas',
  'Tostadora',
  'Plancha',
  'Ventilador',
  'Televisor',
  'Teléfono',
  'Cámara',
  'Linterna',
  'Vela',
  'Bombilla',
  'Martillo',
  'Serrucho',
  'Escalera',
  'Regadera',
  'Maceta',
  'Almohada',
  'Cama',
  'Bañera',
  'Ducha',
  'Cepillo',
  'Peine',
  'Jabón',
  'Papel higiénico',
  'Guitarra',
  'Tambor',
  'Libro',
  'Imán',
  'Silla',
];

const CHARACTER_ACTION_WORDS: readonly string[] = [
  'Astronauta',
  'Bombero',
  'Policía',
  'Médico',
  'Cocinero',
  'Mago',
  'Rey',
  'Reina',
  'Princesa',
  'Caballero',
  'Vikingo',
  'Vaquero',
  'Detective',
  'Robot',
  'Dragón',
  'Ángel',
  'Diablo',
  'Superhéroe',
  'Bailarina',
  'Cantante',
  'Pintor',
  'Fotógrafo',
  'Pescador',
  'Marinero',
  'Piloto',
  'Cartero',
  'Panadero',
  'Científico',
  'Papá Noel',
  'Hombre lobo',
  'Nadar',
  'Volar',
  'Saltar',
  'Correr',
  'Dormir',
  'Patinar',
  'Esquiar',
  'Surfear',
  'Escalar',
  'Bucear',
  'Llorar',
  'Reír',
  'Aplaudir',
  'Abrazar',
  'Barrer',
  'Cavar',
  'Remar',
  'Boxear',
  'Meditar',
  'Bostezar',
  'Soplar',
  'Patear',
  'Tejer',
  'Acampar',
  'Malabarista',
];

const WORD_PACKS: Record<ConcreteWordCategory, readonly string[]> = {
  divertidas: FUNNY_WORDS,
  animales: ANIMAL_WORDS,
  comida: FOOD_WORDS,
  objetos: OBJECT_WORDS,
  personajes: CHARACTER_ACTION_WORDS,
};

const ALL_WORDS: readonly string[] = [
  ...FUNNY_WORDS,
  ...ANIMAL_WORDS,
  ...FOOD_WORDS,
  ...OBJECT_WORDS,
  ...CHARACTER_ACTION_WORDS,
];

const WORD_CATEGORY_SET: ReadonlySet<string> = new Set(
  WORD_CATEGORY_OPTIONS.map((option) => option.id),
);

export function isWordCategory(raw: unknown): raw is WordCategory {
  return typeof raw === 'string' && WORD_CATEGORY_SET.has(raw);
}

export function normalizeWordCategory(raw?: unknown): WordCategory {
  return isWordCategory(raw) ? raw : DEFAULT_WORD_CATEGORY;
}

export function getWordCategoryLabel(category: WordCategory): string {
  const match = WORD_CATEGORY_OPTIONS.find((option) => option.id === category);
  return match ? match.label : WORD_CATEGORY_OPTIONS[0].label;
}

export interface DrawWordSuggestionsOptions {
  category?: WordCategory;
  count?: number;
  excludeWords?: readonly string[];
  avoidWords?: readonly string[];
}

const decks: Partial<Record<WordCategory, string[]>> = {};

function getPoolForCategory(category: WordCategory): readonly string[] {
  return category === 'variado' ? ALL_WORDS : WORD_PACKS[category];
}

function shuffle(words: readonly string[]): string[] {
  const result = [...words];
  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/**
 * Reparte sugerencias desde la baraja mezclada de la temática activa,
 * excluyendo palabras ya jugadas (`excludeWords`) y evitando repetir las
 * sugerencias visibles actualmente (`avoidWords`).
 */
export function drawWordSuggestions(options: DrawWordSuggestionsOptions = {}): string[] {
  const category = normalizeWordCategory(options.category);
  const count = Math.max(0, options.count ?? 3);
  if (count === 0) return [];

  const pool = getPoolForCategory(category);
  const excludedKeys = new Set(
    (options.excludeWords ?? []).map(toWordKey).filter((key) => key.length > 0),
  );
  const avoidKeys = new Set(
    (options.avoidWords ?? []).map(toWordKey).filter((key) => key.length > 0),
  );

  const picked: string[] = [];
  const pickedKeys = new Set<string>();

  const takeFromDeck = (deck: string[], blockedKeys: ReadonlySet<string>): string[] => {
    const remaining: string[] = [];
    for (const word of deck) {
      const key = toWordKey(word);
      if (
        picked.length < count &&
        !pickedKeys.has(key) &&
        !excludedKeys.has(key) &&
        !blockedKeys.has(key)
      ) {
        picked.push(word);
        pickedKeys.add(key);
      } else {
        remaining.push(word);
      }
    }
    return remaining;
  };

  let deck = decks[category] ?? [];
  deck = takeFromDeck(deck, avoidKeys);

  if (picked.length < count) {
    const unplayed = pool.filter((word) => {
      const key = toWordKey(word);
      return !excludedKeys.has(key) && !pickedKeys.has(key);
    });
    deck = takeFromDeck(shuffle(unplayed), avoidKeys);
  }

  decks[category] = deck;

  if (picked.length < count) {
    const unplayedRest = shuffle(
      pool.filter((word) => {
        const key = toWordKey(word);
        return !excludedKeys.has(key) && !pickedKeys.has(key);
      }),
    );
    for (const word of unplayedRest) {
      if (picked.length >= count) break;
      const key = toWordKey(word);
      if (pickedKeys.has(key)) continue;
      picked.push(word);
      pickedKeys.add(key);
    }
  }

  if (picked.length < count) {
    const nonAvoidFallback = shuffle(
      pool.filter((word) => {
        const key = toWordKey(word);
        return !pickedKeys.has(key) && !avoidKeys.has(key);
      }),
    );
    for (const word of nonAvoidFallback) {
      if (picked.length >= count) break;
      const key = toWordKey(word);
      if (pickedKeys.has(key)) continue;
      picked.push(word);
      pickedKeys.add(key);
    }
  }

  if (picked.length < count) {
    const anyFallback = shuffle(pool.filter((word) => !pickedKeys.has(toWordKey(word))));
    for (const word of anyFallback) {
      if (picked.length >= count) break;
      const key = toWordKey(word);
      if (pickedKeys.has(key)) continue;
      picked.push(word);
      pickedKeys.add(key);
    }
  }

  return picked;
}

/**
 * Elige automáticamente una palabra del diccionario (respetando la temática activa)
 * evitando las palabras ya jugadas en la partida (`excludeWords`, normalizadas con
 * `toWordKey` / `normalizeWord`), reciclando la baraja solo si se agota el catálogo.
 */
export function drawTeamWord(
  excludeWords?: readonly string[],
  category?: WordCategory,
): string {
  const avoidLast =
    excludeWords && excludeWords.length > 0
      ? [excludeWords[excludeWords.length - 1]]
      : undefined;
  const picked = drawWordSuggestions({
    category,
    count: 1,
    excludeWords,
    avoidWords: avoidLast,
  });
  return picked[0] ?? ALL_WORDS[0];
}
