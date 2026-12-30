const express = require('express');
const cors = require('cors');
const multer = require('multer');
const { initializeApp, cert } = require('firebase-admin/app');
const { getDatabase } = require('firebase-admin/database');
const fs = require('fs');
const path = require('path');
const tls = require('tls');
const { Agent, fetch: undiciFetch } = require('undici');

const secureAgent = new Agent({
  connect: {
    ca: [
      ...tls.rootCertificates,
      fs.readFileSync(
        path.join(__dirname, 'certs', 'russian_trusted_root_ca.pem'),
      ),
      fs.readFileSync(
        path.join(__dirname, 'certs', 'russian_trusted_sub_ca.pem'),
      ),
    ],
  },
});

const secureFetch = (url, options = {}) =>
  undiciFetch(url, { ...options, dispatcher: secureAgent });

const app = express();
app.use(cors());
app.use(express.json());

const FIREBASE_URL =
  process.env.FIREBASE_URL ||
  'https://sovet-druzei-default-rtdb.firebaseio.com';

const BOT_TOKEN = process.env.BOT_TOKEN;
const BOT_API_BASE = 'https://platform-api2.max.ru';

const VOTE_DURATION_MS = 48 * 60 * 60 * 1000;

const TOP_LIMIT = 100;
const IMAGE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CLEANUP_INTERVAL_MS = 60 * 60 * 1000;

const RECENT_DAYS = 7;
const RECENT_MS = RECENT_DAYS * 24 * 60 * 60 * 1000;

const COMMENT_COOLDOWN_MS = 5000;

const MAX_TITLE_LENGTH = 100;
const MAX_PRICE_LENGTH = 20;
const MAX_COMMENT_LENGTH = 500;

const ADMIN_IDS = (process.env.ADMIN_IDS || '')
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean);

const isAdmin = (userId) =>
  userId !== undefined &&
  userId !== null &&
  ADMIN_IDS.includes(String(userId).trim());

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024 },
  fileFilter: (req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Можно загружать только изображения'));
    }
  },
});

// --- ФИЛЬТР НЕЦЕНЗУРНОЙ ЛЕКСИКИ ---
const normalizeForFilter = (str) =>
  String(str)
    .toLowerCase()
    .replace(/[a@]/g, 'а')
    .replace(/e/g, 'е')
    .replace(/o/g, 'о')
    .replace(/p/g, 'р')
    .replace(/c/g, 'с')
    .replace(/x/g, 'х')
    .replace(/y/g, 'у')
    .replace(/k/g, 'к')
    .replace(/m/g, 'м')
    .replace(/t/g, 'т')
    .replace(/h/g, 'н')
    .replace(/b/g, 'в');

const PROFANITY_PATTERNS = [
  /ху[йяеёи][а-яё]*/i,
  /пизд[а-яё]*/i,
  /^бля(?:дь|ть|д|т)?$/i,
  /ёб[а-яё]*/i,
  /^е[бп](?:а|у|и|ё)[а-яё]*/i,
  /^сук[аиуеё]/i,
  /^муд[ао]к/i,
  /^муд[аи]л/i,
  /гандон/i,
  /долбо[её]б/i,
  /^у[её]б[а-яё]*/i,
  /залуп[а-яё]*/i,
  /^манда[а-яё]*/i,
];

const censorWord = (word) => {
  const normalized = normalizeForFilter(word);
  const isBad = PROFANITY_PATTERNS.some((re) => re.test(normalized));
  if (!isBad) return word;
  return '*'.repeat(Math.max(3, word.length));
};

