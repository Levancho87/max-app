const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use('/uploads', express.static(uploadsDir));

const storage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname) || '.jpg';
    cb(null, `${Date.now()}-${Math.round(Math.random() * 1e9)}${ext}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Можно загружать только изображения'));
    }
  },
});

let requests = [];
let nextRequestId = Date.now();
let nextCommentId = Date.now();

const findRequest = (id) => requests.find((item) => String(item.id) === String(id));

const isCreator = (request, userId) =>
  userId !== undefined &&
  userId !== null &&
  request.creatorId !== undefined &&
  request.creatorId !== null &&
  String(userId) === String(request.creatorId);

app.get('/api/requests', (req, res) => {
  const sorted = [...requests].sort((a, b) => Number(b.id) - Number(a.id));
  res.json(sorted);
});

app.post('/api/requests', upload.single('image'), (req, res) => {
  const { title, price, creatorId } = req.body || {};

  if (!title || !String(title).trim()) {
    return res.status(400).json({ error: 'Не указано название' });
  }

  const newRequest = {
    id: nextRequestId++,
    creatorId: creatorId !== undefined ? creatorId : null,
    title: String(title).trim(),
    price: price !== undefined ? String(price).trim() : '',
    imageUrl: req.file ? req.file.filename : null,
    approve_votes: 0,
    reject_votes: 0,
    adminLink: null,
    voters: [],
    comments: [],
  };

  requests.push(newRequest);
  res.status(201).json(newRequest);
});

app.post('/api/requests/:id/vote', (req, res) => {
  const request = findRequest(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { type, userId } = req.body || {};

  if (type !== 'approve' && type !== 'reject') {
    return res.status(400).json({ error: 'Неверный тип голоса' });
  }

  if (userId === undefined || userId === null || userId === '') {
    return res.status(400).json({ error: 'Не указан пользователь' });
  }

  if (request.voters.some((voter) => String(voter) === String(userId))) {
    return res.status(400).json({ error: 'Вы уже голосовали!' });
  }

  if (type === 'approve') {
    request.approve_votes += 1;
  } else {
    request.reject_votes += 1;
  }

  request.voters.push(userId);
  res.json(request);
});

app.post('/api/requests/:id/admin-link', (req, res) => {
  const request = findRequest(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { link, userId } = req.body || {};
  if (!isCreator(request, userId)) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }

  const trimmed = typeof link === 'string' ? link.trim() : '';
  request.adminLink = trimmed || null;
  res.json(request);
});

app.delete('/api/requests/:id/admin-link', (req, res) => {
  const request = findRequest(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { userId } = req.body || {};
  if (!isCreator(request, userId)) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }

  request.adminLink = null;
  res.json(request);
});

app.post('/api/requests/:id/comments', (req, res) => {
  const request = findRequest(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { text, author } = req.body || {};
  const trimmed = typeof text === 'string' ? text.trim() : '';
  if (!trimmed) {
    return res.status(400).json({ error: 'Пустой комментарий' });
  }

  request.comments.push({
    id: nextCommentId++,
    text: trimmed,
    author: author ? String(author) : 'Гость',
  });

  res.status(201).json(request);
});

app.delete('/api/requests/:id/comments/:commentId', (req, res) => {
  const request = findRequest(req.params.id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { userId } = req.body || {};
  if (!isCreator(request, userId)) {
    return res.status(403).json({ error: 'Доступ запрещён' });
  }

  const index = request.comments.findIndex(
    (comment) => String(comment.id) === String(req.params.commentId),
  );
  if (index === -1) {
    return res.status(404).json({ error: 'Комментарий не найден' });
  }

  request.comments.splice(index, 1);
  res.json(request);
});

app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message || 'Ошибка запроса' });
  }
  next();
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API server is running on port ${PORT}`);
});
