const express = require('express');
const cors = require('cors');
const { handleUpdate } = require('./bot');

const app = express();

app.use(cors());
app.use(express.json({ limit: '1mb' }));

const WEBHOOK_SECRET = process.env.MAX_BOT_SECRET;

app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.originalUrl}`);
  next();
});

app.post('/webhook', (req, res) => {
  console.log('[webhook] Входящее обновление:', JSON.stringify(req.body));

  if (WEBHOOK_SECRET) {
    const secret = req.get('X-Max-Bot-Api-Secret');
    if (secret !== WEBHOOK_SECRET) {
      console.warn('[webhook] Неверный или отсутствующий секретный заголовок');
      return res.status(401).json({ error: 'Unauthorized' });
    }
  }

  res.status(200).json({ ok: true });

  handleUpdate(req.body).catch((err) => {
    console.error('[webhook] Ошибка обработки обновления:', err.message);
  });
});

let requests = [];

app.get('/api/requests', (req, res) => {
  res.json(requests);
});

app.post('/api/requests', (req, res) => {
  const { title, price } = req.body;
  const newRequest = {
    id: Date.now(),
    title,
    price,
    votes: 0,
  };
  requests.push(newRequest);
  res.status(201).json(newRequest);
});

app.post('/api/requests/:id/vote', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find((item) => item.id === id);

  if (!request) {
    return res.status(404).json({ error: 'Request not found' });
  }

  request.votes += 1;
  res.json(request);
});

// Настройка порта для Layero
const PORT = process.env.PORT || 3001;
app.listen(PORT, '0.0.0.0', () => {
  console.log(`Server is running on port ${PORT}`);
});
