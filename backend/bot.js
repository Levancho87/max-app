process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0';

const BOT_TOKEN = process.env.BOT_TOKEN;
const API_BASE = 'https://platform-api2.max.ru';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendStartMessage(chatId) {
  console.log(`[ОТПРАВКА] Отправляю сообщение в чат ${chatId}...`);
  try {
    // chat_id передается в URL, а не в теле
    const response = await fetch(`${API_BASE}/messages?chat_id=${chatId}`, {
      method: 'POST',
      headers: {
        'Authorization': BOT_TOKEN,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку ниже!',
      }),
    });

    if (!response.ok) {
      const errorText = await response.text().catch(() => '');
      console.error(`[ОШИБКА ОТПРАВКИ] ${response.status} ${errorText}`);
    } else {
      console.log(`[УСПЕХ] Сообщение отправлено!`);
    }
  } catch (error) {
    console.error(`[СЕТЕВАЯ ОШИБКА]`, error);
  }
}

async function pollUpdates() {
  if (!BOT_TOKEN) {
    throw new Error('BOT_TOKEN is not set');
  }

  let marker;

  while (true) {
    try {
      console.log('[ЦИКЛ] Делаю запрос к MAX (ожидание сообщений)...');
      const url = new URL(`${API_BASE}/updates`);
      url.searchParams.set('timeout', '30');
      if (marker !== undefined && marker !== null) {
        url.searchParams.set('marker', marker);
      }

      const response = await fetch(url.toString(), {
        method: 'GET',
        headers: {
          'Authorization': BOT_TOKEN,
        },
      });

      if (!response.ok) {
        console.error(`[ОШИБКА ЗАПРОСА] ${response.status}`);
        await sleep(1000);
        continue;
      }

      const data = await response.json();
      const updates = Array.isArray(data.updates) ? data.updates : [];
      
      if (updates.length > 0) {
        console.log(`[ПОЛУЧЕНО СООБЩЕНИЙ]: ${updates.length}`);
      }

      for (const update of updates) {
        if (update?.update_type !== 'message_created') {
          continue;
        }

        const text = update?.message?.body?.text ?? update?.message?.text;
        console.log(`[ТЕКСТ СООБЩЕНИЯ]: "${text}"`);

        if (text !== '/start' && text !== 'start') {
          continue;
        }

        // Берем chat_id из получателя (recipient), это надежнее для личных диалогов
        const chatId = update?.message?.recipient?.chat_id;
        console.log(`[CHAT ID]: ${chatId}`);
        
        if (!chatId) {
          console.log('[ОШИБКА] Не удалось найти chat_id');
          continue;
        }

        await sendStartMessage(chatId);
      }

      if (data.marker !== undefined && data.marker !== null) {
        marker = data.marker;
      }
    } catch (error) {
      console.error('[КРИТИЧЕСКАЯ ОШИБКА ЦИКЛА]:', error);
      await sleep(1000);
    }
  }
}

pollUpdates().catch((error) => {
  console.error('Fatal polling error:', error);
  process.exit(1);
});