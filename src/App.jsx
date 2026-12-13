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
  const [pinnedComment, setPinnedComment] = useState('')
  const [commentText, setCommentText] = useState({})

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
    const firstName = window.WebApp?.initDataUnsafe?.user?.first_name || 'Гость'
    setUserName(firstName)
    fetchRequests()
  }, [])

  const handleVote = async (id, type) => {
    try {
      await fetch(`${API_URL}/${id}/vote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ type }),
      })
      await fetchRequests()
    } catch (error) {
      console.error('Failed to vote', error)
    }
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

  const handleSubmit = async (event) => {
    event.preventDefault()
    try {
      const formData = new FormData()
      formData.append('title', name)
      formData.append('price', price)
      formData.append('pinnedComment', pinnedComment)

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
      setPinnedComment('')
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
                    {request.imageUrl && (
                      <img
                        className="request-image"
                        src={`https://max-app-backend-main.layero.app/uploads/${request.imageUrl}`}
                        alt={request.title}
                      />
                    )}
                    <div className="request-info">
                      <span className="request-title">{request.title}</span>
                      <span className="request-price">
                        {request.price} руб. · Одобряют: {request.approve_votes} | Против: {request.reject_votes}
                      </span>
                    </div>
                    <div className="request-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => handleVote(request.id, 'approve')}
                      >
                        👍 Одобряю
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => handleVote(request.id, 'reject')}
                      >
                        👎 Трата
                      </button>
                    </div>

                    {request.pinnedComment && (
                      <div style={{background: '#fff9c4', padding: '10px', borderRadius: '8px', marginTop: '10px'}}>
                        📌 <b>От администратора:</b> {request.pinnedComment}
                      </div>
                    )}

                    {request.comments?.map((c, i) => (
                      <div key={i} style={{marginTop: '5px'}}>
                        <b>{c.author}:</b> {c.text}
                      </div>
                    ))}

                    <div className="request-actions" style={{marginTop: '10px'}}>
                      <input
                        type="text"
                        placeholder="Комментарий"
                        value={commentText[request.id] || ''}
                        onChange={(event) =>
                          setCommentText((prev) => ({ ...prev, [request.id]: event.target.value }))
                        }
                      />
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => handleComment(request.id)}
                      >
                        Отправить
                      </button>
                    </div>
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
              <label className="field">
                <span>Закрепленный комментарий / Ссылка</span>
                <input
                  type="text"
                  value={pinnedComment}
                  onChange={(event) => setPinnedComment(event.target.value)}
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
