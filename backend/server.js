const express = require('express');
const cors = require('cors');

const app = express();
app.use(cors());
app.use(express.json());

// Временное хранилище запросов
let requests = [];

// API для получения всех запросов
app.get('/api/requests', (req, res) => {
  res.json(requests);
});

// API для создания нового запроса
app.post('/api/requests', (req, res) => {
  const { title, price } = req.body;
  const newRequest = { id: Date.now(), title, price, votes: 0 };
  requests.push(newRequest);
  res.status(201).json(newRequest);
});

// API для голосования
app.post('/api/requests/:id/vote', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (request) {
    request.votes += 1;
    res.json(request);
  } else {
    res.status(404).json({ error: 'Запрос не найден' });
  }
});

// Запуск сервера на порту, который дает Layero
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API server is running on port ${PORT}`);
});