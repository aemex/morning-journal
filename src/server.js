require('dotenv').config();
const express = require('express');
const session = require('express-session');
const cron = require('node-cron');
const { handleAuthRoutes, createLogtoExpressMiddleware } = require('@logto/express');
const db = require('./db');
const { generateDailyEdition } = require('./generator');
const games = require('./games');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static('public'));

const logtoConfig = {
  appId: process.env.LOGTO_APP_ID,
  appSecret: process.env.LOGTO_APP_SECRET,
  endpoint: process.env.LOGTO_ENDPOINT,
  baseUrl: process.env.APP_URL,
  cookieSecret: process.env.COOKIE_SECRET || 'morning-journal-secret-key-change-me',
  cookieSecure: process.env.NODE_ENV === 'production' || (process.env.APP_URL || '').startsWith('https://'),
};

app.use(
  session({
    secret: logtoConfig.cookieSecret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      secure: logtoConfig.cookieSecure,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    },
  })
);

app.use(handleAuthRoutes(logtoConfig));

const requireAuth = createLogtoExpressMiddleware(logtoConfig, {
  getUserInfo: false,
});

function ensureAuthenticated(req, res, next) {
  if (!req.logtoUser || !req.logtoUser.isAuthenticated) {
    if (req.path.startsWith('/api/')) {
      return res.status(401).json({ error: 'No autenticado' });
    }
    return res.redirect('/logto/sign-in');
  }
  next();
}

app.get('/api/edition', requireAuth, ensureAuthenticated, async (req, res) => {
  try {
    const todayStr = new Date().toISOString().split('T')[0];
    let edition = db.getEditionByDate ? db.getEditionByDate(todayStr) : db.getLatestEdition();

    if (!edition || edition.date !== todayStr) {
      const content = await generateDailyEdition();
      return res.json(content);
    }

    res.json(edition.content);
  } catch (e) {
    console.error('❌ Error en GET /api/edition:', e);
    res.status(500).json({ error: e.message });
  }
});

app.post('/api/regenerate', requireAuth, ensureAuthenticated, async (req, res) => {
  try {
    const content = await generateDailyEdition();
    res.json(content);
  } catch (e) {
    console.error('❌ Error en POST /api/regenerate:', e);
    res.status(500).json({ error: e.message });
  }
});

// Cambia SOLO el reto actual en SQLite sin regenerar el diario ni enviar correo
app.post('/api/challenge/reroll', requireAuth, ensureAuthenticated, async (req, res) => {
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


// Cron diario a las 07:00 (hora del servidor)
const cronSchedule = process.env.CRON_SCHEDULE || '0 7 * * *';
cron.schedule(cronSchedule, async () => {
  try {
    await generateDailyEdition();
  } catch (e) {
    console.error('❌ Error en cron diario:', e);
  }
});

app.listen(PORT, () => {
  console.log(`🗞️ Morning Journal corriendo en puerto ${PORT}`);
});
