const WORD_BANK = {
  Ciencia: ['ATOMO', 'CELULA', 'COMETA', 'COSMOS', 'ENERGIA', 'FOTON', 'GENOMA', 'GRAVEDAD', 'ISOTOPO', 'NEUTRON', 'ORBITA', 'PLASMA', 'QUASAR'],
  Geografia: ['ANDES', 'ATACAMA', 'BAHIA', 'CANYON', 'DELTA', 'ESTEPA', 'FIORDO', 'GLACIAR', 'ISTMO', 'LAGUNA', 'MESETA', 'OASIS', 'PAMPA', 'VOLCAN'],
  Cultura: ['ADAGIO', 'BOCETO', 'CRONICA', 'ENSAYO', 'FABULA', 'FRESCO', 'LIENZO', 'METRICA', 'ODA', 'OPERA', 'RETABLO', 'SONETO', 'TELON'],
  Tecnologia: ['ALGORITMO', 'ANALOGO', 'BUFFER', 'CACHE', 'CIRCUITO', 'CODIGO', 'COMPILAR', 'DATO', 'FIBRA', 'KERNEL', 'LATENCIA', 'NODO', 'PIXEL', 'SERVIDOR']
};

const FALLBACK_CLUES = {
  ATOMO: 'Unidad mínima de materia con propiedades químicas',
  CELULA: 'Unidad básica estructural de los seres vivos',
  COMETA: 'Cuerpo celeste helado con cola luminosa al acercarse al Sol',
  COSMOS: 'El universo concebido como un todo ordenado',
  ENERGIA: 'Capacidad de un sistema para realizar trabajo',
  FOTON: 'Partícula elementaria portadora de luz',
  GENOMA: 'Conjunto completo de material genético de un organismo',
  GRAVEDAD: 'Fuerza de atracción entre masas',
  ORBITA: 'Trayectoria curva de un cuerpo alrededor de otro',
  PLASMA: 'Cuarto estado de la materia con partículas ionizadas',
  ANDES: 'Gran cordillera a lo largo de la costa oeste de Sudamérica',
  BAHIA: 'Entrada de mar en la costa de extensión considerable',
  DELTA: 'Terreno triangular formado en la desembocadura de un río',
  FIORDO: 'Golfo estrecho y profundo rodeado de escarpadas paredes',
  GLACIAR: 'Masa gruesa de hielo originada en la superficie terrestre',
  ISTMO: 'Franja estrecha de tierra que une dos territorios mayores',
  OASIS: 'Lugar con vegetación y agua en medio del desierto',
  PAMPA: 'Extensa llanura fértil de Sudamérica',
  VOLCAN: 'Abertura en la corteza terrestre por donde emerge magma',
  BOCETO: 'Esquema o proyecto preliminar de una obra',
  CRONICA: 'Narración histórica o periodística en orden cronológico',
  ENSAYO: 'Texto en prosa que analiza e interpreta un tema',
  FABULA: 'Relato breve, a menudo con animales, que deja una moraleja',
  LIENZO: 'Tela preparada para pintar sobre ella',
  SONETO: 'Composición poética de catorce versos endecasílabos',
  CODIGO: 'Conjunto de instrucciones que ejecuta una computadora',
  CIRCUITO: 'Trayectoria cerrada por donde circula corriente eléctrica',
  FIBRA: 'Filamento utilizado en redes ópticas de alta velocidad',
  NODO: 'Punto de conexión o intersección en una red',
  PIXEL: 'Unidad mínima homogénea de color en una pantalla'
};

function cleanSpanishWord(raw) {
  return String(raw || '')
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^A-ZÑ]/g, '');
}

