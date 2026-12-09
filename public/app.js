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

  // Reto del día (Crucigrama / Sopa de letras / Trivia)
  const challengeData = data.challenge || (data.crossword ? { ...data.crossword, type: 'crossword', title: 'MINI CRUCIGRAMA' } : null);
  if (challengeData) {
    renderChallenge(challengeData);
  }
}

function renderChallenge(ch) {
  const box = document.querySelector('.crossword-box');
  const titleEl = box.querySelector('.section-title');
  titleEl.textContent = ch.title || 'RETO DEL DÍA';

  document.getElementById('cw-theme').textContent = ch.theme ? `Tema: ${ch.theme}` : '';
  const gridEl = document.getElementById('cw-grid');
  const cluesContainer = box.querySelector('.cw-clues');
  const checkBtn = document.getElementById('btn-check-cw');
  const statusEl = document.getElementById('cw-status');

  statusEl.textContent = '';
  gridEl.innerHTML = '';

  if (ch.type === 'trivia') {
    gridEl.style.display = 'none';
    checkBtn.style.display = 'none';
    cluesContainer.innerHTML = `
      <p style="font-weight:600; margin-bottom:10px;">${ch.question}</p>
      <div id="trivia-options" style="display:flex; flex-direction:column; gap:8px;">
        ${(ch.options || []).map((opt, idx) => `
          <button type="button" class="btn-newspaper trivia-opt" data-idx="${idx}" style="background:#F9F6F0; color:#1C1917; border:1px solid #1C1917; text-align:left;">
            ${opt}
          </button>
        `).join('')}
      </div>
    `;
    box.querySelectorAll('.trivia-opt').forEach(btn => {
      btn.onclick = () => {
        const chosen = Number(btn.dataset.idx);
        if (chosen === ch.answerIndex) {
          btn.style.background = '#15803D';
          btn.style.color = '#FFF';
          statusEl.textContent = `¡Correcto! ${ch.explanation || ''}`;
        } else {
          btn.style.background = '#B91C1C';
          btn.style.color = '#FFF';
          statusEl.textContent = `No es esa. ${ch.explanation || ''}`;
        }
      };
    });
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

  const size = ch.gridSize || 5;
  gridEl.style.gridTemplateColumns = `repeat(${size}, 1fr)`;
  gridEl.style.maxWidth = '240px';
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
