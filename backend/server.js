const express = require('express');
const cors = require('cors');
const { handleUpdate } = require('./bot');

const app = express();

app.use(cors());
app.use(express.json());

app.get('/api/requests', (req, res) => {
  res.json([]);
});

app.post('/webhook', (req, res) => {
  res.sendStatus(200);
  handleUpdate(req.body).catch((error) => {
    console.error('Webhook handling error:', error);
  });
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`Server is running on port ${PORT}`);
});
