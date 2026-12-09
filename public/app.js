async function loadEdition() {
  const res = await fetch('/api/edition');
  if (res.redirected) {
    window.location.href = res.url;
    return;
  }
  const data = await res.json();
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

// Agenda (Hoy + 7 días)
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
  // Artículos
  const articlesEl = document.getElementById('articles-list');
  articlesEl.innerHTML = (data.articles || []).map(art => `
    <article class="article">
      <h4>${art.title}</h4>
      <p>${art.body}</p>
      <a href="${art.link}" target="_blank">Leer en ${art.source} →</a>
    </article>
  `).join('');

  // Crucigrama
  if (data.crossword) renderCrossword(data.crossword);
}

function renderCrossword(cw) {
  document.getElementById('cw-theme').textContent = `Tema: ${cw.theme}`;
  const size = cw.gridSize || 5;
  const board = Array.from({ length: size }, () => Array(size).fill(null));
  const numbers = {};

  cw.words.forEach(w => {
    const word = w.word.toUpperCase();
    numbers[`${w.row}-${w.col}`] = w.number;
    for (let i = 0; i < word.length; i++) {
      const r = w.direction === 'across' ? w.row : w.row + i;
      const c = w.direction === 'across' ? w.col + i : w.col;
      if (r < size && c < size) board[r][c] = word[i];
    }
  });

  const gridEl = document.getElementById('cw-grid');
  gridEl.innerHTML = '';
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

  document.getElementById('clues-across').innerHTML = cw.words
    .filter(w => w.direction === 'across')
    .map(w => `<li><strong>${w.number}.</strong> ${w.clue}</li>`).join('');
  document.getElementById('clues-down').innerHTML = cw.words
    .filter(w => w.direction === 'down')
    .map(w => `<li><strong>${w.number}.</strong> ${w.clue}</li>`).join('');

  document.getElementById('btn-check-cw').onclick = () => {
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
    document.getElementById('cw-status').textContent = allCorrect ? '¡Crucigrama completado!' : 'Revisa las letras en rojo.';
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
