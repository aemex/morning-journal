const OpenAI = require('openai');
const nodemailer = require('nodemailer');
const collector = require('./collector');
const db = require('./db');

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
  baseURL: process.env.OPENAI_BASE_URL || 'https://api.openai.com/v1',
});

async function generateDailyEdition() {
  console.log('📰 Iniciando generación del periódico diario...');
  const todayStr = new Date().toISOString().split('T')[0];

  const [weather, events, emails, news] = await Promise.all([
    collector.fetchWeather(),
    collector.fetchCalendarEvents(),
    collector.fetchWeeklyEmails(),
    collector.fetchNews()
  ]);

  console.log(`📊 Datos recolectados -> Eventos: ${events.length} | Correos: ${emails.length} | Noticias: ${news.length}`);

  const prompt = `Redacta hoy (${todayStr}) el periódico en español "THE MORNING JOURNAL" usando estos datos reales.
INTERESES: ${process.env.USER_INTERESTS}
CLIMA: ${JSON.stringify(weather)}
AGENDA (PRÓXIMOS 7 DÍAS): ${JSON.stringify(events)}
CORREOS DE LA SEMANA: ${JSON.stringify(emails.slice(0, 15))}
NOTICIAS: ${JSON.stringify(news.slice(0, 12))}

Devuelve ÚNICAMENTE este objeto JSON exacto (sin texto extra, sin markdown y sin comillas dobles dentro de los textos):
{
  "headline": "Titular principal del día en español",
  "subheadline": "Subtítulo breve de la jornada",
  "editorialNote": "Un párrafo corto de bienvenida con el clima y resumen del día",
  "agenda": [
    { "day": "Hoy", "time": "09:00", "title": "Nombre del evento", "isToday": true }
  ],
  "inboxSummary": [
    { "account": "Gmail", "sender": "Remitente", "summary": "Resumen en 1 frase" }
  ],
  "articles": [
    { "source": "Le Monde", "title": "Titular traducido al español", "body": "Resumen de 2 frases en español", "link": "https://..." }
  ],
  "crossword": {
    "theme": "Cultura general",
    "gridSize": 5,
    "words": [
      { "word": "SOLAR", "clue": "Relativo al astro rey", "row": 0, "col": 0, "direction": "across", "number": 1 },
      { "word": "LUNA", "clue": "Satélite natural de la Tierra", "row": 0, "col": 2, "direction": "down", "number": 2 },
      { "word": "ARTE", "clue": "Expresión creativa humana", "row": 3, "col": 1, "direction": "across", "number": 3 }
    ]
  }
}`;

  const response = await openai.chat.completions.create({
    model: process.env.OPENAI_MODEL || 'llama-3.1-8b-instant',
    messages: [
      {
        role: 'system',
        content: 'Eres un generador de JSON estricto. Siempre debes rellenar todas las claves: headline, subheadline, editorialNote, agenda, inboxSummary, articles y crossword. Nunca devuelvas un objeto vacío.'
      },
      { role: 'user', content: prompt }
    ],
    temperature: 0.3,
    max_tokens: 3500,
  });

  let rawContent = response.choices[0].message.content || '{}';
  const firstBrace = rawContent.indexOf('{');
  const lastBrace = rawContent.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace !== -1) {
    rawContent = rawContent.slice(firstBrace, lastBrace + 1);
  }

  let parsed = JSON.parse(rawContent);
  // Si el modelo envolvió todo dentro de una clave raíz (ej. { "edition": { ... } }), lo desenvuelve
  if (!parsed.headline && Object.keys(parsed).length === 1) {
    const inner = Object.values(parsed)[0];
    if (inner && typeof inner === 'object') parsed = inner;
  }

  if (!parsed.headline) {
    console.warn('⚠️ Respuesta inesperada de la IA:', rawContent.slice(0, 500));
  }

  // Valores por defecto y respaldo directo con tus datos reales si la IA omite alguna sección
  const editionData = {
    headline: parsed.headline || 'Edición Matutina: Resumen de tu Semana y Actualidad',
    subheadline: parsed.subheadline || 'Tu agenda de los próximos 7 días, correos destacados y noticias internacionales.',
    editorialNote: parsed.editorialNote || `Buenos días. Hoy en ${weather?.city || 'tu ciudad'} tendremos temperaturas entre ${weather?.min ?? '-'}°C y ${weather?.max ?? '-'}°C.`,
    agenda: (Array.isArray(parsed.agenda) && parsed.agenda.length > 0)
      ? parsed.agenda
      : events.map(e => ({ day: e.day, time: e.time, title: e.summary, isToday: e.isToday })),
    inboxSummary: (Array.isArray(parsed.inboxSummary) && parsed.inboxSummary.length > 0)
      ? parsed.inboxSummary
      : emails.slice(0, 8).map(m => ({ account: m.account, sender: m.from, summary: m.subject })),
    articles: (Array.isArray(parsed.articles) && parsed.articles.length > 0)
      ? parsed.articles
      : news.slice(0, 4).map(n => ({ source: n.source, title: n.title, body: n.summary, link: n.link })),
    crossword: parsed.crossword || {
      theme: 'Clásico del día',
      gridSize: 5,
      words: [
        { word: 'SOLAR', clue: 'Relativo al sol', row: 0, col: 0, direction: 'across', number: 1 },
        { word: 'LUNA', clue: 'Satélite terrestre', row: 0, col: 2, direction: 'down', number: 2 },
        { word: 'ARTE', clue: 'Creación estética', row: 3, col: 1, direction: 'across', number: 3 }
      ]
    }
  };

  // Validación del crucigrama 5x5
  if (editionData.crossword && Array.isArray(editionData.crossword.words)) {
    const size = editionData.crossword.gridSize || 5;
    const grid = Array.from({ length: size }, () => Array(size).fill(null));
    const validWords = [];

    for (const w of editionData.crossword.words) {
      const cleanWord = (w.word || '').toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^A-Z]/g, '');
      let fits = true;

      for (let i = 0; i < cleanWord.length; i++) {
        const r = w.direction === 'across' ? w.row : w.row + i;
        const c = w.direction === 'across' ? w.col + i : w.col;
        if (r < 0 || r >= size || c < 0 || c >= size) { fits = false; break; }
        if (grid[r][c] && grid[r][c] !== cleanWord[i]) { fits = false; break; }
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
    editionData.crossword.words = validWords;
  }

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
      <h3>📅 Agenda (Próximos 7 días)</h3>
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
        <a href="${process.env.APP_URL}" style="background:#1C1917; color:#F9F6F0; padding:10px 20px; text-decoration:none; font-family:sans-serif; font-size:13px;">Abrir edición web y jugar crucigrama →</a>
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
