const TOKEN = 'f9LHodD0cOJzxAQnPM7jAu6sYfm8DxGtBRWtzKFp__NzH7p6Bsu-s2hCzMZYrx_Q9gYIc9vCIYXWKMnbfeWR';
const API_BASE = 'https://botapi.max.ru';

async function api(method, path, { query = {}, body } = {}) {
  const url = new URL(`${API_BASE}${path}`);
  url.searchParams.set('access_token', TOKEN);
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== null) url.searchParams.set(key, String(value));
  }

  const res = await fetch(url, {
    method,
    headers: body ? { 'Content-Type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = data && data.message ? data.message : `HTTP ${res.status}`;
    throw new Error(`MAX API ${path} failed: ${message}`);
  }
  return data;
}

async function sendStartMessage(userId, chatId) {
  const body = {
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
                web_app: 'https://max-app-backend-main.layero.app',
                url: 'https://max-app-backend-main.layero.app',
              },
            ],
          ],
        },
      },
    ],
  };

  const query = userId ? { user_id: userId } : { chat_id: chatId };
  await api('POST', '/messages', { query, body });
}

async function handleUpdate(update) {
  const message = update.message || (update.callback && update.callback.message);
  const text =
    (message && message.body && message.body.text) ||
    (update.message && update.message.text) ||
    '';

  const cmd = typeof text === 'string' ? text.trim().split(/\s+/)[0].toLowerCase() : '';
  if (cmd !== '/start' && !cmd.startsWith('/start@')) return;

  const userId =
    (message && message.sender && message.sender.user_id) ||
    (update.user && update.user.user_id);
  const chatId =
    (message && message.recipient && message.recipient.chat_id) ||
    (update.chat_id);

  if (!userId && !chatId) return;
  await sendStartMessage(userId, chatId);
}

async function pollUpdates() {
  let marker = undefined;
  console.log('MAX bot polling started');

  while (true) {
    try {
      const data = await api('GET', '/updates', {
        query: { timeout: 30, marker, limit: 100 },
      });

      const updates = Array.isArray(data.updates) ? data.updates : [];
      for (const update of updates) {
        try {
          await handleUpdate(update);
        } catch (err) {
          console.error('Failed to handle update:', err.message);
        }
      }

      if (data.marker !== undefined && data.marker !== null) {
        marker = data.marker;
      }
    } catch (err) {
      console.error('MAX polling error:', err.message);
      await new Promise((resolve) => setTimeout(resolve, 3000));
    }
  }
}

pollUpdates();