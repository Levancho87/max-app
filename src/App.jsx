import { useEffect, useState } from 'react'
import './App.css'

const STORAGE_KEY = 'requests'

function readRequests() {
  const stored = localStorage.getItem(STORAGE_KEY)
  if (!stored) {
    return []
  }
  try {
    const parsed = JSON.parse(stored)
    return Array.isArray(parsed) ? parsed : []
  } catch (error) {
    console.error('Failed to parse requests', error)
    return []
  }
}

function App() {
  const [requests, setRequests] = useState([])
  const [screen, setScreen] = useState('home')
  const [userName, setUserName] = useState('Гость')
  const [name, setName] = useState('')
  const [price, setPrice] = useState('')

  useEffect(() => {
    window.WebApp?.ready()
    const firstName = window.WebApp?.initDataUnsafe?.user?.first_name
    setUserName(firstName || 'Гость')
    setRequests(readRequests())
  }, [])

  const saveRequests = (updated) => {
    setRequests(updated)
    localStorage.setItem(STORAGE_KEY, JSON.stringify(updated))
  }

  const handleVote = (id) => {
    const updated = requests.map((request) =>
      request.id === id
        ? { ...request, votes: (request.votes || 0) + 1 }
        : request,
    )
    saveRequests(updated)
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
    saveRequests([...requests, newRequest])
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

            {requests.length === 0 ? (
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
