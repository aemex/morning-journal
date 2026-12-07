const { google } = require('googleapis');
const { ImapFlow } = require('imapflow');
const { simpleParser } = require('mailparser');
const Parser = require('rss-parser');
const rssParser = new Parser();

// 1. Clima vía Open-Meteo (Gratis, sin API key)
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

// 2. Google Calendar (Incluye tareas sincronizadas de OpenToDo)
async function fetchCalendarEvents() {
  if (!process.env.GOOGLE_REFRESH_TOKEN) return [];
  try {
    const oauth2Client = new google.auth.OAuth2(
      process.env.GOOGLE_CLIENT_ID,
      process.env.GOOGLE_CLIENT_SECRET
    );
    oauth2Client.setCredentials({ refresh_token: process.env.GOOGLE_REFRESH_TOKEN });
    const calendar = google.calendar({ version: 'v3', auth: oauth2Client });

    const startOfDay = new Date();
    startOfDay.setHours(0, 0, 0, 0);
    const endOfDay = new Date();
    endOfDay.setHours(23, 59, 59, 999);

    const calendarIds = (process.env.GOOGLE_CALENDAR_IDS || 'primary').split(',');
    let allEvents = [];

    for (const calId of calendarIds) {
      const res = await calendar.events.list({
        calendarId: calId.trim(),
        timeMin: startOfDay.toISOString(),
        timeMax: endOfDay.toISOString(),
        singleEvents: true,
        orderBy: 'startTime',
      });
      const items = (res.data.items || []).map(ev => ({
        calendar: calId.trim(),
        summary: ev.summary || '(Sin título)',
        start: ev.start.dateTime || 'Todo el día',
        description: ev.description ? ev.description.slice(0, 150) : ''
      }));
      allEvents = allEvents.concat(items);
    }
    return allEvents;
  } catch (e) {
    console.error('Error Google Calendar:', e.message);
    return [];
  }
}

// 3. Correos IMAP (Gmail, Outlook, Zoho)
async function fetchUnreadEmails() {
  if (!process.env.IMAP_ACCOUNTS) return [];
  const accounts = JSON.parse(process.env.IMAP_ACCOUNTS);
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  let emails = [];

  for (const acc of accounts) {
    const client = new ImapFlow({
      host: acc.host,
      port: acc.port || 993,
      secure: true,
      auth: { user: acc.user, pass: acc.pass },
      logger: false
    });

    try {
      await client.connect();
      let lock = await client.getMailboxLock('INBOX');
      try {
        const messages = client.fetch({ seen: false, since: yesterday }, { source: true });
        for await (let msg of messages) {
          const parsed = await simpleParser(msg.source);
          emails.push({
            account: acc.label || acc.user,
            from: parsed.from?.text || 'Desconocido',
            subject: parsed.subject || '(Sin asunto)',
            snippet: (parsed.text || '').replace(/\s+/g, ' ').slice(0, 250)
          });
        }
      } finally {
        lock.release();
      }
      await client.logout();
    } catch (e) {
      console.error(`Error IMAP (${acc.user}):`, e.message);
    }
  }
  return emails.slice(0, 25); // Limitar a los 25 más recientes
}

// 4. Noticias RSS (Le Monde y NYTimes)
async function fetchNews() {
  const feeds = [
    { source: 'Le Monde', url: 'https://www.lemonde.fr/rss/une.xml' },
    { source: 'NYTimes', url: 'https://rss.nytimes.com/services/xml/rss/nyt/World.xml' },
    { source: 'NYTimes Tech', url: 'https://rss.nytimes.com/services/xml/rss/nyt/Technology.xml' }
  ];
  let headlines = [];

  for (const f of feeds) {
    try {
      const feed = await rssParser.parseURL(f.url);
      feed.items.slice(0, 8).forEach(item => {
        headlines.push({
          source: f.source,
          title: item.title,
          summary: (item.contentSnippet || '').slice(0, 200),
          link: item.link
        });
      });
    } catch (e) {
      console.error(`Error RSS ${f.source}:`, e.message);
    }
  }
  return headlines;
}

module.exports = { fetchWeather, fetchCalendarEvents, fetchUnreadEmails, fetchNews };