function shuffleArray(arr) {
  const copy = [...arr];
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

// Intenta obtener una definición corta gratuita (sin API key) con timeout estricto
async function fetchFreeDefinition(word) {
  if (FALLBACK_CLUES[word]) return FALLBACK_CLUES[word];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1800);
  try {
    const url = `https://es.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(word.toLowerCase())}`;
    const res = await fetch(url, { signal: controller.signal });
    if (!res.ok) return null;
    const data = await res.json();
    if (data && typeof data.extract === 'string' && data.extract.trim()) {
      const firstSentence = data.extract.split('. ')[0].trim();
      return firstSentence.length > 110 ? `${firstSentence.slice(0, 107)}...` : firstSentence;
    }
    return null;
  } catch (_) {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

// 1. SUDOKU 9x9 (100% local, sin internet)
function generateSudoku(difficulty = 'medio') {
  const base = [
    [5, 3, 4, 6, 7, 8, 9, 1, 2],
    [6, 7, 2, 1, 9, 5, 3, 4, 8],
    [1, 9, 8, 3, 4, 2, 5, 6, 7],
    [8, 5, 9, 7, 6, 1, 4, 2, 3],
    [4, 2, 6, 8, 5, 3, 7, 9, 1],
    [7, 1, 3, 9, 2, 4, 8, 5, 6],
    [9, 6, 1, 5, 3, 7, 2, 8, 4],
    [2, 8, 7, 4, 1, 9, 6, 3, 5],
    [3, 4, 5, 2, 8, 6, 1, 7, 9]
  ];

  // Permutar dígitos 1..9
  const digits = shuffleArray([1, 2, 3, 4, 5, 6, 7, 8, 9]);
  const mapDigit = (n) => digits[n - 1];

  let board = base.map(row => row.map(mapDigit));

  // Permutar filas dentro de cada banda de 3 y columnas dentro de cada franja de 3
  const bandOrder = shuffleArray([0, 1, 2]);
  const rowOrder = [];
  for (const b of bandOrder) {
    rowOrder.push(...shuffleArray([0, 1, 2]).map(r => b * 3 + r));
  }
  board = rowOrder.map(r => board[r]);

  const colBandOrder = shuffleArray([0, 1, 2]);
  const colOrder = [];
  for (const b of colBandOrder) {
    colOrder.push(...shuffleArray([0, 1, 2]).map(c => b * 3 + c));
  }
  board = board.map(row => colOrder.map(c => row[c]));

  // Transponer aleatoriamente la mitad de las veces
  if (Math.random() > 0.5) {
    board = board[0].map((_, cIdx) => board.map(row => row[cIdx]));
  }

  const cluesToKeep = difficulty === 'facil' ? 42 : difficulty === 'dificil' ? 28 : 34;
  const cellsToRemove = 81 - cluesToKeep;
  const puzzle = board.map(row => [...row]);

  const positions = shuffleArray(
    Array.from({ length: 81 }, (_, idx) => [Math.floor(idx / 9), idx % 9])
  );

  for (let i = 0; i < cellsToRemove; i++) {
    const [r, c] = positions[i];
    puzzle[r][c] = 0;
  }

  return {
    type: 'sudoku',
    title: 'SUDOKU DIARIO',
    theme: `Dificultad: ${difficulty}`,
    size: 9,
    puzzle,
    solution: board
  };
}

// 2. SOPA DE LETRAS (banco local + rotación aleatoria)
function generateWordsearch(size = 6) {
  const themes = Object.keys(WORD_BANK);
  const theme = themes[Math.floor(Math.random() * themes.length)];
  const candidates = shuffleArray(WORD_BANK[theme])
    .map(cleanSpanishWord)
    .filter(w => w.length >= 4 && w.length <= size)
    .slice(0, 4);

  const letters = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
  ];

  const placedWords = [];

  for (const word of candidates) {
    let placed = false;
    for (let attempt = 0; attempt < 90 && !placed; attempt++) {
      const [dr, dc] = directions[Math.floor(Math.random() * directions.length)];
      const maxRow = dr === 1 ? size - word.length : size - 1;
      const maxCol = dc === 1 ? size - word.length : size - 1;
      if (maxRow < 0 || maxCol < 0) continue;

      const startRow = Math.floor(Math.random() * (maxRow + 1));
      const startCol = Math.floor(Math.random() * (maxCol + 1));

      let canPlace = true;
      for (let i = 0; i < word.length; i++) {
        const r = startRow + dr * i;
        const c = startCol + dc * i;
        if (grid[r][c] !== null && grid[r][c] !== word[i]) {
          canPlace = false;
          break;
        }
      }

      if (canPlace) {
        const coords = [];
        for (let i = 0; i < word.length; i++) {
          const r = startRow + dr * i;
          const c = startCol + dc * i;
          grid[r][c] = word[i];
          coords.push([r, c]);
        }
        placedWords.push({ word, coords });
        placed = true;
      }
    }
  }

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (!grid[r][c]) {
        grid[r][c] = letters[Math.floor(Math.random() * letters.length)];
      }
    }
  }

  return {
    type: 'wordsearch',
    title: 'SOPA DE LETRAS',
    theme,
    gridSize: size,
    grid,
    words: placedWords.map(p => p.word),
    solutionCoords: placedWords
  };
}

