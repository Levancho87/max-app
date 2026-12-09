import { useEffect, useState } from 'react'
import './App.css'

const API_BASE = 'https://max-app-backend-main.layero.app'

function App() {
  const [userName, setUserName] = useState('Гость')
  const [screen, setScreen] = useState('home')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [requests, setRequests] = useState([])

  const loadRequests = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/requests`)
      const data = await res.json()
      setRequests(data)
    } catch (error) {
      console.error('Failed to load requests', error)
    }
  }

  useEffect(() => {
    window.WebApp?.ready()
    const firstName = window.WebApp?.initDataUnsafe?.user?.first_name
    setUserName(firstName || 'Гость')
  }, [])

  useEffect(() => {
    loadRequests()
  }, [])

  const handleSubmit = async () => {
    try {
      await fetch(`${API_BASE}/api/requests`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: name, price }),
      })
      await loadRequests()
      setName('')
      setPrice('')
      setScreen('home')
    } catch (error) {
      console.error('Failed to create request', error)
    }
  }

  const handleVote = async (id) => {
    try {
      await fetch(`${API_BASE}/api/requests/${id}/vote`, { method: 'POST' })
      await loadRequests()
    } catch (error) {
      console.error('Failed to vote', error)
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
            {requests.length > 0 && (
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
                        Голосовать ({request.votes ?? 0})
                      </button>
                      <button
                        className="secondary-button"
                        type="button"
                        onClick={() =>
                          window.WebApp?.shareMaxContent({
                            text: `Посмотри мой запрос: ${request.title} за ${request.price} руб.`,
                          })
                        }
                      >
                        Поделиться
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
            <form
              className="form"
              onSubmit={(event) => {
                event.preventDefault()
                handleSubmit()
              }}
            >
              <label className="field">
                <span>Название товара</span>
                <input
                  type="text"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                />
              </label>
              <label className="field">
                <span>Цена</span>
                <input
                  type="number"
                  value={price}
                  onChange={(event) => setPrice(event.target.value)}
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