const censorText = (text) => {
  if (!text) return text;
  return String(text)
    .split(/(\s+|[.,!?;:()"'«»\-]+)/)
    .map((part) => {
      if (!part.trim() || /^[\s.,!?;:()"'«»\-]+$/.test(part)) return part;
      return censorWord(part);
    })
    .join('');
};
// ---------------------------------

// --- FIREBASE ADMIN SDK ---
let firebaseDb = null;

function getFirebaseDb() {
  if (firebaseDb) return firebaseDb;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT;
  if (!raw) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not set');
  }

  let serviceAccount;
  try {
    serviceAccount = JSON.parse(raw);
  } catch (e) {
    throw new Error('FIREBASE_SERVICE_ACCOUNT is not valid JSON');
  }

  if (serviceAccount.private_key) {
    serviceAccount.private_key = serviceAccount.private_key.replace(
      /\\n/g,
      '\n',
    );
  }

  initializeApp({
    credential: cert(serviceAccount),
    databaseURL: FIREBASE_URL,
  });

  firebaseDb = getDatabase();
  return firebaseDb;
}

async function fbGet(path) {
  const snapshot = await getFirebaseDb().ref(path).get();
  return snapshot.exists() ? snapshot.val() : null;
}

async function fbPut(path, data) {
  await getFirebaseDb().ref(path).set(data);
  return data;
}

async function fbDelete(path) {
  await getFirebaseDb().ref(path).remove();
  return true;
}
// ---------------------------------

let nextCommentId = Date.now();

const isRealUserId = (value) => {
  if (value === undefined || value === null) return false;
  const normalized = String(value).trim();
  return normalized !== '' && normalized.toLowerCase() !== 'guest';
};

const isCreator = (request, userId) =>
  isRealUserId(userId) &&
  isRealUserId(request.creatorId) &&
  String(userId).trim() === String(request.creatorId).trim();

const isCreatorOrAdmin = (request, userId) =>
  isCreator(request, userId) || isAdmin(userId);

// --- УВЕДОМЛЕНИЯ В MAX ---
const NOTIFY_COOLDOWN_MS = 60 * 1000;

async function notifyUser(userId, text) {
  try {
    if (!BOT_TOKEN) {
      console.warn('[NOTIFY] BOT_TOKEN is not set — пропускаю уведомление');
      return;
    }

    if (!isRealUserId(userId)) return;

    const key = String(userId).trim();

    const lastNotify = await fbGet(`rateLimits/notify_${key}`).catch(() => null);
    const now = Date.now();

    if (lastNotify && now - Number(lastNotify.at || 0) < NOTIFY_COOLDOWN_MS) {
      console.log(`[NOTIFY] Пропуск для ${key} (антиспам)`);
      return;
    }

    const user = await fbGet(`users/${key}`).catch(() => null);
    const chatId = user?.chatId;

    if (!chatId) {
      console.log(`[NOTIFY] Нет chatId для ${key}`);
      return;
    }

    await fbPut(`rateLimits/notify_${key}`, { at: now });

    const res = await secureFetch(
      `${BOT_API_BASE}/messages?chat_id=${encodeURIComponent(chatId)}`,
      {
        method: 'POST',
        headers: {
          Authorization: BOT_TOKEN,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ text }),
      },
    );

    if (!res.ok) {
      const errText = await res.text().catch(() => '');
      console.error(`[NOTIFY] Ошибка ${res.status}: ${errText}`);
    } else {
      console.log(`[NOTIFY] Отправлено ${key} → chat ${chatId}`);
    }
  } catch (error) {
    console.error('[NOTIFY] Ошибка:', error);
  }
}
// ---------------------------------

// --- ЛИМИТЫ НА СОЗДАНИЕ ЗАПРОСОВ ---
const DAILY_LIMIT = 3;
const MIN_INTERVAL_MS = 15 * 60 * 1000;

function todayString() {
  return new Date().toISOString().slice(0, 10);
}

async function checkRateLimit(userId) {
  if (isAdmin(userId)) {
    return { allowed: true, today: null, currentCount: 0, isAdmin: true };
  }

  if (!isRealUserId(userId)) {
    return { allowed: true, today: null, currentCount: 0 };
  }

  const key = String(userId).trim();
  const today = todayString();
  const limits = (await fbGet(`rateLimits/${key}`)) || {};

  if (limits.date !== today) {
    return { allowed: true, today, currentCount: 0 };
  }

  const count = limits.count || 0;
  const last = limits.lastCreatedAt || 0;
  const now = Date.now();

  if (count >= DAILY_LIMIT) {
    return {
      allowed: false,
      error: `Лимит: не более ${DAILY_LIMIT} запросов в день. Попробуйте завтра.`,
    };
  }

  if (last && now - last < MIN_INTERVAL_MS) {
    const waitMin = Math.ceil((MIN_INTERVAL_MS - (now - last)) / 60000);
    return {
      allowed: false,
      error: `Подождите ещё ${waitMin} мин. перед созданием нового запроса.`,
    };
  }

  return { allowed: true, today, currentCount: count };
}

async function updateRateLimit(userId, today, currentCount) {
  if (isAdmin(userId)) return;
  if (!isRealUserId(userId) || !today) return;

  const key = String(userId).trim();
  await fbPut(`rateLimits/${key}`, {
    date: today,
    count: (currentCount || 0) + 1,
    lastCreatedAt: Date.now(),
  });
}
// ---------------------------------

// --- АНТИСПАМ КОММЕНТАРИЕВ ---
async function checkCommentCooldown(userId) {
  if (isAdmin(userId)) {
    return { allowed: true };
  }

  if (!isRealUserId(userId)) {
    return { allowed: true };
  }

  const key = String(userId).trim();
  const last = await fbGet(`rateLimits/comment_${key}`).catch(() => null);
  const now = Date.now();

  if (last && now - Number(last.at || 0) < COMMENT_COOLDOWN_MS) {
    const waitSec = Math.ceil((COMMENT_COOLDOWN_MS - (now - last.at)) / 1000);
    return {
      allowed: false,
      error: `Слишком часто. Подождите ${waitSec} сек.`,
    };
  }

  return { allowed: true };
}

async function markCommentTime(userId) {
  if (isAdmin(userId)) return;
  if (!isRealUserId(userId)) return;
  const key = String(userId).trim();
  await fbPut(`rateLimits/comment_${key}`, { at: Date.now() }).catch(() => {});
}
// ---------------------------------

// --- ЧИСТКА СТАРЫХ КАРТИНОК ВНЕ ТОП-100 ---
let lastCleanupCheck = 0;

async function cleanupOldImages() {
  const now = Date.now();
  if (now - lastCleanupCheck < CLEANUP_INTERVAL_MS) return;
  lastCleanupCheck = now;

  try {
    const raw = await fbGet('requests');
    if (!raw) return;

    const entries = Object.values(raw);
    const score = (r) =>
      (r.approve_votes || 0) +
      (r.reject_votes || 0) +
      (r.comments ? Object.keys(r.comments).length : 0) * 2;

    const sorted = [...entries].sort((a, b) => score(b) - score(a));
    const topIds = new Set(sorted.slice(0, TOP_LIMIT).map((r) => String(r.id)));

    for (const r of entries) {
      if (!r.imageUrl) continue;
      if (topIds.has(String(r.id))) continue;

      const createdAt = Number(r.id) || 0;
      if (now - createdAt < IMAGE_TTL_MS) continue;

      await fbDelete(`images/${r.id}`).catch(() => {});
      r.imageUrl = null;
      await fbPut(`requests/${r.id}`, r).catch(() => {});
      console.log(`[CLEANUP] Удалено изображение у запроса ${r.id}`);
    }
  } catch (error) {
    console.error('[CLEANUP] Ошибка:', error);
  }
}
// ---------------------------------

function normalizeForClient(raw, viewerId) {
  if (!raw) return null;

  const comments = raw.comments ? Object.values(raw.comments) : [];
  comments.sort((a, b) => Number(a.id) - Number(b.id));

  return {
    id: raw.id,
    creatorId: raw.creatorId ?? null,
    title: raw.title ?? '',
    price: raw.price ?? '',
    imageUrl: raw.imageUrl ?? null,
    approve_votes: raw.approve_votes ?? 0,
    reject_votes: raw.reject_votes ?? 0,
    adminLink: raw.adminLink ?? null,
    deadlineAt: raw.deadlineAt ?? null,
    highlight: raw.highlight ?? null,
    comments,
    canManage: isCreatorOrAdmin(raw, viewerId),
  };
}

app.get('/api/requests', async (req, res) => {
  try {
    const viewerId = req.query.userId ? String(req.query.userId) : null;

    const raw = await fbGet('requests');
    if (!raw) return res.json([]);

    const entries = Object.values(raw);
    const now = Date.now();

    const score = (r) =>
      (r.approve_votes || 0) +
      (r.reject_votes || 0) +
      (r.comments ? Object.keys(r.comments).length : 0) * 2;

    const sortedByScore = [...entries].sort((a, b) => score(b) - score(a));
    const topIds = new Set(
      sortedByScore.slice(0, TOP_LIMIT).map((r) => String(r.id)),
    );

    const visible = entries.filter((r) => {
      const age = now - Number(r.id);
      return age < RECENT_MS || topIds.has(String(r.id));
    });

    const list = visible.map((r) => normalizeForClient(r, viewerId));
    list.sort((a, b) => Number(b.id) - Number(a.id));
    res.json(list);

    cleanupOldImages().catch(() => {});
  } catch (error) {
    console.error('GET /api/requests error:', error);
    res.status(500).json({ error: 'Не удалось загрузить запросы' });
  }
});

app.get('/api/requests/:id', async (req, res) => {
  try {
    const id = req.params.id;
    const viewerId = req.query.userId ? String(req.query.userId) : null;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });
    res.json(normalizeForClient(raw, viewerId));
  } catch (error) {
    console.error('GET /api/requests/:id error:', error);
    res.status(500).json({ error: 'Не удалось загрузить запрос' });
  }
});

app.post('/api/users', async (req, res) => {
  try {
    const token = req.headers['x-bot-token'];
    if (BOT_TOKEN && token !== BOT_TOKEN) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { userId, chatId, firstName } = req.body || {};

    if (!userId || !chatId) {
      return res.status(400).json({ error: 'userId and chatId required' });
    }

    await fbPut(`users/${String(userId).trim()}`, {
      userId: String(userId),
      chatId: String(chatId),
      firstName: firstName || '',
      updatedAt: Date.now(),
    });

    res.json({ ok: true });
  } catch (error) {
    console.error('POST /api/users error:', error);
    res.status(500).json({ error: 'Не удалось сохранить пользователя' });
  }
});

app.post('/api/requests', upload.single('image'), async (req, res) => {
  try {
    const { title, price, creatorId } = req.body || {};

    if (!title || !String(title).trim()) {
      return res.status(400).json({ error: 'Не указано название' });
    }

    const rawTitle = String(title).trim();
    if (rawTitle.length > MAX_TITLE_LENGTH) {
      return res.status(400).json({
        error: `Название слишком длинное (макс. ${MAX_TITLE_LENGTH} символов)`,
      });
    }

    const rawPrice = price !== undefined ? String(price).trim() : '';
    if (rawPrice.length > MAX_PRICE_LENGTH) {
      return res.status(400).json({
        error: `Слишком длинное значение цены (макс. ${MAX_PRICE_LENGTH} символов)`,
      });
    }

    const rate = await checkRateLimit(creatorId);
    if (!rate.allowed) {
      return res.status(429).json({ error: rate.error });
    }

    const id = Date.now();
    let imageUrl = null;

    if (req.file) {
      const mime = req.file.mimetype || 'image/jpeg';
      const base64 = req.file.buffer.toString('base64');
      await fbPut(`images/${id}`, {
        dataUrl: `data:${mime};base64,${base64}`,
      });
      imageUrl = `/api/images/${id}`;
    }

    const rawRequest = {
      id,
      creatorId: isRealUserId(creatorId) ? String(creatorId).trim() : null,
      title: censorText(rawTitle),
      price: rawPrice,
      imageUrl,
      approve_votes: 0,
      reject_votes: 0,
      adminLink: null,
      deadlineAt: Date.now() + VOTE_DURATION_MS,
      highlight: null,
      voters: {},
      comments: {},
    };

    await fbPut(`requests/${id}`, rawRequest);
    if (!rate.isAdmin) {
      await updateRateLimit(creatorId, rate.today, rate.currentCount);
    }

    res.status(201).json(normalizeForClient(rawRequest, creatorId));
  } catch (error) {
    console.error('POST /api/requests error:', error);
    res.status(500).json({ error: 'Не удалось создать запрос' });
  }
});

app.get('/api/images/:id', async (req, res) => {
  try {
    const img = await fbGet(`images/${req.params.id}`);
    if (!img || !img.dataUrl) return res.status(404).send('Not found');

    const match = /^data:(image\/[a-zA-Z0-9.+-]+);base64,(.+)$/.exec(
      img.dataUrl,
    );
    if (!match) return res.status(404).send('Not found');

    const mime = match[1];
    const buffer = Buffer.from(match[2], 'base64');

    res.set('Content-Type', mime);
    res.set('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buffer);
  } catch (error) {
    console.error('GET /api/images error:', error);
    res.status(500).send('Error');
  }
});

async function deleteRequestHandler(req, res) {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { userId } = req.body || {};

    if (!isCreatorOrAdmin(raw, userId)) {
      return res.status(403).json({
        error: 'Только автор запроса или модератор может удалить запрос',
      });
    }

    if (raw.imageUrl) {
      await fbDelete(`images/${id}`).catch(() => {});
    }

    await fbDelete(`requests/${id}`);
    res.json({ ok: true });
  } catch (error) {
    console.error('DELETE request error:', error);
    res.status(500).json({ error: 'Не удалось удалить запрос' });
  }
}

app.post('/api/requests/:id/delete', deleteRequestHandler);
app.delete('/api/requests/:id', deleteRequestHandler);

app.post('/api/requests/:id/highlight', async (req, res) => {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { color, userId } = req.body || {};

    if (!isCreatorOrAdmin(raw, userId)) {
      return res.status(403).json({ error: 'Доступ запрещён' });
    }

    if (color === null || color === '' || color === undefined) {
      raw.highlight = null;
    } else {
      const c = String(color).trim().slice(0, 30);
      raw.highlight = c || null;
    }

    await fbPut(`requests/${id}`, raw);
    res.json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('POST highlight error:', error);
    res.status(500).json({ error: 'Не удалось сохранить выделение' });
  }
});

