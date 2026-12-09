const { google } = require('googleapis');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const Parser = require('rss-parser');

const rssParser = new Parser({
  timeout: 8000,
  headers: {
    'User-Agent': 'Mozilla/5.0 (compatible; MorningJournalBot/1.0)'
  }
});

// 1. Clima vía Open-Meteo
async function fetchWeather() {
  try {
    const lat = process.env.CITY_LAT || '48.8566';
    const lon = process.env.CITY_LON || '2.3522';
    const res = await fetch(`https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&timezone=auto`);
    const data = await res.json();
    return {
      city: process.env.CITY_NAME || 'Ciudad',
      max: Math.round(data.daily.temperature_2m_max[0]),
      min: Math.round(data.daily.temperature_2m_min[0]),
      rainProb: data.daily.precipitation_probability_max[0]
    };
  } catch (e) {
    console.error('Error clima:', e.message);
    return null;
  }
}

// 2. Google Calendar: Hoy + próximos 7 días naturales
async function fetchCalendarEvents() {
  if (!process.env.GOOGLE_REFRESH_TOKEN) return [];
  try {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);

    const endOfSevenDays = new Date(startOfToday);
    endOfSevenDays.setDate(endOfSevenDays.getDate() + 7);
    endOfSevenDays.setHours(23, 59, 59, 999);

    const calendarIds = (process.env.GOOGLE_CALENDAR_IDS || 'primary').split(',');
    let allEvents = [];

    for (const calId of calendarIds) {
      const cleanId = calId.trim();
      if (!cleanId) continue;

      const res = await calendar.events.list({
        calendarId: cleanId,
        timeMin: startOfToday.toISOString(),
        timeMax: endOfSevenDays.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
        maxResults: 50,
      });

      const items = (res.data.items || [])
        .filter(ev => ev.status !== 'cancelled')
        .map(ev => {
          const rawDate = ev.start?.dateTime || ev.start?.date;
          const dateObj = new Date(rawDate);
          const isToday = dateObj.toDateString() === startOfToday.toDateString();
          const dayLabel = isToday
            ? 'Hoy'
            : dateObj.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric', month: 'short' });
          const timeLabel = ev.start?.dateTime
            ? dateObj.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' })
            : 'Todo el día';

          return {
            calendar: cleanId,
            day: dayLabel,
            time: timeLabel,
            summary: ev.summary || '(Sin título)',
            isToday
          };
        });

      console.log(`📅 Calendario [${cleanId}]: ${items.length} eventos encontrados`);
      allEvents = allEvents.concat(items);
    }

    return allEvents;
  } catch (e) {
    console.error('Error Google Calendar:', e.message);
    return [];
  }
}

// 3. Correos IMAP de los últimos 7 días (leídos y no leídos) en todas las cuentas configuradas
async function fetchWeeklyEmails() {
  if (!process.env.IMAP_ACCOUNTS) return [];
  const accounts = JSON.parse(process.env.IMAP_ACCOUNTS);
  const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
  let emails = [];

  for (const acc of accounts) {
    const client = new ImapFlow({
      host: acc.host,
      port: acc.port || 993,
      secure: true,
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      auth: { user: acc.user, pass: acc.pass },
      logger: false
    });

    try {
      await client.connect();
      let lock = await client.getMailboxLock('INBOX');
      try {
        const uids = await client.search({ since: sevenDaysAgo });
        const recentUids = uids.slice(-30);

        if (recentUids.length > 0) {
          for await (let msg of client.fetch(recentUids, { source: true })) {
            const parsed = await simpleParser(msg.source);
            emails.push({
              account: acc.label || acc.user,
              date: parsed.date ? parsed.date.toLocaleDateString('es-ES', { weekday: 'short', day: 'numeric' }) : '',
              from: (parsed.from?.text || 'Desconocido').slice(0, 60),
              subject: (parsed.subject || '(Sin asunto)').slice(0, 100),
              snippet: (parsed.text || '').replace(/\s+/g, ' ').slice(0, 180)
            });
          }
        }
      } finally {
        lock.release();
      }
      await client.logout();
    } catch (e) {
      console.error(`Error IMAP (${acc.user}):`, e.message);
    }
  }
  return emails.reverse();
}

// 4. Noticias RSS: Le Monde, NYTimes, El País y Latinoamérica (BBC Mundo + El País América)
async function fetchNews() {
  const feeds = [
    { source: 'Le Monde', url: 'https://www.lemonde.fr/rss/une.xml' },
    { source: 'NYTimes', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml' },
    { source: 'El País', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/portada.xml' },
    { source: 'El País América', url: 'https://feeds.elpais.com/mrss-s/pages/ep/site/elpais.com/section/america/portada.xml' },
    { source: 'BBC Mundo', url: 'https://feeds.bbci.co.uk/mundo/rss.xml' }
  ];

  let headlines = [];

  for (const f of feeds) {
    try {
      const feed = await rssParser.parseURL(f.url);
      const items = (feed.items || []).slice(0, 3).map(item => ({
        source: f.source,
        title: item.title,
        summary: (item.contentSnippet || item.content || '').replace(/<[^>]*>/g, '').trim().slice(0, 160),
        link: item.link
      }));
      console.log(`📰 RSS [${f.source}]: ${items.length} titulares`);
      headlines = headlines.concat(items);
    } catch (e) {
      console.error(`Error RSS ${f.source}:`, e.message);
    }
  }

  return headlines;
}

module.exports = { fetchWeather, fetchCalendarEvents, fetchWeeklyEmails, fetchNews };
