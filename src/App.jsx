import { useEffect, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'requests'

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    window.WebApp?.ready()
    const firstName = window.WebApp?.initDataUnsafe?.user?.first_name
    setUserName(firstName || 'Гость')

    try {
      const stored = localStorage.getItem(STORAGE_KEY)
      const list = stored ? JSON.parse(stored) : []
      setRequests(Array.isArray(list) ? list : [])
    } catch (error) {
      console.error('Failed to load requests', error)
      setRequests([])
    }
    setLoading(false)
  }, [])

  const persist = (newRequests) => {
    setRequests(newRequests)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(newRequests))
  }

  const handleVote = (id) => {
    const newRequests = requests.map((request) =>
      request.id === id
        ? { ...request, votes: (request.votes || 0) + 1 }
        : request,
    )
    persist(newRequests)
  }

  const handleSubmit = (event) => {
    event.preventDefault()
    const newRequest = {
      id:
        typeof crypto !== 'undefined' && crypto.randomUUID
          ? crypto.randomUUID()
          : Date.now(),
      title: name,
      price,
      votes: 0,
    }
    persist([...requests, newRequest])
    setName('')
    setPrice('')
    setScreen('home')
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
