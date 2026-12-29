process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const BOT_TOKEN = process.env.BOT_TOKEN;
const API_BASE = 'https://platform-api2.max.ru';

// Ссылка на твое мини-приложение (Layero)
const WEB_APP_URL = 'https://max-app-backend.layero.app';

// Эндпоинт Layero для сохранения пользователей
const SAVE_USER_URL = 'https://max-app-backend.layero.app/api/users';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function saveUser(userId, chatId, firstName) {
  if (!userId || !chatId) return;

  try {
    const res = await fetch(SAVE_USER_URL, {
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

async function sendStartMessage(chatId) {
  try {
    const response = await fetch(`${API_BASE}/messages?chat_id=${chatId}`, {
      method: 'POST',
      headers: {
        Authorization: BOT_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку ниже!',
        attachments: [
          {
            type: 'inline_keyboard',
            payload: {
              buttons: [
                [
                  {
                    type: 'link',
                    text: 'Открыть Совет Друзей',
                    url: WEB_APP_URL,
                  },
                ],
              ],
            },
          },
        ],
      }),
    });

    if (!response.ok) {
      console.error(`[ОШИБКА ОТПРАВКИ] ${response.status}`);
    } else {
      console.log(`[УСПЕХ] Сообщение с кнопкой отправлено!`);
    }
  } catch (error) {
    console.error(`[СЕТЕВАЯ ОШИБКА]`, error);
  }
}

async function pollUpdates() {
  let marker;
  while (true) {
    try {
      const url = new URL(`${API_BASE}/updates`);
      url.searchParams.set('timeout', '30');
      if (marker) url.searchParams.set('marker', marker);

      const response = await fetch(url.toString(), {
        headers: { Authorization: BOT_TOKEN },
      });

      const data = await response.json();
      const updates = Array.isArray(data.updates) ? data.updates : [];

      for (const update of updates) {
        if (update?.update_type !== 'message_created') continue;

        const text = update?.message?.body?.text;
        if (text !== '/start' && text !== 'start') continue;

        const chatId =
          update?.message?.recipient?.chat_id ||
          update?.message?.sender?.user_id;

        const userId = update?.message?.sender?.user_id;
        const firstName = update?.message?.sender?.first_name || '';

        if (userId && chatId) {
          await saveUser(userId, chatId, firstName);
        }

        if (chatId) await sendStartMessage(chatId);
      }

      if (data.marker) marker = data.marker;
    } catch (error) {
      await sleep(1000);
    }
  }
}

pollUpdates();