async function loadEdition() {
  const res = await fetch('/api/edition');
  if (res.redirected) {
    window.location.href = res.url;
    return;
  }
  const data = await res.json();
  if (!res.ok) {
    document.getElementById('loading').textContent = `Error al cargar el diario: ${data.error}`;
    return;
  }
  renderNewspaper(data);
}

function renderNewspaper(data) {
  document.getElementById('loading').classList.add('hidden');
  document.getElementById('newspaper').classList.remove('hidden');

  document.getElementById('edition-date').textContent = data.dateFormatted || '';
  if (data.weather) {
    document.getElementById('edition-weather').textContent =
      `${data.weather.city}: ${data.weather.min}°C / ${data.weather.max}°C`;
  }

  document.getElementById('main-headline').textContent = data.headline;
  document.getElementById('main-subheadline').textContent = data.subheadline;
  document.getElementById('editorial-note').textContent = data.editorialNote;

  // Agenda (Hoy + próximos 7 días)
  const agendaEl = document.getElementById('agenda-list');
  agendaEl.innerHTML = (data.agenda || []).map(item => `
    <li>
      <span class="badge" style="${item.isToday ? 'background:#B91C1C;' : ''}">${item.day || 'Hoy'}</span>
      <span class="agenda-time">${item.time}</span> ${item.title}
    </li>
  `).join('') || '<li>Sin eventos programados para los próximos 7 días.</li>';

  // Correos de la semana
  const inboxEl = document.getElementById('inbox-list');
  inboxEl.innerHTML = (data.inboxSummary || []).map(mail => `
    <div class="inbox-item">
      <span class="badge">${mail.account || 'Mail'}</span> <strong>${mail.sender}</strong>
      <div>${mail.summary}</div>
    </div>
  `).join('') || '<p>Sin novedades relevantes esta semana.</p>';

  // Noticias
  const articlesEl = document.getElementById('articles-list');
  articlesEl.innerHTML = (data.articles || []).map(art => `
    <article class="article">
      <h4>${art.title}</h4>
      <p>${art.body}</p>
      <a href="${art.link}" target="_blank" rel="noopener noreferrer">Leer en ${art.source} →</a>
    </article>
  `).join('');

  const challengeData = data.challenge || (data.crossword ? { ...data.crossword, type: 'crossword', title: 'MINI CRUCIGRAMA' } : null);
  if (challengeData) {
    renderChallenge(challengeData);
  }
}

async function callReroll(payload) {
  const res = await fetch('/api/challenge/reroll', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });
  const data = await res.json();
  if (res.ok && data.challenge) {
    renderChallenge(data.challenge);
  }
}

function ensureChallengeControls() {
  const themeEl = document.getElementById('cw-theme');
  let controls = document.getElementById('challenge-controls');
  if (!controls) {
    controls = document.createElement('div');
    controls.id = 'challenge-controls';
    controls.style.display = 'flex';
    controls.style.flexWrap = 'wrap';
    controls.style.gap = '6px';
    controls.style.marginBottom = '10px';
    themeEl.insertAdjacentElement('afterend', controls);
  }

  controls.innerHTML = `
    <button type="button" id="btn-reroll-game" class="btn-newspaper" style="background:transparent; color:#1C1917; border:1px solid #1C1917;">🎲 Otro juego</button>
    <select id="sel-game-type" style="border:1px solid #1C1917; background:#F9F6F0; color:#1C1917; padding:6px 8px; font-family:inherit; font-size:12px;">
      <option value="random">Rotar</option>
      <option value="wordsearch">Sopa de letras</option>
      <option value="sudoku">Sudoku</option>
      <option value="wordle">Wordle</option>
      <option value="pips">Pips</option>
      <option value="crossword">Crucigrama</option>
    </select>
  `;

  const rerollBtn = document.getElementById('btn-reroll-game');
  const typeSel = document.getElementById('sel-game-type');

  rerollBtn.onclick = async () => {
    rerollBtn.disabled = true;
    rerollBtn.textContent = 'Cambiando...';
    try {
      await callReroll({ type: typeSel.value });
    } finally {
      rerollBtn.disabled = false;
      rerollBtn.textContent = '🎲 Otro juego';
    }
  };
}

