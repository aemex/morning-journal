const OpenAI = require('openai');
const nodemailer = require('nodemailer');
const collector = require('./collector');
const db = require('./db');

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

function buildWordsearchData(wordsList, size = 6) {
  const letters = 'ABCDEFGHIJKLMNÑOPQRSTUVWXYZ';
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const directions = [
    [0, 1],
    [1, 0],
    [1, 1],
  ];

  const cleanWords = (wordsList || [])
    .map(w => String(w || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-ZÑ]/g, ''))
    .filter(w => w.length >= 3 && w.length <= size)
    .slice(0, 5);

  const placedWords = [];

  for (const word of cleanWords) {
    let placed = false;
    for (let attempt = 0; attempt < 80 && !placed; attempt++) {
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
    gridSize: size,
    grid,
    words: placedWords.map(p => p.word),
    solutionCoords: placedWords
  };
}

function validateCrossword(cw) {
  if (!cw || !Array.isArray(cw.words)) return null;
  const size = cw.gridSize || 5;
  const grid = Array.from({ length: size }, () => Array(size).fill(null));
  const validWords = [];

  for (const w of cw.words) {
    const cleanWord = (w.word || '')
      .toUpperCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Z]/g, '');

    let fits = true;
    for (let i = 0; i < cleanWord.length; i++) {
      const r = w.direction === 'across' ? w.row : w.row + i;
      const c = w.direction === 'across' ? w.col + i : w.col;
      if (r < 0 || r >= size || c < 0 || c >= size) {
        fits = false;
        break;
      }
      if (grid[r][c] && grid[r][c] !== cleanWord[i]) {
        fits = false;
        break;
      }
    }

    if (fits && cleanWord.length >= 2) {
      for (let i = 0; i < cleanWord.length; i++) {
        const r = w.direction === 'across' ? w.row : w.row + i;
        const c = w.direction === 'across' ? w.col + i : w.col;
        grid[r][c] = cleanWord[i];
      }
      validWords.push({ ...w, word: cleanWord });
    }
  }

  return {
    type: 'crossword',
    title: 'MINI CRUCIGRAMA',
    theme: cw.theme || 'Cultura general',
    gridSize: size,
    words: validWords
  };
}

