async function handleUpdate(update) {
  const text = update && update.message && (update.message.body?.text ?? update.message.text);
  if (typeof text !== 'string' || text.trim() !== '/start') {
    return;
  }

  const chatId = update.message?.recipient?.chat_id;
  if (!chatId || !process.env.BOT_TOKEN) {
    return;
  }

  const response = await fetch('https://platform-api2.max.ru/messages', {
    method: 'POST',
    headers: {
      'Authorization': process.env.BOT_TOKEN,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      text: 'Привет! Я помогу тебе узнать мнение друзей о твоей покупке. Нажми кнопку ниже!',
      chat_id: chatId,
    }),
  });

  if (!response.ok) {
    const errorText = await response.text().catch(() => '');
    throw new Error(`MAX API error: ${response.status} ${errorText}`);
  }
}

module.exports = { handleUpdate };
