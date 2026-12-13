import { useEffect, useState } from 'react'
import imageCompression from 'browser-image-compression'
import './App.css'

const API_URL = 'https://max-app-backend-main.layero.app/api/requests'

const REACTION_EMOJIS = ['👍', '❤️', '😂']
const QUICK_EMOJIS = ['👍', '❤️', '😂', '🔥', '😮', '😢', '😡', '🎉']

const getReactionCount = (comment, emoji) => {
  const reaction = comment?.reactions?.[emoji]
  if (typeof reaction === 'number') return reaction
  return reaction?.count || 0
}

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [currentUserId, setCurrentUserId] = useState('guest')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [image, setImage] = useState(null)
  const [adminLinkInputs, setAdminLinkInputs] = useState({})
  const [commentText, setCommentText] = useState({})
  const [openComments, setOpenComments] = useState({})
  const [emojiPanels, setEmojiPanels] = useState({})
  const [readCounts, setReadCounts] = useState({})

  const fetchRequests = async () => {
    try {
      const response = await fetch(API_URL)
      const data = await response.json()
      setRequests(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Failed to load requests', error)
    }
  }

  useEffect(() => {
    window.WebApp?.ready()
    const user = window.WebApp?.initDataUnsafe?.user
    console.log('MAX User:', user)
    const firstName = user?.first_name || 'Гость'
    setUserName(firstName)
    setCurrentUserId(user?.id ?? 'guest')
    fetchRequests()
  }, [])

  useEffect(() => {
    const counts = {}
    requests.forEach((request) => {
      counts[request.id] = Number(localStorage.getItem('read_' + request.id) || 0)
    })
    setReadCounts(counts)
  }, [requests])

  const handleVote = async (id, type) => {
    const userId = window.WebApp?.initDataUnsafe?.user?.id || 'guest'
    try {
      const response = await fetch(`${API_URL}/${id}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, userId }),
      })
      if (response.status === 400) {
        alert('Вы уже голосовали!')
        return
      }
      await fetchRequests()
    } catch (error) {
      console.error('Failed to vote', error)
    }
  }

  const toggleComments = (id) => {
    const willOpen = !openComments[id]
    if (willOpen) {
      const request = requests.find((r) => r.id === id)
      const count = request?.comments?.length || 0
      localStorage.setItem('read_' + id, String(count))
      setReadCounts((prev) => ({ ...prev, [id]: count }))
    }
    setOpenComments((prev) => ({ ...prev, [id]: willOpen }))
  }

  const handleComment = async (id) => {
    const text = (commentText[id] || '').trim()
    if (!text) return
    try {
      await fetch(`${API_URL}/${id}/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text, author: userName }),
      })
      setCommentText((prev) => ({ ...prev, [id]: '' }))
      await fetchRequests()
    } catch (error) {
      console.error('Failed to add comment', error)
    }
  }

  const handleReaction = async (requestId, commentId, emoji) => {
    try {
      await fetch(`${API_URL}/${requestId}/comments/${commentId}/reaction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ emoji, userId: currentUserId }),
      })
      await fetchRequests()
    } catch (error) {
      console.error('Failed to add reaction', error)
    }
  }

  const appendEmoji = (id, emoji) => {
    setCommentText((prev) => ({ ...prev, [id]: (prev[id] || '') + emoji }))
  }

  const handleSaveAdminLink = async (id) => {
    const link = (adminLinkInputs[id] || '').trim()
    try {
      const response = await fetch(`${API_URL}/${id}/admin-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ link: link || null, userId: currentUserId }),
      })
      if (response.status === 403) {
        alert('Только автор запроса может изменить ссылку!')
        return
      }
      setAdminLinkInputs((prev) => ({ ...prev, [id]: '' }))
      await fetchRequests()
    } catch (error) {
      console.error('Failed to update admin link', error)
    }
  }

  const handleDeleteAdminLink = async (id) => {
    try {
      const response = await fetch(`${API_URL}/${id}/admin-link`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId }),
      })
      if (response.status === 403) {
        alert('Только автор запроса может удалить ссылку!')
        return
      }
      await fetchRequests()
    } catch (error) {
      console.error('Failed to delete admin link', error)
    }
  }

  const handleDeleteComment = async (requestId, commentId) => {
    try {
      const response = await fetch(`${API_URL}/${requestId}/comments/${commentId}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: currentUserId }),
      })
      if (response.status === 403) {
        alert('Только автор запроса может удалить комментарий!')
        return
      }
      await fetchRequests()
    } catch (error) {
      console.error('Failed to delete comment', error)
    }
  }

  const toggleEmojiPanel = (id) => {
    setEmojiPanels((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    try {
      const formData = new FormData()
      formData.append('title', name)
      formData.append('price', price)
      formData.append('pinnedComment', 'null')
      formData.append('creatorId', String(window.WebApp?.initDataUnsafe?.user?.id ?? 'guest'))

      if (image) {
        const compressed = await imageCompression(image, {
          maxSizeMB: 0.2,
          maxWidthOrHeight: 800,
        })
        formData.append('image', compressed, compressed.name)
      }

      await fetch(API_URL, {
        method: 'POST',
        body: formData,
      })
      await fetchRequests()
      setName('')
      setPrice('')
      setImage(null)
      setScreen('home')
    } catch (error) {
      console.error('Failed to create request', error)
    }
  }

  return (
    <main className="app">
      <div className="card">
        {screen === 'home' ? (
          <>
            <p className="eyebrow">Мини-приложение</p>
            <h1>Совет друзей</h1>
            <p className="description">Привет, {userName}!</p>
            <button
              className="primary-button"
              type="button"
              onClick={() => setScreen('create')}
            >
              Создать запрос
            </button>

            {requests.length === 0 ? (
              <p className="description">Пока нет запросов</p>
            ) : (
              <ul className="request-list">
                {requests.map((request) => {
                  const isCreator = String(currentUserId) === String(request.creatorId)
                  return (
                  <li className="request-card" key={request.id}>
                    <div className="request-main">
                      {request.imageUrl && (
                        <img
                          className="request-image"
                          src={`https://max-app-backend-main.layero.app/uploads/${request.imageUrl}`}
                          alt={request.title}
                        />
                      )}
                      <div className="request-info">
                        <span className="request-title">{request.title}</span>
                        <span className="request-price">{request.price} руб.</span>
                      </div>
                    </div>

                    <div className="vote-row">
                      <button
                        className="vote-button vote-approve"
                        type="button"
                        onClick={() => handleVote(request.id, 'approve')}
                      >
                        👍 {request.approve_votes}
                      </button>
                      <button
                        className="vote-button vote-reject"
                        type="button"
                        onClick={() => handleVote(request.id, 'reject')}
                      >
                        👎 {request.reject_votes}
                      </button>
                    </div>

                    <div className="comments-toggle-wrap">
                      {Math.max(
                        0,
                        (request.comments?.length || 0) - (readCounts[request.id] || 0),
                      ) > 0 && (
                        <span className="unread-badge">
                          {Math.max(
                            0,
                            (request.comments?.length || 0) - (readCounts[request.id] || 0),
                          )}
                        </span>
                      )}
                      <button
                        className="secondary-button comments-toggle"
                        type="button"
                        onClick={() => toggleComments(request.id)}
                      >
                        💬 Комментарии ({request.comments?.length || 0})
                      </button>
                    </div>

                    {openComments[request.id] && (
                      <div className="comments-block">
                        {request.adminLink && (
                          <div className="pinned-comment">
                            <span>
                              <b>📌 Спецпредложение от партнера:</b>{' '}
                              <a
                                className="admin-link-button"
                                href={request.adminLink}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                Открыть ссылку
                              </a>
                            </span>
                            {isCreator && (
                              <button
                                className="delete-button"
                                type="button"
                                onClick={() => handleDeleteAdminLink(request.id)}
                              >
                                🗑️
                              </button>
                            )}
                          </div>
                        )}

                        {isCreator && (
                          <div className="pinned-form">
                            <input
                              type="text"
                              placeholder="Ссылка для участников"
                              value={adminLinkInputs[request.id] || ''}
                              onChange={(event) =>
                                setAdminLinkInputs((prev) => ({
                                  ...prev,
                                  [request.id]: event.target.value,
                                }))
                              }
                            />
                            <button
                              className="primary-button"
                              type="button"
                              onClick={() => handleSaveAdminLink(request.id)}
                            >
                              Добавить
                            </button>
                          </div>
                        )}

                        <div className="comments-list">
                          {request.comments?.map((c) => (
                            <div className="comment-item" key={c.id}>
                              <div className="comment-row">
                                <div className="comment-text">
                                  <span className="comment-author">{c.author}:</span> {c.text}
                                </div>
                                {isCreator && (
                                  <button
                                    className="delete-button"
                                    type="button"
                                    onClick={() => handleDeleteComment(request.id, c.id)}
                                  >
                                    🗑️
                                  </button>
                                )}
                              </div>
                              <div className="reaction-panel">
                                {REACTION_EMOJIS.map((emoji) => {
                                  const count = getReactionCount(c, emoji)
                                  return (
                                    <button
                                      className="reaction-button"
                                      type="button"
                                      key={emoji}
                                      onClick={() => handleReaction(request.id, c.id, emoji)}
                                    >
                                      {emoji}
                                      {count > 0 ? ` ${count}` : ''}
                                    </button>
                                  )
                                })}
                              </div>
                            </div>
                          ))}
                        </div>

                        <div className="comment-form">
                          {emojiPanels[request.id] && (
                            <div className="quick-emojis">
                              {QUICK_EMOJIS.map((emoji) => (
                                <button
                                  className="quick-emoji"
                                  type="button"
                                  key={emoji}
                                  onClick={() => appendEmoji(request.id, emoji)}
                                >
                                  {emoji}
                                </button>
                              ))}
                            </div>
                          )}
                          <div className="comment-input-row">
                            <input
                              type="text"
                              placeholder="Комментарий"
                              value={commentText[request.id] || ''}
                              onChange={(event) =>
                                setCommentText((prev) => ({ ...prev, [request.id]: event.target.value }))
                              }
                            />
                            <button
                              className="emoji-toggle"
                              type="button"
                              onClick={() => toggleEmojiPanel(request.id)}
                            >
                              😊
                            </button>
                          </div>
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() => handleComment(request.id)}
                          >
                            Отправить
                          </button>
                        </div>
                      </div>
                    )}
                  </li>
                  )
                })}
              </ul>
            )}
          </>
        ) : (
          <>
            <p className="eyebrow">Новый запрос</p>
            <h1>Создать запрос</h1>
            <form className="form" onSubmit={handleSubmit}>
              <label className="field">
                <span>Название товара</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Цена</span>
                <input
                  type="number"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
                  required
                />
              </label>
              <label className="field">
                <span>Картинка</span>
                <input
                  type="file"
                  accept="image/*"
                  onChange={(event) => setImage(event.target.files?.[0] || null)}
                />
              </label>
              <div className="actions">
                <button className="primary-button" type="submit">
                  Отправить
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
          </>
        )}
      </div>
    </main>
  )
}

export default App