async function generateDailyEdition() {
  console.log('📰 Iniciando generación del periódico diario...');
  const todayStr = new Date().toISOString().split('T')[0];
  const dayOfWeek = new Date().getDay();

  const challengeType = (dayOfWeek === 2 || dayOfWeek === 4)
    ? 'wordsearch'
    : (dayOfWeek === 0 || dayOfWeek === 6)
      ? 'trivia'
      : 'crossword';

  const [weather, events, emails, news] = await Promise.all([
    collector.fetchWeather(),
    collector.fetchCalendarEvents(),
    collector.fetchWeeklyEmails(),
    collector.fetchNews()
  ]);

  console.log(`📊 Datos recolectados -> Eventos: ${events.length} | Correos: ${emails.length} | Noticias: ${news.length} | Reto: ${challengeType}`);

  const challengeInstruction = challengeType === 'wordsearch'
    ? `"challenge": {
    "type": "wordsearch",
    "theme": "Tema en español",
    "wordsList": ["PALABRA1", "PALABRA2", "PALABRA3", "PALABRA4"]
  }`
    : challengeType === 'trivia'
      ? `"challenge": {
    "type": "trivia",
    "theme": "Cultura y actualidad",
    "question": "Pregunta breve en español",
    "options": ["Opción A", "Opción B", "Opción C"],
    "answerIndex": 0,
    "explanation": "Explicación corta de la respuesta"
  }`
      : `"challenge": {
    "type": "crossword",
    "theme": "Tema en español",
    "gridSize": 5,
    "words": [
      { "word": "SOLAR", "clue": "Relativo al sol", "row": 0, "col": 0, "direction": "across", "number": 1 },
      { "word": "LUNA", "clue": "Satélite terrestre", "row": 0, "col": 2, "direction": "down", "number": 2 },
      { "word": "ARTE", "clue": "Creación humana", "row": 3, "col": 1, "direction": "across", "number": 3 }
    ]
  }`;

  const prompt = `Redacta hoy (${todayStr}) el periódico en español "THE MORNING JOURNAL" usando estos datos reales.
INTERESES: ${process.env.USER_INTERESTS}
CLIMA: ${JSON.stringify(weather)}
CORREOS DE LA SEMANA: ${JSON.stringify(emails.slice(0, 15))}
TITULARES DISPONIBLES (LE MONDE, NYTIMES, EL PAÍS, LATINOAMÉRICA): ${JSON.stringify(news)}

Devuelve ÚNICAMENTE este objeto JSON exacto (sin texto extra, sin markdown y sin comillas dobles dentro de los textos):
{
  "headline": "Titular principal del día en español",
  "subheadline": "Subtítulo breve de la jornada",
  "editorialNote": "Un párrafo corto de bienvenida con el clima y panorama del día",
  "inboxSummary": [
    { "account": "Gmail o Facultad", "sender": "Remitente", "summary": "Resumen en 1 frase" }
  ],
  "articles": [
    { "source": "Nombre del medio", "title": "Titular en español", "body": "Resumen breve en español (1 a 2 frases)", "link": "https://..." }
  ],
  ${challengeInstruction}
}

REGLAS PARA ARTICLES:
- Selecciona hasta 7 noticias variadas.
- Mezcla distintas fuentes (Le Monde, NYTimes, El País) e incluye siempre al menos 2 noticias de Latinoamérica (tomadas de El País América o BBC Mundo).
- Traduce al español si el titular o resumen viene en otro idioma.`;

  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'llama-3.1-8b-instant',
    messages: [
      {
        role: 'system',
        content: 'Eres un generador de JSON estricto. Responde solo con el objeto JSON válido, sin comillas dobles internas en los textos.'
      },
      { role: 'user', content: prompt }
    ],
    temperature: 0.3,
    max_tokens: 4000,
  });

  let rawContent = response.choices[0].message.content || '{}';
  const firstBrace = rawContent.indexOf('{');
  const lastBrace = rawContent.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1) {
    rawContent = rawContent.slice(firstBrace, lastBrace + 1);
  }

  let parsed = JSON.parse(rawContent);
  if (!parsed.headline && Object.keys(parsed).length === 1) {
    const inner = Object.values(parsed)[0];
    if (inner && typeof inner === 'object') parsed = inner;
  }

  let finalChallenge;
  if (challengeType === 'wordsearch') {
    const rawWords = parsed.challenge?.wordsList || ['ANDES', 'DIARIO', 'MUSEO', 'CIENCIA'];
    finalChallenge = buildWordsearchData(rawWords, 6);
    finalChallenge.theme = parsed.challenge?.theme || 'Edición del día';
  } else if (challengeType === 'trivia') {
    finalChallenge = {
      type: 'trivia',
      title: 'PREGUNTA DEL DÍA',
      theme: parsed.challenge?.theme || 'Cultura general',
      question: parsed.challenge?.question || '¿Qué cordillera recorre gran parte del oeste de Sudamérica?',
      options: Array.isArray(parsed.challenge?.options) && parsed.challenge.options.length > 0
        ? parsed.challenge.options
        : ['Los Andes', 'Los Alpes', 'Las Rocosas'],
      answerIndex: Number.isInteger(parsed.challenge?.answerIndex) ? parsed.challenge.answerIndex : 0,
      explanation: parsed.challenge?.explanation || 'La cordillera de los Andes se extiende a lo largo de siete países sudamericanos.'
    };
  } else {
    finalChallenge = validateCrossword(parsed.challenge || parsed.crossword) || validateCrossword({
      theme: 'Clásico del día',
      gridSize: 5,
      words: [
        { word: 'SOLAR', clue: 'Relativo al sol', row: 0, col: 0, direction: 'across', number: 1 },
        { word: 'LUNA', clue: 'Satélite terrestre', row: 0, col: 2, direction: 'down', number: 2 },
        { word: 'ARTE', clue: 'Creación humana', row: 3, col: 1, direction: 'across', number: 3 }
      ]
    });
  }

  const editionData = {
    headline: parsed.headline || 'Edición Matutina: Tu Semana y Actualidad',
    subheadline: parsed.subheadline || 'Eventos de los próximos 7 días, correos destacados, Latinoamérica y noticias internacionales.',
    editorialNote: parsed.editorialNote || `Buenos días. Hoy en ${weather?.city || 'tu ciudad'} tendremos temperaturas entre ${weather?.min ?? '-'}°C y ${weather?.max ?? '-'}°C.`,
    agenda: events.map(e => ({
      day: e.day,
      time: e.time,
      title: e.summary,
      isToday: e.isToday
    })),
    inboxSummary: (Array.isArray(parsed.inboxSummary) && parsed.inboxSummary.length > 0)
      ? parsed.inboxSummary
      : emails.slice(0, 8).map(m => ({ account: m.account, sender: m.from, summary: m.subject })),
    articles: (Array.isArray(parsed.articles) && parsed.articles.length > 0)
      ? parsed.articles.slice(0, 7)
      : news.slice(0, 7).map(n => ({ source: n.source, title: n.title, body: n.summary, link: n.link })),
    challenge: finalChallenge,
    crossword: finalChallenge.type === 'crossword' ? finalChallenge : null
  };

  editionData.weather = weather;
  editionData.dateFormatted = new Date().toLocaleDateString('es-ES', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric'
  });

  db.saveEdition(todayStr, editionData);
  console.log('✅ Edición guardada en SQLite.');

  await sendEmailViaBrevo(editionData);
  return editionData;
}

