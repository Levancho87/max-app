import { useEffect, useState } from 'react'
import './App.css'

const API_BASE = 'https://max-app-backend-main.layero.app'

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [loading, setLoading] = useState(false)

  const loadRequests = async () => {
    try {
      setLoading(true)
      const res = await fetch(`${API_BASE}/api/requests`)
      const data = await res.json()
      const list = Array.isArray(data) ? data : data?.requests ?? data?.data ?? []
      setRequests(list)
    } catch (error) {
      console.error('Failed to load requests', error)
      setRequests([])
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    window.WebApp?.ready()
    const firstName = window.WebApp?.initDataUnsafe?.user?.first_name
    setUserName(firstName || 'Гость')
    loadRequests()
  }, [])

  const handleVote = async (id) => {
    try {
      await fetch(`${API_BASE}/api/requests/${id}/vote`, { method: 'POST' })
      await loadRequests()
    } catch (error) {
      console.error('Failed to vote', error)
    }
  }

  const handleSubmit = async (event) => {
    event.preventDefault()
    try {
      await fetch(`${API_BASE}/api/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name, price }),
      })
      setName('')
      setPrice('')
      setScreen('home')
      await loadRequests()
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

            {loading && requests.length === 0 ? (
              <p className="description">Загрузка...</p>
            ) : requests.length === 0 ? (
              <p className="description">Пока нет запросов</p>
            ) : (
              <ul className="request-list">
                {requests.map((request) => (
                  <li className="request-card" key={request.id}>
                    <div className="request-info">
                      <span className="request-title">{request.title}</span>
                      <span className="request-price">{request.price} руб.</span>
                    </div>
                    <div className="request-actions">
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() => handleVote(request.id)}
                      >
                        Голосовать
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
