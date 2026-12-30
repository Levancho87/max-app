import { useEffect, useRef, useState } from 'react';
import imageCompression from 'browser-image-compression';
import './App.css';

const API_HOST = '';
const API_URL = `${API_HOST}/api/requests`;

const HIGHLIGHT_COLORS = [
  { value: '#ffd54f', label: 'Золотой' },
  { value: '#66bb6a', label: 'Зелёный' },
  { value: '#64b5f6', label: 'Синий' },
  { value: '#ba68c8', label: 'Фиолетовый' },
  { value: '#ef5350', label: 'Красный' },
];

function getNormalizedUrl(rawUrl) {
  if (!rawUrl) return '';
  const trimmed = String(rawUrl).trim();
  if (!trimmed) return '';
  return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
}

function getReadCount(id) {
  try {
    const raw = localStorage.getItem(`read_comments_${id}`);
    return raw ? Number(raw) || 0 : 0;
  } catch {
    return 0;
  }
}

function saveReadCount(id, count) {
  try {
    localStorage.setItem(`read_comments_${id}`, String(count));
  } catch {
    // ignore
  }
}

function getFocusIdFromUrl() {
  try {
    const params = new URLSearchParams(window.location.search);
    return params.get('id') || null;
  } catch {
    return null;
  }
}

function formatTimeLeft(deadlineAt) {
  const ms = deadlineAt - Date.now();
  if (ms <= 0) return 'Голосование завершено';
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    return `Осталось ${days} д ${hours % 24} ч`;
  }
  if (hours > 0) return `Осталось ${hours} ч ${minutes} мин`;
  return `Осталось ${minutes} мин`;
}

