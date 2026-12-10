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

  // Reto del día (Sopa de letras / Sudoku / Crucigrama)
  const challengeData = data.challenge || (data.crossword ? { ...data.crossword, type: 'crossword', title: 'MINI CRUCIGRAMA' } : null);
  if (challengeData) {
    renderChallenge(challengeData);
  }
}

function ensureRerollButton() {
  if (document.getElementById('btn-reroll-game')) return;
  const btn = document.createElement('button');
  btn.id = 'btn-reroll-game';
  btn.type = 'button';
  btn.className = 'btn-newspaper';
  btn.textContent = '🎲 Otro juego';
  btn.style.marginBottom = '10px';
  btn.style.background = 'transparent';
  btn.style.color = '#1C1917';
  btn.style.border = '1px solid #1C1917';

  btn.onclick = async () => {
    btn.disabled = true;
    btn.textContent = 'Cambiando...';
    try {
      const res = await fetch('/api/challenge/reroll', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'random' })
      });
      const data = await res.json();
      if (res.ok && data.challenge) {
        renderChallenge(data.challenge);
      }
    } finally {
      btn.disabled = false;
      btn.textContent = '🎲 Otro juego';
    }
  };

  const themeEl = document.getElementById('cw-theme');
  themeEl.insertAdjacentElement('afterend', btn);
}

function renderChallenge(ch) {
  const box = document.querySelector('.crossword-box');
  const titleEl = box.querySelector('.section-title');
  titleEl.textContent = ch.title || 'RETO DEL DÍA';

  document.getElementById('cw-theme').textContent = ch.theme ? `Tema: ${ch.theme}` : '';
  ensureRerollButton();

  const gridEl = document.getElementById('cw-grid');
  const cluesContainer = box.querySelector('.cw-clues');
  const checkBtn = document.getElementById('btn-check-cw');
  const statusEl = document.getElementById('cw-status');

  statusEl.textContent = '';
  gridEl.innerHTML = '';

  if (ch.type === 'sudoku') {
    gridEl.style.display = 'grid';
    checkBtn.style.display = 'block';
    checkBtn.textContent = 'Comprobar Sudoku';
    gridEl.style.gridTemplateColumns = 'repeat(9, 1fr)';
    gridEl.style.maxWidth = '288px';
    cluesContainer.innerHTML = `<p style="font-size:13px;">Completa cada fila, columna y bloque de 3×3 con los números del 1 al 9.</p>`;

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

  // Crucigrama clásico (por defecto)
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