app.post('/api/requests/:id/vote', async (req, res) => {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    if (raw.deadlineAt && Date.now() > raw.deadlineAt) {
      return res.status(400).json({ error: 'Голосование уже завершено' });
    }

    const { type, userId } = req.body || {};

    if (type !== 'approve' && type !== 'reject') {
      return res.status(400).json({ error: 'Неверный тип голоса' });
    }

    if (userId === undefined || userId === null || userId === '') {
      return res.status(400).json({ error: 'Не указан пользователь' });
    }

    const key = String(userId);
    raw.voters = raw.voters || {};

    if (raw.voters[key]) {
      return res.status(400).json({ error: 'Вы уже голосовали' });
    }

    raw.voters[key] = true;

    if (type === 'approve') {
      raw.approve_votes = (raw.approve_votes || 0) + 1;
    } else {
      raw.reject_votes = (raw.reject_votes || 0) + 1;
    }

    await fbPut(`requests/${id}`, raw);

    if (
      isRealUserId(raw.creatorId) &&
      String(raw.creatorId) !== String(userId)
    ) {
      const emoji = type === 'approve' ? '👍' : '👎';
      const word = type === 'approve' ? 'одобрил(а)' : 'отклонил(а)';
      notifyUser(
        raw.creatorId,
        `${emoji} Ваш запрос «${raw.title}» ${word}. Голосов: 👍 ${raw.approve_votes} / 👎 ${raw.reject_votes}`,
      ).catch(() => {});
    }

    res.json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('POST vote error:', error);
    res.status(500).json({ error: 'Не удалось проголосовать' });
  }
});

