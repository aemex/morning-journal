require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cookieParser = require('cookie-parser');
const cron = require('node-cron');
const path = require('path');
const { handleAuthRoutes, withLogto } = require('@logto/express');

const db = require('./db');
const { generateDailyEdition } = require('./generator');
const games = require('./games');

const app = express();
const PORT = process.env.PORT || 3000;

app.set('trust proxy', 1); // Necesario detrás del proxy inverso de Dokploy (Traefik)
app.use(express.json());
app.use(cookieParser());
app.use(session({
  secret: process.env.SESSION_SECRET || 'super-secret-journal-key',
  cookie: { maxAge: 14 * 24 * 60 * 60 * 1000, secure: process.env.NODE_ENV === 'production' },
  resave: false,
  saveUninitialized: false,
}));

const logtoConfig = {
  endpoint: process.env.LOGTO_ENDPOINT,
  appId: process.env.LOGTO_APP_ID,
  appSecret: process.env.LOGTO_APP_SECRET,
  baseUrl: process.env.APP_URL,
};

// Rutas de callback y login/logout de Logto (/logto/sign-in, /logto/callback, /logto/sign-out)
app.use(handleAuthRoutes(logtoConfig));

// Middleware de protección con Logto
const requireAuth = [
  withLogto(logtoConfig),
  (req, res, next) => {
    if (!req.user?.isAuthenticated) {
      return res.redirect('/logto/sign-in');
    }
    next();
  }
];

// API protegida para obtener el periódico del día
app.get('/api/edition', requireAuth, async (req, res) => {
  let edition = db.getLatestEdition();
  if (!edition) {
    // Si es la primera vez que arranca y no hay edición, genera una al instante
    const content = await generateDailyEdition();
    return res.json(content);
  }
  res.json(edition.content);
});

// Endpoint manual para forzar regeneración (botón "Actualizar edición")
app.post('/api/regenerate', requireAuth, async (req, res) => {
  try {
    const content = await generateDailyEdition();
    res.json(content);
  } catch (e) {
    res.status(500).json({ error: e.message });
  }
});

// Cambia SOLO el reto actual en SQLite sin regenerar el diario ni enviar correo
app.post('/api/challenge/reroll', requireAuth, async (req, res) => {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    const current = db.getLatestEdition();
    const content = (current && current.content) ? { ...current.content } : {};

    const requestedType = req.body && req.body.type;
    const requestedDifficulty = req.body && req.body.difficulty;
    const order = ['wordsearch', 'sudoku', 'wordle', 'pips', 'crossword'];
    const currentType = content.challenge && content.challenge.type;

    const nextType = (requestedType && requestedType !== 'random')
      ? requestedType
      : order[(order.indexOf(currentType) + 1) % order.length];

    const newChallenge = await games.generateChallengeByType(nextType, {
      difficulty: requestedDifficulty
    });
    content.challenge = newChallenge;
    content.crossword = newChallenge.type === 'crossword' ? newChallenge : null;

    db.saveEdition(todayStr, content);
    res.json({ challenge: newChallenge });
  } catch (e) {
    console.error('❌ Error en POST /api/challenge/reroll:', e);
    res.status(500).json({ error: e.message });
  }
});

// Archivos estáticos protegidos por Logto
app.use('/', requireAuth, express.static(path.join(__dirname, '../public')));

// Cron diario (por defecto a las 6:00 AM)
cron.schedule(process.env.CRON_SCHEDULE || '0 6 * * *', () => {
  generateDailyEdition().catch(console.error);
});

app.listen(PORT, () => {
  console.log(`🗞️ Morning Journal corriendo en puerto ${PORT}`);
});
