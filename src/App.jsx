import { useEffect, useState } from 'react'
import imageCompression from 'browser-image-compression'
import './App.css'

const API_BASE = 'https://max-app-backend-main.layero.app'
const API_URL = `${API_BASE}/api/requests`

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [currentUserId, setCurrentUserId] = useState('guest')
  const [newTitle, setNewTitle] = useState('')
  const [newPrice, setNewPrice] = useState('')
  const [newImage, setNewImage] = useState(null)
  const [openComments, setOpenComments] = useState({})
  const [commentText, setCommentText] = useState({})
  const [adminLinkInputs, setAdminLinkInputs] = useState({})

  const fetchRequests = async () => {
    try {
      const response = await fetch(API_URL)
      if (!response.ok) return
      const data = await response.json()
      setRequests(Array.isArray(data) ? data : [])
    } catch (error) {
      console.error('Не удалось загрузить запросы', error)
    }
  }

  useEffect(() => {
    window.WebApp?.ready?.()

    const user = window.WebApp?.initDataUnsafe?.user
    if (user) {
      setUserName(user.first_name || 'Гость')
      setCurrentUserId(user.id ?? 'guest')
    }

    fetchRequests()
    const intervalId = setInterval(fetchRequests, 5000)
    return () => clearInterval(intervalId)
  }, [])

  const handleVote = async (id, type) => {
    try {
      const userId = window.WebApp?.initDataUnsafe?.user?.id || 'guest'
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
      console.error('Не удалось проголосовать', error)
    }
  }

  const toggleComments = (id) => {
    setOpenComments((prev) => ({ ...prev, [id]: !prev[id] }))
  }

  const handleAddComment = async (id) => {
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
      console.error('Не удалось добавить комментарий', error)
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
        alert('Только автор запроса может удалить комментарий')
        return
      }

      await fetchRequests()
    } catch (error) {
      console.error('Не удалось удалить комментарий', error)
    }
  }

  const handleSaveAdminLink = async (id) => {
    const link = (adminLinkInputs[id] || '').trim()

    try {
      const response = await fetch(`${API_URL}/${id}/admin-link`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ link, userId: currentUserId }),
      })

      if (response.status === 403) {
        alert('Только автор запроса может изменить ссылку')
        return
      }

      setAdminLinkInputs((prev) => ({ ...prev, [id]: '' }))
      await fetchRequests()
    } catch (error) {
      console.error('Не удалось сохранить ссылку', error)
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
        alert('Только автор запроса может удалить ссылку')
        return
      }

      await fetchRequests()
    } catch (error) {
      console.error('Не удалось удалить ссылку', error)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    if (!newTitle.trim()) return

    try {
      const formData = new FormData()
      formData.append('title', newTitle.trim())
      formData.append('price', newPrice.trim())
      formData.append('creatorId', String(currentUserId))

      if (newImage) {
        const compressed = await imageCompression(newImage, {
          maxSizeMB: 0.2,
          maxWidthOrHeight: 800,
        })
        formData.append('image', compressed, compressed.name)
      }

      await fetch(API_URL, {
        method: 'POST',
        body: formData,
      })

      setNewTitle('')
      setNewPrice('')
      setNewImage(null)
      setScreen('home')
      await fetchRequests()
    } catch (error) {
      console.error('Не удалось создать запрос', error)
    }
  }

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

            {requests.length === 0 ? (
              <p className="empty-state">Пока нет запросов</p>
            ) : (
              <ul className="request-list">
                {requests.map((request) => {
                  const isCreator = String(currentUserId) === String(request.creatorId)
                  const comments = request.comments || []

                  return (
                    <li className="request-card" key={request.id}>
                      <div className="request-main">
                        {request.imageUrl && (
                          <img
                            className="request-image"
                            src={`${API_BASE}/uploads/${request.imageUrl}`}
                            alt={request.title}
                          />
                        )}
                        <div className="request-info">
                          <span className="request-title">{request.title}</span>
                          {request.price !== '' && request.price !== null && (
                            <span className="request-price">{request.price} руб.</span>
                          )}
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

                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => toggleComments(request.id)}
                      >
                        Комментарии ({comments.length})
                      </button>

                      {openComments[request.id] && (
                        <div className="comments-block">
                          {request.adminLink && (
                            <div className="admin-link-box">
                              <a
                                className="admin-link"
                                href={request.adminLink}
                                target="_blank"
                                rel="noopener noreferrer"
                              >
                                {request.adminLink}
                              </a>
                              {isCreator && (
                                <button
                                  className="delete-button"
                                  type="button"
                                  onClick={() => handleDeleteAdminLink(request.id)}
                                >
                                  Удалить
                                </button>
                              )}
                            </div>
                          )}

                          {isCreator && (
                            <div className="admin-link-form">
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
                                {request.adminLink ? 'Обновить ссылку' : 'Добавить ссылку'}
                              </button>
                            </div>
                          )}

                          <div className="comments-list">
                            {comments.length === 0 ? (
                              <p className="empty-comments">Комментариев пока нет</p>
                            ) : (
                              comments.map((comment) => (
                                <div className="comment-item" key={comment.id}>
                                  <div className="comment-body">
                                    <span className="comment-author">
                                      {comment.author || 'Гость'}
                                    </span>
                                    <p className="comment-text">{comment.text}</p>
                                  </div>
                                  {isCreator && (
                                    <button
                                      className="delete-button"
                                      type="button"
                                      onClick={() =>
                                        handleDeleteComment(request.id, comment.id)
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
                              onChange={(event) =>
                                setCommentText((prev) => ({
                                  ...prev,
                                  [request.id]: event.target.value,
                                }))
                              }
                              onKeyDown={(event) => {
                                if (event.key === 'Enter') {
                                  handleAddComment(request.id)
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
                  )
                })}
              </ul>
            )}
          </>
        ) : (
          <form className="form" onSubmit={handleSubmit}>
            <label className="field">
              <span>Название</span>
              <input
                type="text"
                value={newTitle}
                onChange={(event) => setNewTitle(event.target.value)}
                required
              />
            </label>

            <label className="field">
              <span>Цена</span>
              <input
                type="number"
                value={newPrice}
                onChange={(event) => setNewPrice(event.target.value)}
              />
            </label>

            <label className="field">
              <span>Картинка</span>
              <input
                type="file"
                accept="image/*"
                onChange={(event) => setNewImage(event.target.files?.[0] || null)}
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
        )}
      </div>
    </main>
  )
}

export default App