app.post('/api/requests/:id/admin-link', async (req, res) => {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { link, userId } = req.body || {};

    if (!isCreatorOrAdmin(raw, userId)) {
      return res.status(403).json({ error: 'Доступ запрещён' });
    }

    let normalized = typeof link === 'string' ? link.trim() : '';

    if (!normalized) {
      raw.adminLink = null;
      await fbPut(`requests/${id}`, raw);
      return res.json(normalizeForClient(raw, userId));
    }

    if (!/^https?:\/\//i.test(normalized)) {
      normalized = `https://${normalized}`;
    }

    try {
      const parsed = new URL(normalized);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return res.status(400).json({ error: 'Некорректная ссылка' });
      }
    } catch {
      return res.status(400).json({ error: 'Некорректная ссылка' });
    }

    raw.adminLink = normalized;
    await fbPut(`requests/${id}`, raw);
    res.json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('POST admin-link error:', error);
    res.status(500).json({ error: 'Не удалось сохранить ссылку' });
  }
});

async function deleteAdminLinkHandler(req, res) {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { userId } = req.body || {};

    if (!isCreatorOrAdmin(raw, userId)) {
      return res.status(403).json({ error: 'Доступ запрещён' });
    }

    raw.adminLink = null;
    await fbPut(`requests/${id}`, raw);
    res.json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('DELETE admin-link error:', error);
    res.status(500).json({ error: 'Не удалось удалить ссылку' });
  }
}