function renderChallenge(ch) {
  const box = document.querySelector('.crossword-box');
  const titleEl = box.querySelector('.section-title');
  titleEl.textContent = ch.title || 'RETO DEL DÍA';

  document.getElementById('cw-theme').textContent = ch.theme ? `Tema: ${ch.theme}` : '';
  ensureChallengeControls();

  const typeSel = document.getElementById('sel-game-type');
  if (ch.type && Array.from(typeSel.options).some(o => o.value === ch.type)) {
    typeSel.value = ch.type;
  }

  const gridEl = document.getElementById('cw-grid');
  const cluesContainer = box.querySelector('.cw-clues');
  const checkBtn = document.getElementById('btn-check-cw');
  const statusEl = document.getElementById('cw-status');

  statusEl.textContent = '';
  gridEl.innerHTML = '';

  // 1. SUDOKU con selector de dificultad
  if (ch.type === 'sudoku') {
    gridEl.style.display = 'grid';
    checkBtn.style.display = 'block';
    checkBtn.textContent = 'Comprobar Sudoku';
    gridEl.style.gridTemplateColumns = 'repeat(9, 1fr)';
    gridEl.style.maxWidth = '288px';

    const currentDiff = ch.difficulty || 'medio';
    cluesContainer.innerHTML = `
      <div style="display:flex; align-items:center; gap:6px; margin-bottom:8px;">
        <span style="font-size:12px; font-weight:600;">Dificultad:</span>
        <select id="sel-sudoku-diff" style="border:1px solid #1C1917; background:#FFF; color:#1C1917; padding:4px 6px; font-size:12px;">
          <option value="facil" ${currentDiff === 'facil' ? 'selected' : ''}>Fácil</option>
          <option value="medio" ${currentDiff === 'medio' ? 'selected' : ''}>Medio</option>
          <option value="dificil" ${currentDiff === 'dificil' ? 'selected' : ''}>Difícil</option>
        </select>
      </div>
      <p style="font-size:13px;">Completa cada fila, columna y bloque de 3×3 con los números del 1 al 9.</p>
    `;

    document.getElementById('sel-sudoku-diff').onchange = async (e) => {
      await callReroll({ type: 'sudoku', difficulty: e.target.value });
    };

    for (let r = 0; r < 9; r++) {
      for (let c = 0; c < 9; c++) {
        const val = ch.puzzle[r][c];
        const cell = document.createElement('div');
        cell.className = 'cw-cell';
        cell.style.borderRight = (c === 2 || c === 5) ? '2px solid #1C1917' : '';
        cell.style.borderBottom = (r === 2 || r === 5) ? '2px solid #1C1917' : '';

        if (val !== 0) {
          cell.style.background = '#EFECE6';
          cell.style.fontWeight = '700';
          cell.style.display = 'flex';
          cell.style.alignItems = 'center';
          cell.style.justifyContent = 'center';
          cell.textContent = val;
        } else {
          cell.innerHTML = `<input type="text" inputmode="numeric" maxlength="1" data-r="${r}" data-c="${c}" style="text-align:center;">`;
        }
        gridEl.appendChild(cell);
      }
    }

    checkBtn.onclick = () => {
      let complete = true;
      let allRight = true;
      gridEl.querySelectorAll('input').forEach(inp => {
        const r = Number(inp.dataset.r);
        const c = Number(inp.dataset.c);
        const expected = String(ch.solution[r][c]);
        if (!inp.value.trim()) {
          complete = false;
          return;
        }
        if (inp.value.trim() === expected) {
          inp.style.color = '#15803D';
          inp.style.fontWeight = '700';
        } else {
          inp.style.color = '#B91C1C';
          allRight = false;
        }
      });
      if (!complete) {
        statusEl.textContent = 'Aún quedan casillas vacías.';
      } else {
        statusEl.textContent = allRight ? '¡Sudoku resuelto!' : 'Hay números en rojo para revisar.';
      }
    };
    return;
  }

  // 2. WORDLE (5 letras, 6 intentos)
  if (ch.type === 'wordle') {
    const wordLen = ch.wordLength || 5;
    const maxAttempts = ch.maxAttempts || 6;
    const target = (ch.targetWord || 'CAMPO').toUpperCase();
    let currentRow = 0;
    let finished = false;

    gridEl.style.display = 'grid';
    checkBtn.style.display = 'block';
    checkBtn.textContent = 'Probar palabra';
    gridEl.style.gridTemplateColumns = `repeat(${wordLen}, 1fr)`;
    gridEl.style.maxWidth = '240px';

    cluesContainer.innerHTML = `
      <input id="wordle-input" type="text" maxlength="${wordLen}" placeholder="Escribe ${wordLen} letras..." style="width:100%; padding:8px; border:1px solid #1C1917; background:#FFF; text-transform:uppercase; letter-spacing:3px; font-weight:700;">
      <p style="font-size:12px; color:#57534E; margin-top:6px;">Verde: letra y lugar exactos · Ámbar: en la palabra · Gris: no está.</p>
    `;

    for (let r = 0; r < maxAttempts; r++) {
      for (let c = 0; c < wordLen; c++) {
        const cell = document.createElement('div');
        cell.className = 'cw-cell';
        cell.id = `wcell-${r}-${c}`;
        cell.style.display = 'flex';
        cell.style.alignItems = 'center';
        cell.style.justifyContent = 'center';
        cell.style.fontWeight = '700';
        cell.style.fontSize = '15px';
        gridEl.appendChild(cell);
      }
    }

    const submitGuess = () => {
      if (finished) return;
      const inp = document.getElementById('wordle-input');
      const guess = (inp.value || '').trim().toUpperCase();
      if (guess.length !== wordLen) {
        statusEl.textContent = `Ingresa exactamente ${wordLen} letras.`;
        return;
      }

      for (let i = 0; i < wordLen; i++) {
        const cell = document.getElementById(`wcell-${currentRow}-${i}`);
        cell.textContent = guess[i];
        cell.style.color = '#FFF';
        if (guess[i] === target[i]) {
          cell.style.background = '#15803D';
        } else if (target.includes(guess[i])) {
          cell.style.background = '#B45309';
        } else {
          cell.style.background = '#57534E';
        }
      }

      if (guess === target) {
        finished = true;
        statusEl.textContent = `¡Adivinaste "${target}" en ${currentRow + 1} intentos!`;
        return;
      }

      currentRow += 1;
      inp.value = '';
      if (currentRow >= maxAttempts) {
        finished = true;
        statusEl.textContent = `Sin intentos restantes. La palabra era ${target}.`;
      } else {
        statusEl.textContent = `Intento ${currentRow + 1} de ${maxAttempts}.`;
      }
    };

    checkBtn.onclick = submitGuess;
    document.getElementById('wordle-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submitGuess();
    });
    return;
  }

  // 3. PIPS (Dominó en cuadrícula con reglas por zona)
  if (ch.type === 'pips') {
    const rows = ch.rows || 2;
    const cols = ch.cols || 4;
    gridEl.style.display = 'grid';
    checkBtn.style.display = 'block';
    checkBtn.textContent = 'Comprobar Pips';
    gridEl.style.gridTemplateColumns = `repeat(${cols}, 1fr)`;
    gridEl.style.maxWidth = '280px';

    const cellRegionMap = {};
    (ch.regions || []).forEach(reg => {
      (reg.cells || []).forEach(([r, c]) => {
        cellRegionMap[`${r}-${c}`] = reg;
      });
    });

    cluesContainer.innerHTML = `
      <div style="font-size:12px; margin-bottom:8px;">
        <strong>Zonas:</strong>
        <ul style="margin:4px 0 0 16px; padding:0;">
          ${(ch.regions || []).map(reg => `<li><strong>Zona ${reg.id}:</strong> ${reg.label}</li>`).join('')}
        </ul>
      </div>
      <div style="font-size:12px;">
        <strong>Fichas disponibles:</strong>
        <div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;">
          ${(ch.tiles || []).map(t => `<span class="badge">[${t.pips[0]}|${t.pips[1]}]</span>`).join('')}
        </div>
      </div>
    `;

    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const reg = cellRegionMap[`${r}-${c}`];
        const cell = document.createElement('div');
        cell.className = 'cw-cell';
        cell.style.position = 'relative';
        cell.innerHTML = `
          <span class="num">${reg ? reg.id : ''}</span>
          <input type="text" inputmode="numeric" maxlength="1" data-r="${r}" data-c="${c}" placeholder="1-6" style="text-align:center;">
        `;
        gridEl.appendChild(cell);
      }
    }

    checkBtn.onclick = () => {
      const boardVals = Array.from({ length: rows }, () => Array(cols).fill(0));
      let allFilled = true;
      gridEl.querySelectorAll('input').forEach(inp => {
        const r = Number(inp.dataset.r);
        const c = Number(inp.dataset.c);
        const n = Number(inp.value.trim());
        if (!n || n < 1 || n > 6) {
          allFilled = false;
        }
        boardVals[r][c] = n || 0;
      });

      if (!allFilled) {
        statusEl.textContent = 'Completa todas las celdas con números del 1 al 6.';
        return;
      }

      const rulesOk = (ch.regions || []).every(reg => {
        const vals = (reg.cells || []).map(([r, c]) => boardVals[r][c]);
        if (reg.rule === 'sum') {
          return vals.reduce((acc, v) => acc + v, 0) === reg.target;
        }
        if (reg.rule === 'equal') {
          return vals.length > 0 && vals.every(v => v === vals[0]);
        }
        return true;
      });

      statusEl.textContent = rulesOk
        ? '¡Todas las reglas de Pips cumplen!'
        : 'Alguna zona no cumple su suma o igualdad. ¡Revisa!';
    };
    return;
  }

  // 4. SOPA DE LETRAS
  if (ch.type === 'wordsearch') {
    gridEl.style.display = 'grid';
    checkBtn.style.display = 'block';
    checkBtn.textContent = 'Revelar solución';
    const size = ch.gridSize || 6;
    gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
    gridEl.style.maxWidth = '270px';

    cluesContainer.innerHTML = `
      <div>
        <strong>PALABRAS A BUSCAR</strong>
        <ul id="ws-words" style="list-style:none; padding-left:0; display:flex; flex-wrap:wrap; gap:6px; margin-top:6px;">
          ${(ch.words || []).map(w => `<span class="badge">${w}</span>`).join('')}
        </ul>
      </div>
    `;

    const selectedKeys = new Set();
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const cell = document.createElement('div');
        cell.className = 'cw-cell';
        cell.dataset.r = r;
        cell.dataset.c = c;
        cell.style.display = 'flex';
        cell.style.alignItems = 'center';
        cell.style.justifyContent = 'center';
        cell.style.fontFamily = "'Playfair Display', serif";
        cell.style.fontWeight = '700';
        cell.style.cursor = 'pointer';
        cell.textContent = ch.grid[r][c];

        cell.onclick = () => {
          const key = `${r}-${c}`;
          if (selectedKeys.has(key)) {
            selectedKeys.delete(key);
            cell.style.background = '#FFF';
            cell.style.color = '#1C1917';
          } else {
            selectedKeys.add(key);
            cell.style.background = '#1C1917';
            cell.style.color = '#F9F6F0';
          }
        };
        gridEl.appendChild(cell);
      }
    }

    checkBtn.onclick = () => {
      (ch.solutionCoords || []).forEach(item => {
        (item.coords || []).forEach(([r, c]) => {
          const target = gridEl.querySelector(`[data-r="${r}"][data-c="${c}"]`);
          if (target) {
            target.style.background = '#15803D';
            target.style.color = '#FFF';
          }
        });
      });
      statusEl.textContent = `Palabras ocultas: ${(ch.words || []).join(', ')}`;
    };
    return;
  }

  // 5. MINI CRUCIGRAMA (por defecto)
  gridEl.style.display = 'grid';
  checkBtn.style.display = 'block';
  checkBtn.textContent = 'Comprobar';
  cluesContainer.innerHTML = `
    <div>
      <strong>HORIZONTALES</strong>
      <ul id="clues-across"></ul>
    </div>
    <div>
      <strong>VERTICALES</strong>
      <ul id="clues-down"></ul>
    </div>
  `;

  const size = ch.gridSize || 6;
  gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  gridEl.style.maxWidth = '260px';
  const board = Array.from({ length: size }, () => Array(size).fill(null));
  const numbers = {};

  (ch.words || []).forEach(w => {
    const word = w.word.toUpperCase();
    numbers[`${w.row}-${w.col}`] = w.number;
    for (let i = 0; i < word.length; i++) {
      const r = w.direction === 'across' ? w.row : w.row + i;
      const c = w.direction === 'across' ? w.col + i : w.col;
      if (r < size && c < size) board[r][c] = word[i];
    }
  });

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const cell = document.createElement('div');
      cell.className = 'cw-cell' + (board[r][c] ? '' : ' black');
      if (board[r][c]) {
        const num = numbers[`${r}-${c}`];
        cell.innerHTML = `${num ? `<span class="num">${num}</span>` : ''}<input maxlength="1" data-ans="${board[r][c]}">`;
      }
      gridEl.appendChild(cell);
    }
  }

  document.getElementById('clues-across').innerHTML = (ch.words || [])
    .filter(w => w.direction === 'across')
    .map(w => `<li><strong>${w.number}.</strong> ${w.clue}</li>`).join('');
  document.getElementById('clues-down').innerHTML = (ch.words || [])
    .filter(w => w.direction === 'down')
    .map(w => `<li><strong>${w.number}.</strong> ${w.clue}</li>`).join('');

  checkBtn.onclick = () => {
    const inputs = gridEl.querySelectorAll('input');
    let allCorrect = true;
    inputs.forEach(inp => {
      if (inp.value.toUpperCase() === inp.dataset.ans) {
        inp.style.color = '#15803D';
      } else {
        inp.style.color = '#B91C1C';
        allCorrect = false;
      }
    });
    statusEl.textContent = allCorrect ? '¡Crucigrama completado!' : 'Revisa las letras en rojo.';
  };
}

document.getElementById('btn-refresh').onclick = async () => {
  document.getElementById('loading').classList.remove('hidden');
  document.getElementById('newspaper').classList.add('hidden');
  const res = await fetch('/api/regenerate', { method: 'POST' });
  const data = await res.json();
  renderNewspaper(data);
};

loadEdition();