function App() {
  const [requests, setRequests] = useState([]);
  const [screen, setScreen] = useState('home');
  const [userName, setUserName] = useState('Гость');
  const [userId, setUserId] = useState('guest');
  const userIdRef = useRef('guest');
  const [title, setTitle] = useState('');
  const [price, setPrice] = useState('');
  const [imageFile, setImageFile] = useState(null);
  const [openComments, setOpenComments] = useState({});
  const [commentText, setCommentText] = useState({});
  const [adminLinkInput, setAdminLinkInput] = useState({});
  const [readCounts, setReadCounts] = useState({});
  const [previewImage, setPreviewImage] = useState(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [focusId, setFocusId] = useState(getFocusIdFromUrl);
  const focusIdRef = useRef(focusId);
  focusIdRef.current = focusId;
  const [activeTab, setActiveTab] = useState('fresh');
  const [visibleCount, setVisibleCount] = useState(10);
  const [confirmDeleteId, setConfirmDeleteId] = useState(null);
  const [searchText, setSearchText] = useState('');

  const loadRequests = async () => {
    try {
      const currentFocus = focusIdRef.current;
      const uid = encodeURIComponent(userIdRef.current);

      if (currentFocus) {
        const res = await fetch(`${API_URL}/${currentFocus}?userId=${uid}`);
        if (res.status === 404) {
          setRequests([]);
          return;
        }
        if (!res.ok) return;
        const data = await res.json();
        setRequests(data ? [data] : []);
      } else {
        const res = await fetch(`${API_URL}?userId=${uid}`);
        if (!res.ok) return;
        const data = await res.json();
        setRequests(Array.isArray(data) ? data : []);
      }
    } catch (error) {
      console.error('Не удалось загрузить запросы', error);
    }
  };

  useEffect(() => {
    window.WebApp?.ready?.();

    const user = window.WebApp?.initDataUnsafe?.user;
    if (user) {
      setUserName(user.first_name || 'Гость');
      const id = user.id ?? user.user_id ?? 'guest';
      setUserId(id);
      userIdRef.current = id;
    }

    loadRequests();
    const timer = setInterval(loadRequests, 5000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    loadRequests();
  }, [focusId]);

  const clearFocus = () => {
    setFocusId(null);
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('id');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore
    }
  };

  const handleShare = async (request) => {
    const shareUrl = `${window.location.origin}/?id=${request.id}`;
    const shareText = `Посмотри мой запрос: ${request.title} — стоит ли покупать?\n${shareUrl}`;
    const isMax = Boolean(
      window.WebApp?.initData || window.WebApp?.initDataUnsafe?.user,
    );

    try {
      if (isMax && window.WebApp?.shareMaxContent) {
        await window.WebApp.shareMaxContent({
          text: shareText,
          link: shareUrl,
          url: shareUrl,
        });
        return;
      }
      if (isMax && window.WebApp?.shareContent) {
        await window.WebApp.shareContent({
          text: shareText,
          link: shareUrl,
          url: shareUrl,
        });
        return;
      }
    } catch (error) {
      console.error('MAX share failed, fallback to copy', error);
    }

    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareUrl);
        alert(`Ссылка скопирована:\n${shareUrl}`);
        return;
      }
    } catch (error) {
      console.error('Clipboard failed', error);
    }

    window.prompt('Скопируй ссылку и отправь другу:', shareUrl);
  };

  const handleVote = async (id, type) => {
    try {
      const res = await fetch(`${API_URL}/${id}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, userId: userIdRef.current }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Не удалось проголосовать');
        return;
      }

      await loadRequests();
    } catch (error) {
      console.error('Не удалось проголосовать', error);
    }
  };

  const toggleComments = (id, commentsLength) => {
    const willOpen = !openComments[id];

    if (willOpen) {
      saveReadCount(id, commentsLength);
      setReadCounts((prev) => ({ ...prev, [id]: commentsLength }));
    }

    setOpenComments((prev) => ({ ...prev, [id]: willOpen }));
  };

  const handleAddComment = async (id) => {
    const text = (commentText[id] || '').trim();
    if (!text) return;

    try {
      const res = await fetch(`${API_URL}/${id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          text,
          author: userName,
          userId: userIdRef.current,
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Не удалось добавить комментарий');
        return;
      }

      setCommentText((prev) => ({ ...prev, [id]: '' }));
      await loadRequests();
    } catch (error) {
      console.error('Не удалось добавить комментарий', error);
    }
  };

  const handleDeleteComment = async (requestId, commentId) => {
    try {
      const res = await fetch(
        `${API_URL}/${requestId}/comments/${commentId}/delete`,
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ userId: userIdRef.current }),
        },
      );

      if (res.status === 403) {
        alert('Только автор запроса или модератор может удалить комментарий');
        return;
      }

      await loadRequests();
    } catch (error) {
      console.error('Не удалось удалить комментарий', error);
    }
  };

  const handleDeleteRequest = async (id) => {
    try {
      const res = await fetch(`${API_URL}/${id}/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userIdRef.current }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Не удалось удалить запрос');
        return;
      }

      setConfirmDeleteId(null);
      const wasFocused = String(focusIdRef.current) === String(id);
      if (wasFocused) {
        clearFocus();
      } else {
        await loadRequests();
      }
    } catch (error) {
      console.error('Не удалось удалить запрос', error);
      alert('Ошибка сети при удалении');
    }
  };

  const handleHighlight = async (id, color) => {
    try {
      const res = await fetch(`${API_URL}/${id}/highlight`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ color, userId: userIdRef.current }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Не удалось сохранить выделение');
        return;
      }

      await loadRequests();
    } catch (error) {
      console.error('Не удалось сохранить выделение', error);
    }
  };

  const handleSaveAdminLink = async (id) => {
    const link = (adminLinkInput[id] || '').trim();
    if (!link) return;

    try {
      const res = await fetch(`${API_URL}/${id}/admin-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ link, userId: userIdRef.current }),
      });

      if (res.status === 403) {
        alert('Только автор запроса или модератор может изменить ссылку');
        return;
      }

      if (res.status === 400) {
        alert('Некорректная ссылка');
        return;
      }

      setAdminLinkInput((prev) => ({ ...prev, [id]: '' }));
      await loadRequests();
    } catch (error) {
      console.error('Не удалось сохранить ссылку', error);
    }
  };

  const handleDeleteAdminLink = async (id) => {
    try {
      const res = await fetch(`${API_URL}/${id}/admin-link/delete`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: userIdRef.current }),
      });

      if (res.status === 403) {
        alert('Только автор запроса или модератор может удалить ссылку');
        return;
      }

      await loadRequests();
    } catch (error) {
      console.error('Не удалось удалить ссылку', error);
    }
  };

  const handleCreateRequest = async (e) => {
    e.preventDefault();
    if (!title.trim()) return;
    if (isSubmitting) return;

    setIsSubmitting(true);

    try {
      const formData = new FormData();
      formData.append('title', title.trim());
      formData.append('price', price.trim());
      formData.append('creatorId', String(userIdRef.current));

      if (imageFile) {
        const compressed = await imageCompression(imageFile, {
          maxSizeMB: 0.2,
          maxWidthOrHeight: 800,
        });
        formData.append('image', compressed, compressed.name);
      }

      const res = await fetch(API_URL, { method: 'POST', body: formData });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        alert(data.error || 'Не удалось создать запрос');
        return;
      }

      setTitle('');
      setPrice('');
      setImageFile(null);
      setScreen('home');
      await loadRequests();
    } catch (error) {
      console.error('Не удалось создать запрос', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleOpenAdminLink = (e, rawLink) => {
    const url = getNormalizedUrl(rawLink);
    if (!url) {
      e.preventDefault();
      return;
    }
    if (window.WebApp?.openLink) {
      e.preventDefault();
      window.WebApp.openLink(url);
    }
  };

  const isRealUser = String(userId).trim().toLowerCase() !== 'guest';
  const query = searchText.trim().toLowerCase();

  const sortedFiltered = (() => {
    if (focusId) {
      return requests.filter((r) => String(r.id) === String(focusId));
    }

    let list = [...requests];

    if (query) {
      list = list.filter((r) =>
        (r.title || '').toLowerCase().includes(query),
      );
    }

    if (activeTab === 'mine') {
      list = list.filter(
        (r) => isRealUser && String(r.creatorId) === String(userId),
      );
      list.sort((a, b) => Number(b.id) - Number(a.id));
    } else if (activeTab === 'top') {
      const score = (r) =>
        (r.approve_votes || 0) +
        (r.reject_votes || 0) +
        (r.comments ? r.comments.length : 0) * 2;

      list.sort((a, b) => {
        const diff = score(b) - score(a);
        if (diff !== 0) return diff;
        return Number(b.id) - Number(a.id);
      });
    } else {
      list.sort((a, b) => Number(b.id) - Number(a.id));
    }

    return list;
  })();

  const visibleRequests = focusId
    ? sortedFiltered
    : sortedFiltered.slice(0, visibleCount);

  const hasMore = !focusId && sortedFiltered.length > visibleCount;

  const setTab = (tab) => {
    setActiveTab(tab);
    setVisibleCount(10);
  };

  return (
    <main className="app">
      <div className="container">
        <header className="header">
          <p className="eyebrow">Мини-приложение</p>
          <h1>Совет друзей</h1>
          <p className="greeting">Привет, {userName}!</p>
        </header>

        {screen === 'home' ? (
          <>
            <button
              className="primary-button"
              type="button"
              onClick={() => setScreen('create')}
            >
              Создать запрос
            </button>

            {focusId && (
              <button
                className="secondary-button"
                type="button"
                onClick={clearFocus}
                style={{ marginTop: 12 }}
              >
                Показать все запросы
              </button>
            )}

            {!focusId && (
              <>
                <div
                  style={{
                    display: 'flex',
                    gap: 8,
                    marginTop: 12,
                  }}
                >
                  {[
                    { key: 'fresh', label: 'Свежие' },
                    { key: 'top', label: 'Топ' },
                    { key: 'mine', label: 'Мои' },
                  ].map((tab) => {
                    const active = activeTab === tab.key;
                    return (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setTab(tab.key)}
                        style={{
                          flex: 1,
                          minHeight: 40,
                          padding: '8px 10px',
                          borderRadius: 8,
                          border: '1px solid #45454f',
                          background: active ? '#4d5e91' : '#34343f',
                          color: '#ffffff',
                          fontSize: 14,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {tab.label}
                      </button>
                    );
                  })}
                </div>

                <input
                  type="text"
                  placeholder="Поиск по названию"
                  value={searchText}
                  onChange={(e) => {
                    setSearchText(e.target.value);
                    setVisibleCount(10);
                  }}
                  style={{
                    width: '100%',
                    minHeight: 44,
                    marginTop: 12,
                    padding: '10px 12px',
                    borderRadius: 8,
                    border: '1px solid #45454f',
                    background: '#1e1e24',
                    color: '#ffffff',
                    fontSize: 15,
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </>
            )}

            {visibleRequests.length === 0 ? (
              <p className="empty-state">
                {focusId
                  ? 'Запрос не найден'
                  : query
                    ? 'Ничего не найдено'
                    : activeTab === 'mine' && !isRealUser
                      ? 'Откройте приложение через MAX, чтобы увидеть свои запросы'
                      : 'Пока нет запросов'}
              </p>
            ) : (
              <ul className="request-list">
                {visibleRequests.map((request) => {
                  const canManage = Boolean(request.canManage);

                  const comments = request.comments || [];
                  const normalizedAdminLink = getNormalizedUrl(request.adminLink);

                  const savedRead =
                    readCounts[request.id] !== undefined
                      ? readCounts[request.id]
                      : getReadCount(request.id);

                  const unread = Math.max(0, comments.length - savedRead);

                  const imageSrc = !request.imageUrl
                    ? ''
                    : request.imageUrl.startsWith('http')
                      ? request.imageUrl
                      : `${API_HOST}${request.imageUrl}`;

                  const isFocused =
                    focusId && String(focusId) === String(request.id);

                  const approveVotes = request.approve_votes || 0;
                  const rejectVotes = request.reject_votes || 0;
                  const totalVotes = approveVotes + rejectVotes;
                  const approvePercent = totalVotes
                    ? Math.round((approveVotes / totalVotes) * 100)
                    : 0;
                  const rejectPercent = totalVotes ? 100 - approvePercent : 0;

                  const deadlineAt = request.deadlineAt || null;
                  const isExpired = deadlineAt ? Date.now() > deadlineAt : false;

                  const highlightColor = request.highlight || null;

                  return (
                    <li
                      className="request-card"
                      key={request.id}
                      style={{
                        ...(highlightColor
                          ? {
                              borderColor: highlightColor,
                              boxShadow: `0 0 0 1px ${highlightColor}`,
                            }
                          : {}),
                        ...(isFocused
                          ? {
                              borderColor: '#8fb0ff',
                              boxShadow: '0 0 0 1px #8fb0ff',
                            }
                          : {}),
                      }}
                    >
                      <div className="request-main">
                        {request.imageUrl && (
                          <img
                            className="request-image"
                            src={imageSrc}
                            alt={request.title}
                            onClick={() => setPreviewImage(imageSrc)}
                          />
                        )}
                        <div className="request-info">
                          <span className="request-title">{request.title}</span>
                          {request.price !== '' && request.price !== null && (
                            <span className="request-price">
                              {request.price} руб.
                            </span>
                          )}
                        </div>
                      </div>

                      {highlightColor && (
                        <div
                          style={{
                            fontSize: 11,
                            color: highlightColor,
                            fontWeight: 600,
                          }}
                        >
                          ★ Выделено модератором
                        </div>
                      )}

                      {deadlineAt && (
                        <div
                          style={{
                            fontSize: 12,
                            textAlign: 'right',
                            color: isExpired ? '#ff8a80' : '#b8b8c4',
                            marginTop: -4,
                          }}
                        >
                          {formatTimeLeft(deadlineAt)}
                        </div>
                      )}

                      <div className="vote-row">
                        <button
                          className="vote-button vote-approve"
                          type="button"
                          disabled={isExpired}
                          onClick={() => handleVote(request.id, 'approve')}
                          style={
                            isExpired
                              ? { opacity: 0.55, cursor: 'default' }
                              : undefined
                          }
                        >
                          👍 {approveVotes}
                        </button>
                        <button
                          className="vote-button vote-reject"
                          type="button"
                          disabled={isExpired}
                          onClick={() => handleVote(request.id, 'reject')}
                          style={
                            isExpired
                              ? { opacity: 0.55, cursor: 'default' }
                              : undefined
                          }
                        >
                          👎 {rejectVotes}
                        </button>
                      </div>

                      {totalVotes > 0 && (
                        <div>
                          <div
                            style={{
                              display: 'flex',
                              height: 10,
                              borderRadius: 5,
                              overflow: 'hidden',
                              background: '#383843',
                            }}
                          >
                            <div
                              style={{
                                width: `${approvePercent}%`,
                                background: '#388e3c',
                              }}
                            />
                            <div
                              style={{
                                width: `${rejectPercent}%`,
                                background: '#d32f2f',
                              }}
                            />
                          </div>
                          <div
                            style={{
                              display: 'flex',
                              justifyContent: 'space-between',
                              fontSize: 12,
                              color: '#b8b8c4',
                              marginTop: 4,
                            }}
                          >
                            <span>👍 {approvePercent}%</span>
                            <span>👎 {rejectPercent}%</span>
                          </div>
                        </div>
                      )}

                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => toggleComments(request.id, comments.length)}
                      >
                        Комментарии ({comments.length})
                        {unread > 0 && (
                          <span
                            style={{
                              display: 'inline-block',
                              marginLeft: '8px',
                              minWidth: '20px',
                              height: '20px',
                              lineHeight: '20px',
                              padding: '0 6px',
                              borderRadius: '10px',
                              background: '#e53935',
                              color: '#fff',
                              fontSize: '12px',
                              fontWeight: 700,
                              textAlign: 'center',
                            }}
                          >
                            {unread}
                          </span>
                        )}
                      </button>

                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => handleShare(request)}
                        style={{ marginTop: 8 }}
                      >
                        Поделиться
                      </button>

                      {canManage && (
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 6,
                            marginTop: 8,
                            flexWrap: 'wrap',
                          }}
                        >
                          <span style={{ fontSize: 12, color: '#b8b8c4' }}>
                            Выделить:
                          </span>
                          {HIGHLIGHT_COLORS.map((c) => (
                            <button
                              key={c.value}
                              type="button"
                              title={c.label}
                              onClick={() => handleHighlight(request.id, c.value)}
                              style={{
                                width: 26,
                                height: 26,
                                borderRadius: 13,
                                background: c.value,
                                border:
                                  highlightColor === c.value
                                    ? '2px solid #ffffff'
                                    : '1px solid #555',
                                cursor: 'pointer',
                              }}
                            />
                          ))}
                          {highlightColor && (
                            <button
                              type="button"
                              onClick={() => handleHighlight(request.id, null)}
                              style={{
                                fontSize: 12,
                                padding: '4px 8px',
                                borderRadius: 6,
                                border: '1px solid #45454f',
                                background: '#34343f',
                                color: '#fff',
                                cursor: 'pointer',
                              }}
                            >
                              Снять
                            </button>
                          )}
                        </div>
                      )}

                      {canManage && confirmDeleteId === request.id && (
                        <div style={{ display: 'flex', gap: 8, marginTop: 8 }}>
                          <button
                            className="delete-button"
                            type="button"
                            style={{ flex: 1 }}
                            onClick={() => handleDeleteRequest(request.id)}
                          >
                            Точно удалить
                          </button>
                          <button
                            className="secondary-button"
                            type="button"
                            style={{ flex: 1 }}
                            onClick={() => setConfirmDeleteId(null)}
                          >
                            Отмена
                          </button>
                        </div>
                      )}

                      {canManage && confirmDeleteId !== request.id && (
                        <button
                          className="delete-button"
                          type="button"
                          onClick={() => setConfirmDeleteId(request.id)}
                          style={{ marginTop: 8, width: '100%' }}
                        >
                          Удалить запрос
                        </button>
                      )}

                      {openComments[request.id] && (
                        <div className="comments-block">
                          {request.adminLink && (
                            <div className="admin-link-box">
                              <a
                                className="admin-link"
                                href={normalizedAdminLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={(e) =>
                                  handleOpenAdminLink(e, request.adminLink)
                                }
                              >
                                {request.adminLink}
                              </a>
                              {canManage && (
                                <button
                                  className="delete-button"
                                  type="button"
                                  onClick={() =>
                                    handleDeleteAdminLink(request.id)
                                  }
                                >
                                  Удалить
                                </button>
                              )}
                            </div>
                          )}

                          {canManage && (
                            <div className="admin-link-form">
                              <input
                                type="text"
                                placeholder="Ссылка для участников"
                                value={adminLinkInput[request.id] || ''}
                                maxLength={500}
                                onChange={(e) =>
                                  setAdminLinkInput((prev) => ({
                                    ...prev,
                                    [request.id]: e.target.value,
                                  }))
                                }
                              />
                              <button
                                className="primary-button"
                                type="button"
                                onClick={() => handleSaveAdminLink(request.id)}
                              >
                                {request.adminLink
                                  ? 'Обновить ссылку'
                                  : 'Добавить ссылку'}
                              </button>
                            </div>
                          )}

                          <div className="comments-list">
                            {comments.length === 0 ? (
                              <p className="empty-comments">
                                Комментариев пока нет
                              </p>
                            ) : (
                              comments.map((comment) => (
                                <div className="comment-item" key={comment.id}>
                                  <div className="comment-body">
                                    <span className="comment-author">
                                      {comment.author || 'Гость'}
                                    </span>
                                    <p className="comment-text">
                                      {comment.text}
                                    </p>
                                  </div>
                                  {canManage && (
                                    <button
                                      className="delete-button"
                                      type="button"
                                      onClick={() =>
                                        handleDeleteComment(
                                          request.id,
                                          comment.id,
                                        )
                                      }
                                    >
                                      Удалить
                                    </button>
                                  )}
                                </div>
                              ))
                            )}
                          </div>

                          <div className="comment-form">
                            <input
                              type="text"
                              placeholder="Ваш комментарий"
                              value={commentText[request.id] || ''}
                              maxLength={500}
                              onChange={(e) =>
                                setCommentText((prev) => ({
                                  ...prev,
                                  [request.id]: e.target.value,
                                }))
                              }
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  handleAddComment(request.id);
                                }
                              }}
                            />
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() => handleAddComment(request.id)}
                            >
                              Отправить
                            </button>
                          </div>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}

            {hasMore && (
              <button
                className="secondary-button"
                type="button"
                onClick={() => setVisibleCount((v) => v + 10)}
                style={{ marginTop: 12 }}
              >
                Показать ещё
              </button>
            )}
          </>
        ) : (
          <form className="form" onSubmit={handleCreateRequest}>
            <label className="field">
              <span>Название</span>
              <input
                type="text"
                value={title}
                maxLength={100}
                onChange={(e) => setTitle(e.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Цена</span>
              <input
                type="number"
                value={price}
                onChange={(e) => setPrice(e.target.value.slice(0, 20))}
              />
            </label>

            <label className="field">
              <span>Картинка</span>
              <input
                type="file"
                accept="image/*"
                onChange={(e) => setImageFile(e.target.files?.[0] || null)}
              />
            </label>

            <div className="actions">
              <button
                className="primary-button"
                type="submit"
                disabled={isSubmitting}
              >
                {isSubmitting ? 'Отправляется…' : 'Отправить'}
              </button>
              <button
                className="secondary-button"
                type="button"
                onClick={() => setScreen('home')}
              >
                Назад
              </button>
            </div>
          </form>
        )}

        <footer className="footer">
          <a href="/privacy.html" target="_blank" rel="noopener noreferrer">
            Политика конфиденциальности
          </a>
          <span>•</span>
          <a href="/terms.html" target="_blank" rel="noopener noreferrer">
            Пользовательское соглашение
          </a>
        </footer>
      </div>

      {previewImage && (
        <div
          className="image-preview-overlay"
          onClick={() => setPreviewImage(null)}
        >
          <img
            className="image-preview-full"
            src={previewImage}
            alt="Просмотр"
          />
        </div>
      )}
    </main>
  );
}

export default App;