app.post('/api/requests/:id/admin-link/delete', deleteAdminLinkHandler);
app.delete('/api/requests/:id/admin-link', deleteAdminLinkHandler);

app.post('/api/requests/:id/comments', async (req, res) => {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { text, author, userId } = req.body || {};
    const trimmed = typeof text === 'string' ? text.trim() : '';

    if (!trimmed) {
      return res.status(400).json({ error: 'Пустой комментарий' });
    }

    if (trimmed.length > MAX_COMMENT_LENGTH) {
      return res.status(400).json({
        error: `Комментарий слишком длинный (макс. ${MAX_COMMENT_LENGTH} символов)`,
      });
    }

    const cooldown = await checkCommentCooldown(userId);
    if (!cooldown.allowed) {
      return res.status(429).json({ error: cooldown.error });
    }

    const commentId = nextCommentId++;
    raw.comments = raw.comments || {};
    raw.comments[commentId] = {
      id: commentId,
      text: censorText(trimmed),
      author: author ? String(author) : 'Гость',
    };

    await fbPut(`requests/${id}`, raw);
    await markCommentTime(userId);

    if (
      isRealUserId(raw.creatorId) &&
      (!userId || String(userId) !== String(raw.creatorId))
    ) {
      const shortText =
        trimmed.length > 80 ? `${trimmed.slice(0, 80)}…` : trimmed;
      notifyUser(
        raw.creatorId,
        `💬 Новый комментарий к «${raw.title}» от ${author || 'Гостя'}: ${shortText}`,
      ).catch(() => {});
    }

    res.status(201).json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('POST comment error:', error);
    res.status(500).json({ error: 'Не удалось добавить комментарий' });
  }
});

