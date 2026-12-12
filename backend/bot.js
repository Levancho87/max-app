const BOT_TOKEN = process.env.BOT_TOKEN;
const API_BASE = 'https://platform-api2.max.ru';

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function sendStartMessage(chatId) {
  const response = await fetch(`${API_BASE}/messages`, {
    method: 'POST',
    headers: {
      'Authorization': BOT_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку ниже!',
      chat_id: chatId,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`Send message failed: ${response.status} ${errorText}`);
  }
}

async function pollUpdates() {
  if (!BOT_TOKEN) {
    throw new Error('BOT_TOKEN is not set');
  }

  let marker;

  while (true) {
    try {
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
        const errorText = await response.text().catch(() => '');
        console.error(`Updates request failed: ${response.status} ${errorText}`);
        await sleep(1000);
        continue;
      }

      const data = await response.json();
      const updates = Array.isArray(data.updates) ? data.updates : [];

      for (const update of updates) {
        if (update?.type !== 'message_created') {
          continue;
        }

        const text = update?.message?.body?.text ?? update?.message?.text;
        if (text !== '/start') {
          continue;
        }

        const chatId = update?.message?.recipient?.chat_id;
        if (!chatId) {
          continue;
        }

        await sendStartMessage(chatId);
      }

      if (data.marker !== undefined && data.marker !== null) {
        marker = data.marker;
      }
    } catch (error) {
      console.error('Polling error:', error);
      await sleep(1000);
    }
  }
}

pollUpdates().catch((error) => {
  console.error('Fatal polling error:', error);
  process.exit(1);
});
