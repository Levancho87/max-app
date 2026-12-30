const https = require('https');
const fs = require('fs');
const path = require('path');
const tls = require('tls');

const ca = [
  ...tls.rootCertificates,
  fs.readFileSync(path.join(__dirname, 'certs', 'russian_trusted_root_ca.pem')),
  fs.readFileSync(path.join(__dirname, 'certs', 'russian_trusted_sub_ca.pem')),
];

function httpsFetch(url, options = {}) {
  return new Promise((resolve, reject) => {
    const u = new URL(url);
    const req = https.request(
      {
        hostname: u.hostname,
        port: u.port || 443,
        path: u.pathname + u.search,
        method: options.method || 'GET',
        headers: options.headers || {},
        ca,
      },
      (res) => {
        let data = '';
        res.on('data', (chunk) => (data += chunk));
        res.on('end', () => {
          resolve({
            ok: res.statusCode >= 200 && res.statusCode < 300,
            status: res.statusCode,
            text: async () => data,
            json: async () => JSON.parse(data),
          });
        });
      },
    );
    req.on('error', reject);
    if (options.body) req.write(options.body);
    req.end();
  });
}

const BOT_TOKEN = process.env.BOT_TOKEN;
const API_BASE = 'https://platform-api2.max.ru';
const BOT_USERNAME = 'se14054845_1_bot';
const SAVE_USER_URL = 'https://max-app-backend.layero.app/api/users';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveUser(userId, chatId, firstName) {
  if (!userId || !chatId) return;

  try {
    const res = await httpsFetch(SAVE_USER_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-bot-token': BOT_TOKEN,
      },
      body: JSON.stringify({
        userId: String(userId),
        chatId: String(chatId),
        firstName: firstName || '',
      }),
    });

    if (!res.ok) {
      const text = await res.text().catch(() => '');
      console.error('[SAVE USER ERROR]', res.status, text);
    } else {
      console.log(`[USER] Сохранён ${userId} → chat ${chatId}`);
    }
  } catch (error) {
    console.error('[SAVE USER NETWORK ERROR]', error);
  }
}

async function sendText(chatId, body) {
  return httpsFetch(`${API_BASE}/messages?chat_id=${chatId}`, {
    method: 'POST',
    headers: {
      Authorization: BOT_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

async function sendStartMessage(chatId) {
  try {
    const withAppButton = {
      text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку ниже!',
      attachments: [
        {
          type: 'inline_keyboard',
          payload: {
            buttons: [
              [
                {
                  type: 'open_app',
                  text: 'Открыть Совет Друзей',
                  web_app: BOT_USERNAME,
                },
              ],
            ],
          },
        },
      ],
    };

    let response = await sendText(chatId, withAppButton);

    if (!response.ok) {
      const errText = await response.text().catch(() => '');
      console.error(`[OPEN_APP FAILED] ${response.status} ${errText}`);

      const fallback = {
        text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку «Открыть» внизу чата.',
      };

      response = await sendText(chatId, fallback);
    }

    if (!response.ok) {
      const text = await response.text().catch(() => '');
      console.error(`[ОШИБКА ОТПРАВКИ] ${response.status} ${text}`);
    } else {
      console.log('[УСПЕХ] Сообщение отправлено!');
    }
  } catch (error) {
    console.error('[СЕТЕВАЯ ОШИБКА]', error);
  }
}

async function pollUpdates() {
  if (!BOT_TOKEN) {
    console.error('BOT_TOKEN is not set');
    return;
  }

  let marker;
  while (true) {
    try {
      const url = new URL(`${API_BASE}/updates`);
      url.searchParams.set('timeout', '30');
      if (marker) url.searchParams.set('marker', marker);

      const response = await httpsFetch(url.toString(), {
        headers: { Authorization: BOT_TOKEN },
      });

      if (!response.ok) {
        const text = await response.text().catch(() => '');
        console.error(`[POLL ERROR] ${response.status} ${text}`);
        await sleep(3000);
        continue;
      }

      const data = await response.json();
      const updates = Array.isArray(data.updates) ? data.updates : [];

      for (const update of updates) {
        if (update?.update_type !== 'message_created') continue;

        const rawText = update?.message?.body?.text || '';
        const text = String(rawText).trim().toLowerCase();
        console.log(`[MESSAGE] "${rawText}"`);

        if (text !== '/start' && text !== 'start') continue;

        const chatId =
          update?.message?.recipient?.chat_id ||
          update?.message?.sender?.user_id;
        const userId = update?.message?.sender?.user_id;
        const firstName = update?.message?.sender?.first_name || '';

        if (chatId) await sendStartMessage(chatId);
        if (userId && chatId) await saveUser(userId, chatId, firstName);
      }

      if (data.marker) marker = data.marker;
    } catch (error) {
      console.error('[POLL CATCH]', error);
      await sleep(3000);
    }
  }
}

pollUpdates();