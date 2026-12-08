import { useEffect, useRef, useState } from "react"
import { supabase } from "../supbaseClient"

function App() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState("")
  const [usersOnline, setUsersOnline] = useState([])
  const [sending, setSending] = useState(false)

  const chatContainerRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)

  // Logowanie: pobranie istniejącej sesji i nasłuchiwanie zmian autoryzacji.
  useEffect(() => {
    mountedRef.current = true

    let subscription

    const initializeAuth = async () => {
      const {
        data: { subscription: authSubscription },
      } = supabase.auth.onAuthStateChange((_event, nextSession) => {
        setSession(nextSession)
        setAuthLoading(false)
      })

      subscription = authSubscription

      const {
        data: { session: currentSession },
        error,
      } = await supabase.auth.getSession()

      if (error) {
        console.error("Błąd pobierania sesji:", error)
      }

      if (mountedRef.current) {
        setSession(currentSession)
        setAuthLoading(false)
      }
    }

    initializeAuth()

    return () => {
      mountedRef.current = false
      subscription?.unsubscribe()
    }
  }, [])

  // Automatyczne ustawienie fokusa w polu wiadomości po zalogowaniu.
  useEffect(() => {
    if (!authLoading && session && inputRef.current) {
      inputRef.current.focus()
    }
  }, [authLoading, session])

  // Logowanie przez Google.
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
    })

    if (error) {
      console.error("Błąd logowania Google:", error)
    }
  }

  // Wylogowanie.
  const signOut = async () => {
    const { error } = await supabase.auth.signOut()

    if (error) {
      console.error("Błąd wylogowania:", error)
    }
  }

  // Historia wiadomości oraz kanał Realtime i Presence.
  useEffect(() => {
    if (!session?.user?.id) {
      setUsersOnline([])
      setMessages([])
      return undefined
    }

    let active = true

    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .order("created_at", { ascending: true })

      if (!active) return

      if (error) {
        console.error("Błąd pobierania wiadomości:", error)
        return
      }

      setMessages(data || [])
    }

    fetchMessages()

    const roomOne = supabase.channel("room_one", {
      config: {
        presence: {
          key: session.user.id,
        },
      },
    })

    const updatePresence = () => {
      const presenceState = roomOne.presenceState()
      setUsersOnline(Object.keys(presenceState))
    }

    roomOne
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          if (!active) return

          setMessages((previousMessages) => {
            if (previousMessages.some((message) => message.id === payload.new.id)) {
              return previousMessages
            }

            return [...previousMessages, payload.new].sort((a, b) => {
              const timeA = new Date(a.created_at || a.timestamp || 0).getTime()
              const timeB = new Date(b.created_at || b.timestamp || 0).getTime()
              return timeA - timeB
            })
          })
        },
      )
      .on("presence", { event: "sync" }, updatePresence)
      .on("presence", { event: "join" }, updatePresence)
      .on("presence", { event: "leave" }, updatePresence)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const { error } = await roomOne.track({
            id: session.user.id,
          })

          if (error) {
            console.error("Błąd ustawiania statusu online:", error)
          }
        }
      })

    return () => {
      active = false
      supabase.removeChannel(roomOne)
    }
  }, [session?.user?.id])

  // Wysyłanie wiadomości do tabeli Supabase.
  const sendMessage = async (event) => {
    event.preventDefault()

    const textToSend = newMessage.trim()

    if (!textToSend || !session?.user || sending) return

    const metadata = session.user.user_metadata || {}
    const fullName = metadata.full_name || metadata.name || session.user.email || "Użytkownik"

    setSending(true)
    setNewMessage("")

    try {
      const { data, error } = await supabase
        .from("messages")
        .insert([
          {
            message: textToSend,
            full_name: fullName,
            user_name: metadata.email || session.user.email || "",
            avatar: metadata.avatar_url || "",
          },
        ])
        .select()
        .single()

      if (error) {
        console.error("Błąd wysyłania wiadomości do Supabase:", error)
        setNewMessage((currentValue) => currentValue || textToSend)
        return
      }

      // Natychmiastowe dopisanie do stanu na wypadek opóźnienia zdarzenia Realtime.
      if (data) {
        setMessages((previousMessages) => {
          if (previousMessages.some((message) => message.id === data.id)) {
            return previousMessages
          }
          return [...previousMessages, data]
        })
      }
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  // Format dokładnej daty i godziny 24h (np. "08.12.2026, 17:51").
  const formatFullDateTime24 = (isoString) => {
    if (!isoString) return ""

    const date = new Date(isoString)
    if (Number.isNaN(date.getTime())) return ""

    return date.toLocaleString("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
  }

  // Sprawdzenie, czy dwie daty przypadają na ten sam dzień kalendarzowy.
  const isSameCalendarDay = (iso1, iso2) => {
    if (!iso1 || !iso2) return false

    const date1 = new Date(iso1)
    const date2 = new Date(iso2)

    if (Number.isNaN(date1.getTime()) || Number.isNaN(date2.getTime())) {
      return false
    }

    return (
      date1.getFullYear() === date2.getFullYear() &&
      date1.getMonth() === date2.getMonth() &&
      date1.getDate() === date2.getDate()
    )
  }

  // Etykieta nad wiadomościami: „Dziś” albo data pierwszej wiadomości danego dnia.
  const formatDayHeader = (isoString) => {
    if (!isoString) return ""

    const messageDate = new Date(isoString)
    const today = new Date()

    if (isSameCalendarDay(messageDate.toISOString(), today.toISOString())) {
      return "Dziś"
    }

    return formatFullDateTime24(isoString)
  }

  // Zamiana adresów URL na bezpieczne, klikalne linki.
  const renderMessageWithLinks = (messageText) => {
    if (!messageText) return null

    const tokens = messageText.split(/(\s+)/)

    return tokens.map((token, index) => {
      if (/^\s+$/.test(token)) {
        return token
      }

      const cleanToken = token.replace(/[.,!?;:)"'\]]+$/, "")
      const trailingPunctuation = token.slice(cleanToken.length)

      const isUrl =
        /^https?:\/\/.+/i.test(cleanToken) ||
        /^www\..+\..+/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+\.[a-zA-Z]{2,}(\/.*)?$/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+\.(pl|com|net|org|eu|io|dev|app|info|biz|co|uk|de)(\/.*)?$/i.test(cleanToken)

      if (!isUrl) {
        return <span key={index}>{token}</span>
      }

      const href = /^https?:\/\//i.test(cleanToken) ? cleanToken : `https://${cleanToken}`

      return (
        <span key={index}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            style={{ color: "#007aff", textDecoration: "underline" }}
            className="text-[#007aff] underline hover:text-[#0056b3] cursor-pointer break-all"
          >
            {cleanToken}
          </a>
          {trailingPunctuation}
        </span>
      )
    })
  }

  // Przewijanie do najnowszej wiadomości po zmianie listy.
  useEffect(() => {
    const container = chatContainerRef.current

    if (container) {
      container.scrollTop = container.scrollHeight
    }
  }, [messages])

  if (authLoading) {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-4 font-sans">
        <p className="text-sm text-gray-500">Ładowanie czatu...</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-4 font-sans">
        <div className="bg-white p-8 rounded-none shadow-lg border border-gray-200 text-center max-w-sm w-full">
          <div className="w-16 h-16 bg-[#007aff] text-white rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl shadow-md">
            💬
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">iChat</h1>
          <p className="text-sm text-gray-500 mb-6">
            Zaloguj się, aby dołączyć do rozmowy w czasie rzeczywistym
          </p>
          <button
            onClick={signIn}
            className="w-full py-3 px-4 bg-gray-200 hover:bg-gray-300 text-gray-600 font-semibold rounded-none transition duration-200 shadow-sm cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    )
  }

   return (
    <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-2 sm:p-6 font-sans">
      {/* Prostokątne okno czatu o szerokości maksymalnej 1200px */}
      <div className="bg-white border border-gray-200/80 max-w-[1200px] w-full h-[85vh] rounded-none shadow-xl flex flex-col overflow-hidden">
        {/* Nagłówek */}
        <header className="px-6 py-4 border-b border-gray-200 flex justify-between items-center bg-white">
          <div>
            <p className="font-semibold text-gray-900">
              {session.user.user_metadata?.full_name ||
                session.user.user_metadata?.name ||
                session.user.email}
            </p>
            <p className="text-xs text-gray-500">
              {usersOnline.length} {usersOnline.length === 1 ? "user" : "users"} online
            </p>
          </div>
          <button
            onClick={signOut}
            className="px-4 py-2 bg-gray-200 hover:bg-gray-300 text-gray-700 text-sm font-semibold rounded-none transition cursor-pointer"
          >
            Sign out
          </button>
        </header>

        {/* Lista wiadomości */}
        <div
          ref={chatContainerRef}
          className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#f9f9fb]"
        >
          {messages.map((msg, index) => {
            const previousMessage = index > 0 ? messages[index - 1] : null
            const messageTime = msg.created_at || msg.timestamp
            const previousTime = previousMessage
              ? previousMessage.created_at || previousMessage.timestamp
              : null
            const showDayDivider =
              !previousMessage || !isSameCalendarDay(previousTime, messageTime)
            const displayName = msg.full_name || msg.user_name || "Użytkownik"
            const avatar = msg.avatar || ""
            const initials = displayName
              .split(/\s+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((part) => part[0])
              .join("")
              .toUpperCase()

            return (
              <div key={msg.id || index} className="w-full flex flex-col">
                {/* Separator dnia */}
                {showDayDivider && (
                  <div className="my-3 text-center">
                    <span className="px-3 py-1 text-xs text-gray-500 bg-gray-200/70 rounded-full">
                      {formatDayHeader(messageTime)}
                    </span>
                  </div>
                )}

                {/* Wiersz wiadomości: awatar, nazwa po lewej, data i godzina po prawej */}
                <div className="flex items-start gap-3">
                  {avatar ? (
                    <img
                      src={avatar}
                      alt={displayName}
                      className="w-9 h-9 rounded-full object-cover shrink-0"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-full bg-[#007aff] text-white flex items-center justify-center text-xs font-bold shrink-0">
                      {initials || "U"}
                    </div>
                  )}

                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-baseline gap-2">
                      <span className="font-semibold text-sm text-gray-900">
                        {displayName}
                      </span>
                      <span className="text-xs text-gray-400 shrink-0">
                        {formatFullDateTime24(messageTime)}
                      </span>
                    </div>
                    <p className="text-sm text-gray-800 mt-1 break-words">
                      {renderMessageWithLinks(msg.message)}
                    </p>
                  </div>
                </div>
              </div>
            )
          })}
        </div>

        {/* Formularz wysyłania wiadomości z odstępem z boków i od dołu */}
        <form
          onSubmit={sendMessage}
          className="p-4 bg-white border-t border-gray-200 flex gap-2"
        >
          <input
            ref={inputRef}
            autoFocus
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            type="text"
            placeholder="Napisz wiadomość..."
            className="flex-1 py-2.5 px-4 bg-[#f2f2f7] text-gray-900 placeholder-gray-400 text-[15px] rounded-none border border-gray-300/70 focus:outline-none focus:bg-white focus:border-[#007aff] transition"
          />
          <button
            type="submit"
            disabled={!newMessage.trim() || sending}
            className="px-5 py-2.5 bg-gray-200 hover:bg-gray-300 disabled:bg-gray-100 text-gray-600 disabled:text-gray-400 text-sm font-semibold rounded-none transition cursor-pointer disabled:cursor-not-allowed shrink-0"
          >
            {sending ? "Wysyłanie..." : "Send"}
          </button>
        </form>
      </div>
    </div>
  )
}

export default App;