// 3. MINI CRUCIGRAMA (cruce geométrico real + pistas locales/Wikipedia sin IA)
async function generateCrossword(size = 6) {
  const allWords = shuffleArray(
    Object.values(WORD_BANK).flat().map(cleanSpanishWord).filter(w => w.length >= 4 && w.length <= size)
  );

  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const placed = [];
  let numCounter = 1;

  // Colocar primera palabra horizontal en el centro
  const first = allWords.find(w => w.length <= size - 1) || 'ATOMO';
  const startR = Math.floor(size / 2);
  const startC = Math.max(0, Math.floor((size - first.length) / 2));

  for (let i = 0; i < first.length; i++) {
    grid[startR][startC + i] = first[i];
  }
  placed.push({
    word: first,
    row: startR,
    col: startC,
    direction: 'across',
    number: numCounter++
  });

  // Intentar cruzar palabras verticales y horizontales compatibles
  for (const candidate of allWords) {
    if (candidate === first || placed.length >= 5) continue;
    let added = false;

    for (const existing of placed) {
      if (added) break;
      const nextDir = existing.direction === 'across' ? 'down' : 'across';

      for (let i = 0; i < existing.word.length && !added; i++) {
        const ch = existing.word[i];
        const crossR = existing.direction === 'across' ? existing.row : existing.row + i;
        const crossC = existing.direction === 'across' ? existing.col + i : existing.col;

        for (let j = 0; j < candidate.length && !added; j++) {
          if (candidate[j] !== ch) continue;

          const r0 = nextDir === 'across' ? crossR : crossR - j;
          const c0 = nextDir === 'across' ? crossC - j : crossC;

          if (r0 < 0 || c0 < 0) continue;
          const endR = nextDir === 'across' ? r0 : r0 + candidate.length - 1;
          const endC = nextDir === 'across' ? c0 + candidate.length - 1 : c0;
          if (endR >= size || endC >= size) continue;

          // Verificar colisiones y adyacencias laterales para no fusionar palabras distintas
          let ok = true;
          for (let k = 0; k < candidate.length; k++) {
            const rr = nextDir === 'across' ? r0 : r0 + k;
            const cc = nextDir === 'across' ? c0 + k : c0;
            const existingCell = grid[rr][cc];
            if (existingCell && existingCell !== candidate[k]) {
              ok = false;
              break;
            }
            if (!existingCell) {
              const adj1 = nextDir === 'across' ? grid[rr - 1]?.[cc] : grid[rr]?.[cc - 1];
              const adj2 = nextDir === 'across' ? grid[rr + 1]?.[cc] : grid[rr]?.[cc + 1];
              if (adj1 || adj2) {
                ok = false;
                break;
              }
            }
          }

          if (ok) {
            for (let k = 0; k < candidate.length; k++) {
              const rr = nextDir === 'across' ? r0 : r0 + k;
              const cc = nextDir === 'across' ? c0 + k : c0;
              grid[rr][cc] = candidate[k];
            }
            placed.push({
              word: candidate,
              row: r0,
              col: c0,
              direction: nextDir,
              number: numCounter++
            });
            added = true;
          }
        }
      }
    }
  }

  for (const item of placed) {
    const clue = await fetchFreeDefinition(item.word);
    item.clue = clue || `Palabra de ${item.word.length} letras relacionada con ${item.word[0]}...`;
  }

  return {
    type: 'crossword',
    title: 'MINI CRUCIGRAMA',
    theme: 'Léxico y cultura',
    gridSize: size,
    words: placed
  };
}

async function generateChallengeByType(type) {
  if (type === 'sudoku') return generateSudoku('medio');
  if (type === 'wordsearch') return generateWordsearch(6);
  return generateCrossword(6);
}

function getDefaultChallengeTypeForToday() {
  const day = new Date().getDay(); // 0=Dom, 1=Lun, 2=Mar, 3=Mié, 4=Jue, 5=Vie, 6=Sáb
  if (day === 1 || day === 4) return 'sudoku';
  if (day === 2 || day === 5) return 'wordsearch';
  return 'crossword';
}

module.exports = {
  generateSudoku,
  generateWordsearch,
  generateCrossword,
  generateChallengeByType,
  getDefaultChallengeTypeForToday
};
