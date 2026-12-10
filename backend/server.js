const express = require('express');
const cors = require('cors');
require('./bot');

const app = express();

app.use(cors());
app.use(express.json());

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