async function deleteCommentHandler(req, res) {
  try {
    const id = req.params.id;
    const raw = await fbGet(`requests/${id}`);
    if (!raw) return res.status(404).json({ error: 'Заявка не найдена' });

    const { userId } = req.body || {};

    if (!isCreatorOrAdmin(raw, userId)) {
      return res.status(403).json({ error: 'Доступ запрещён' });
    }

    raw.comments = raw.comments || {};

    if (!raw.comments[req.params.commentId]) {
      return res.status(404).json({ error: 'Комментарий не найден' });
    }

    delete raw.comments[req.params.commentId];
    await fbPut(`requests/${id}`, raw);
    res.json(normalizeForClient(raw, userId));
  } catch (error) {
    console.error('DELETE comment error:', error);
    res.status(500).json({ error: 'Не удалось удалить комментарий' });
  }
}

app.post('/api/requests/:id/comments/:commentId/delete', deleteCommentHandler);
app.delete('/api/requests/:id/comments/:commentId', deleteCommentHandler);

app.use((err, req, res, next) => {
  if (err) {
    return res.status(400).json({ error: err.message || 'Ошибка запроса' });
  }
  next();
});

const PORT = process.env.PORT || 3000;

app.listen(PORT, () => {
  console.log(`API server is running on port ${PORT}`);
  console.log(
    BOT_TOKEN ? 'BOT_TOKEN is set — уведомления включены' : 'BOT_TOKEN is NOT set — уведомления отключены',
  );
  console.log(
    ADMIN_IDS.length
      ? `ADMIN_IDS загружены: ${ADMIN_IDS.join(', ')}`
      : 'ADMIN_IDS пуст — админов нет',
  );
});