async function sendEmailViaBrevo(data) {
  if (!process.env.BREVO_SMTP_USER || !process.env.EMAIL_TO) return;

  try {
    const transporter = nodemailer.createTransport({
      host: 'smtp-relay.brevo.com',
      port: 587,
      secure: false,
      auth: {
        user: process.env.BREVO_SMTP_USER,
        pass: process.env.BREVO_SMTP_PASS,
      },
    });

    const html = `
    <div style="background:#F9F6F0; color:#1C1917; font-family:Georgia,serif; padding:24px; max-width:650px; margin:auto; border:1px solid #D6D3D1;">
      <div style="text-align:center; border-bottom:3px double #1C1917; padding-bottom:12px; margin-bottom:20px;">
        <p style="font-size:11px; letter-spacing:2px; text-transform:uppercase; margin:0;">${data.dateFormatted}</p>
        <h1 style="font-size:32px; margin:8px 0;">THE MORNING JOURNAL</h1>
        <p style="font-size:13px; margin:0;">${data.weather ? `${data.weather.city}: ${data.weather.min}°C - ${data.weather.max}°C` : ''}</p>
      </div>
      <h2 style="font-size:22px; margin-bottom:6px;">${data.headline}</h2>
      <p style="font-style:italic; color:#57534E; margin-top:0;">${data.subheadline}</p>
      <p style="line-height:1.6;">${data.editorialNote}</p>
      <hr style="border:0; border-top:1px solid #1C1917; margin:20px 0;">
      <h3>📅 Agenda (Hoy y próximos 7 días)</h3>
      <ul>${(data.agenda || []).map(a => `<li><strong>[${a.day}] ${a.time}:</strong> ${a.title}</li>`).join('')}</ul>
      <h3>✉️ Resumen Semanal de Correos</h3>
      <ul>${(data.inboxSummary || []).map(m => `<li><strong>${m.sender}:</strong> ${m.summary}</li>`).join('')}</ul>
      <h3>🌍 El Mundo Hoy</h3>
      ${(data.articles || []).map(art => `
        <div style="margin-bottom:16px;">
          <h4 style="margin:0 0 4px 0;">${art.title} <small style="font-weight:normal;">(${art.source})</small></h4>
          <p style="margin:0; font-size:14px; line-height:1.5;">${art.body}</p>
        </div>
      `).join('')}
      <div style="text-align:center; margin-top:24px; padding-top:16px; border-top:1px solid #1C1917;">
        <a href="${process.env.APP_URL}" style="background:#1C1917; color:#F9F6F0; padding:10px 20px; text-decoration:none; font-family:sans-serif; font-size:13px;">Abrir edición web y jugar reto del día →</a>
      </div>
    </div>`;

    await transporter.sendMail({
      from: `"The Morning Journal" <${process.env.EMAIL_FROM}>`,
      to: process.env.EMAIL_TO,
      subject: `📰 ${data.headline}`,
      html,
    });
    console.log('📧 Edición enviada por Brevo.');
  } catch (e) {
    console.error('Error enviando correo Brevo:', e.message);
  }
}

module.exports = { generateDailyEdition };
