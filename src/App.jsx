import { useEffect, useState } from 'react'
import imageCompression from 'browser-image-compression'
import './App.css'

const API_URL = 'https://max-app-backend-main.layero.app/api/requests'

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [image, setImage] = useState(null)
  const [pinnedInputs, setPinnedInputs] = useState({})
  const [commentText, setCommentText] = useState({})
  const [openComments, setOpenComments] = useState({})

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
    fetchRequests()
  }, [])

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
    setOpenComments((prev) => ({ ...prev, [id]: !prev[id] }))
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

  const startEditPinned = (request) => {
    setPinnedInputs((prev) => ({ ...prev, [request.id]: request.pinnedComment || '' }))
  }

  const handleSavePinned = async (id) => {
    const value = (pinnedInputs[id] || '').trim()
    try {
      await fetch(`${API_URL}/${id}/pinned`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pinnedComment: value || null }),
      })
      setPinnedInputs((prev) => ({ ...prev, [id]: '' }))
      await fetchRequests()
    } catch (error) {
      console.error('Failed to update pinned comment', error)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    try {
      const formData = new FormData()
      formData.append('title', name)
      formData.append('price', price)
      formData.append('pinnedComment', 'null')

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
                {requests.map((request) => (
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

                    <button
                      className="secondary-button comments-toggle"
                      type="button"
                      onClick={() => toggleComments(request.id)}
                    >
                      💬 Комментарии
                    </button>

                    {openComments[request.id] && (
                      <div className="comments-block">
                        {request.pinnedComment && (
                          <div className="pinned-comment">
                            <span>
                              📌 <b>От администратора:</b> {request.pinnedComment}
                            </span>
                            <button
                              className="pinned-edit"
                              type="button"
                              onClick={() => startEditPinned(request)}
                            >
                              Изменить
                            </button>
                          </div>
                        )}

                        <div className="pinned-form">
                          <input
                            type="text"
                            placeholder="Закрепленная ссылка от администратора"
                            value={pinnedInputs[request.id] || ''}
                            onChange={(event) =>
                              setPinnedInputs((prev) => ({ ...prev, [request.id]: event.target.value }))
                            }
                          />
                          <button
                            className="primary-button"
                            type="button"
                            onClick={() => handleSavePinned(request.id)}
                          >
                            Сохранить ссылку
                          </button>
                        </div>

                        <div className="comments-list">
                          {request.comments?.map((c, i) => (
                            <div className="comment-item" key={i}>
                              <b>{c.author}:</b> {c.text}
                            </div>
                          ))}
                        </div>

                        <div className="comment-form">
                          <input
                            type="text"
                            placeholder="Комментарий"
                            value={commentText[request.id] || ''}
                            onChange={(event) =>
                              setCommentText((prev) => ({ ...prev, [request.id]: event.target.value }))
                            }
                          />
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
                ))}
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
