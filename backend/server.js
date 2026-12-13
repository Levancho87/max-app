const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// Папка для загруженных картинок
const uploadsDir = path.join(__dirname, 'uploads');
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}

// Отдаём загруженные файлы статикой
app.use('/uploads', express.static(uploadsDir));

// Настройка приёма файлов через multer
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

// Храним заявки в памяти
let requests = [];

// API для получения списка заявок
app.get('/api/requests', (req, res) => {
  res.json(requests);
});

// Начальный набор реакций для комментария
const createReactions = () => ({
  '👍': { count: 0, reactedUsers: [] },
  '❤️': { count: 0, reactedUsers: [] },
  '😂': { count: 0, reactedUsers: [] },
  '🔥': { count: 0, reactedUsers: [] },
  '😮': { count: 0, reactedUsers: [] },
  '😢': { count: 0, reactedUsers: [] },
});

// API для создания заявки с картинкой
app.post('/api/requests', upload.single('image'), (req, res) => {
  const { title, price, pinnedComment, creatorId } = req.body;
  const imageUrl = req.file ? req.file.filename : null;
  const newRequest = {
    id: Date.now(),
    title,
    price,
    imageUrl,
    approve_votes: 0,
    reject_votes: 0,
    pinnedComment: pinnedComment && pinnedComment !== 'null' ? pinnedComment : null,
    adminLink: null,
    creatorId: creatorId || null,
    comments: [],
    voters: [],
  };
  requests.push(newRequest);
  res.status(201).json(newRequest);
});

// API для голосования
app.post('/api/requests/:id/vote', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (request) {
    const { type, userId } = req.body || {};
    if (userId && request.voters.includes(userId)) {
      return res.status(400).json({ error: 'Вы уже голосовали!' });
    }
    if (type === 'approve') {
      request.approve_votes += 1;
    } else if (type === 'reject') {
      request.reject_votes += 1;
    }
    if (userId) {
      request.voters.push(userId);
    }
    res.json(request);
  } else {
    res.status(404).json({ error: 'Заявка не найдена' });
  }
});

// API для добавления комментария
app.post('/api/requests/:id/comments', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (request) {
    const { text, author } = req.body || {};
    request.comments.push({
      id: Date.now(),
      text,
      author,
      reactions: createReactions(),
    });
    res.status(201).json(request);
  } else {
    res.status(404).json({ error: 'Заявка не найдена' });
  }
});

// API для постановки/снятия реакции на комментарий
app.post('/api/requests/:id/comments/:commentId/reaction', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const comment = request.comments.find(c => String(c.id) === String(req.params.commentId));
  if (!comment) {
    return res.status(404).json({ error: 'Комментарий не найден' });
  }

  const { emoji, userId } = req.body || {};
  if (!emoji || !comment.reactions[emoji]) {
    return res.status(400).json({ error: 'Недопустимая реакция' });
  }
  if (!userId && userId !== 0) {
    return res.status(400).json({ error: 'Не указан пользователь' });
  }

  const reaction = comment.reactions[emoji];
  const reactedUsers = reaction.reactedUsers || [];
  const index = reactedUsers.findIndex(u => String(u) === String(userId));

  if (index !== -1) {
    // Пользователь уже ставил такую реакцию — снимаем
    reactedUsers.splice(index, 1);
    reaction.count = Math.max(0, reaction.count - 1);
  } else {
    // Ставит впервые — добавляем
    reactedUsers.push(userId);
    reaction.count += 1;
  }
  reaction.reactedUsers = reactedUsers;

  res.json(request);
});

// API для прикрепления/изменения ссылки администратора
app.post('/api/requests/:id/admin-link', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { link, userId } = req.body || {};
  if (userId === undefined || String(userId) !== String(request.creatorId)) {
    return res.status(403).json({ error: 'Доступ запрещен' });
  }

  request.adminLink = link ? link : null;
  res.json(request);
});

// API для удаления ссылки администратора
app.delete('/api/requests/:id/admin-link', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { userId } = req.body || {};
  if (userId === undefined || String(userId) !== String(request.creatorId)) {
    return res.status(403).json({ error: 'Доступ запрещен' });
  }

  request.adminLink = null;
  res.json(request);
});

// API для удаления комментария
app.delete('/api/requests/:id/comments/:commentId', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (!request) {
    return res.status(404).json({ error: 'Заявка не найдена' });
  }

  const { userId } = req.body || {};
  if (userId === undefined || String(userId) !== String(request.creatorId)) {
    return res.status(403).json({ error: 'Доступ запрещен' });
  }

  const index = request.comments.findIndex(
    (c) => String(c.id) === String(req.params.commentId),
  );
  if (index === -1) {
    return res.status(404).json({ error: 'Комментарий не найден' });
  }

  request.comments.splice(index, 1);
  res.json(request);
});

// API для обновления закрепленной ссылки администратора
app.put('/api/requests/:id/pinned', (req, res) => {
  const id = Number(req.params.id);
  const request = requests.find(r => r.id === id);
  if (request) {
    const { pinnedComment } = req.body || {};
    request.pinnedComment = pinnedComment ? pinnedComment : null;
    res.json(request);
  } else {
    res.status(404).json({ error: 'Заявка не найдена' });
  }
});

// Запускаем сервер на порту, который выдаёт Layero
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`API server is running on port ${PORT}`);
});
