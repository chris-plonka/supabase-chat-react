import { useEffect, useRef, useState } from "react"
import { supabase } from "../supbaseClient"

function App() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState("")
  const [onlineUsers, setOnlineUsers] = useState([])
  const [selectedUser, setSelectedUser] = useState(null)
  const [sending, setSending] = useState(false)

  const chatContainerRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)

  const currentUserEmail = session?.user?.email?.toLowerCase().trim() || ""

  // Unikalne ID pokoju dla Ciebie i wybranej osoby (sortowanie alfabetyczne e-maili)
  const roomId =
    currentUserEmail && selectedUser?.email
      ? [currentUserEmail, selectedUser.email.toLowerCase().trim()].sort().join("_")
      : null

  // 1. Logowanie: pobranie sesji bezpośrednio z NextAuth bloga (/api/auth/session)
  useEffect(() => {
    mountedRef.current = true

    const fetchBlogSession = async () => {
      try {
        const response = await fetch("/api/auth/session", {
          credentials: "include",
        })

        if (response.ok) {
          const data = await response.json()

          if (mountedRef.current && data?.user?.email) {
            setSession({
              user: {
                id: data.user.email,
                email: data.user.email,
                user_metadata: {
                  full_name: data.user.name || data.user.email,
                  name: data.user.name || data.user.email,
                  avatar_url: data.user.image || "",
                },
              },
            })
            setAuthLoading(false)
            return
          }
        }
      } catch (err) {
        console.error("Błąd pobierania sesji z bloga:", err)
      }

      if (mountedRef.current) {
        setSession(null)
        setAuthLoading(false)
      }
    }

    fetchBlogSession()

    return () => {
      mountedRef.current = false
    }
  }, [])

  // Automatyczne ustawienie fokusa w polu wiadomości po wybraniu rozmówcy.
  useEffect(() => {
    if (!authLoading && session && selectedUser && inputRef.current) {
      inputRef.current.focus()
    }
  }, [authLoading, session, selectedUser])

  // Logowanie przez NextAuth bloga
  const signIn = () => {
    window.location.href = "/api/auth/signin?callbackUrl=/chat"
  }

  // Wylogowanie przez NextAuth bloga
  const signOut = () => {
    setSelectedUser(null)
    window.location.href = "/api/auth/signout?callbackUrl=/chat"
  }

  // 2. Globalny kanał obecności (lista zalogowanych użytkowników po lewej stronie).
  useEffect(() => {
    if (!session?.user) {
      setOnlineUsers([])
      return undefined
    }

    const metadata = session.user.user_metadata || {}
    const myProfile = {
      id: session.user.id,
      email: currentUserEmail,
      name: metadata.full_name || metadata.name || currentUserEmail,
      avatar: metadata.avatar_url || "",
    }

    const lobbyChannel = supabase.channel("global_lobby", {
      config: {
        presence: {
          key: currentUserEmail,
        },
      },
    })

    const updatePresence = () => {
      const presenceState = lobbyChannel.presenceState()
      const usersList = Object.values(presenceState)
        .flat()
        .filter((user) => user.email && user.email !== currentUserEmail)

      const uniqueUsers = Array.from(
        new Map(usersList.map((u) => [u.email, u])).values()
      )

      setOnlineUsers(uniqueUsers)
    }

    lobbyChannel
      .on("presence", { event: "sync" }, updatePresence)
      .on("presence", { event: "join" }, updatePresence)
      .on("presence", { event: "leave" }, updatePresence)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const { error } = await lobbyChannel.track(myProfile)
          if (error) {
            console.error("Błąd ustawiania statusu online:", error)
          }
        }
      })

    return () => {
      supabase.removeChannel(lobbyChannel)
    }
  }, [session?.user, currentUserEmail])

  // 3. Historia wiadomości oraz kanał Realtime dla wybranego pokoju 1-na-1.
  useEffect(() => {
    if (!session?.user?.id || !roomId) {
      setMessages([])
      return undefined
    }

    let active = true

    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .eq("room_id", roomId)
        .order("created_at", { ascending: true })

      if (!active) return

      if (error) {
        console.error("Błąd pobierania wiadomości:", error)
        return
      }

      setMessages(data || [])
    }

    fetchMessages()

    const privateRoom = supabase
      .channel(`room_${roomId}`)
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${roomId}`,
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
        }
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(privateRoom)
    }
  }, [session?.user?.id, roomId])

  // 4. Wysyłanie wiadomości do konkretnego pokoju w Supabase.
  const sendMessage = async (event) => {
    event.preventDefault()

    const textToSend = newMessage.trim()

    if (!textToSend || !session?.user || !roomId || sending) return

    const metadata = session.user.user_metadata || {}
    const fullName = metadata.full_name || metadata.name || session.user.email || "Użytkownik"

    setSending(true)
    setNewMessage("")

    try {
      const { data, error } = await supabase
        .from("messages")
        .insert([
          {
            room_id: roomId,
            message: textToSend,
            full_name: fullName,
            user_name: currentUserEmail,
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

  // Górny pasek nawigacyjny bloga (spójny z krzysztofplonka.pl)
  const BlogNavbar = () => (
    <nav className="w-full bg-white border-b border-gray-200 shrink-0">
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 h-14 flex items-center justify-between">
        <div className="flex items-center gap-6">
          <a
            href="/"
            className="text-lg font-bold text-gray-900 tracking-tight hover:text-[#007aff] transition"
          >
            One Blog
          </a>
          <div className="flex items-center gap-4 text-sm font-medium">
            <a
              href="/"
              className="text-gray-600 hover:text-gray-900 transition"
            >
              Strona główna
            </a>
            <a
              href="/chat"
              className="text-[#007aff] font-semibold border-b-2 border-[#007aff] py-4"
            >
              Chat
            </a>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {session ? (
            <>
              <span className="hidden sm:inline text-xs text-gray-500 truncate max-w-[180px]">
                {session.user.email}
              </span>
              <button
                onClick={signOut}
                className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-none transition cursor-pointer"
              >
                Wyloguj
              </button>
            </>
          ) : (
            <button
              onClick={signIn}
              className="px-3 py-1.5 bg-gray-900 hover:bg-gray-800 text-white text-xs font-semibold rounded-none transition cursor-pointer"
            >
              Log in
            </button>
          )}
        </div>
      </div>
    </nav>
  )

  if (authLoading) {
    return (
      <div className="w-full min-h-screen flex flex-col bg-[#f2f2f7] font-sans">
        <BlogNavbar />
        <div className="flex-1 flex justify-center items-center p-4">
          <p className="text-sm text-gray-500">Ładowanie czatu...</p>
        </div>
      </div>
    )
  }

  if (!session) {
    return (
      <div className="w-full min-h-screen flex flex-col bg-[#f2f2f7] font-sans">
        <BlogNavbar />
        <div className="flex-1 flex justify-center items-center p-4">
          <div className="bg-white p-8 rounded-none shadow-lg border border-gray-200 text-center max-w-sm w-full">
            <div className="w-16 h-16 bg-[#007aff] text-white rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl shadow-md">
              💬
            </div>
            <h1 className="text-xl font-bold text-gray-900 mb-2">iChat</h1>
            <p className="text-sm text-gray-500 mb-6">
              Zaloguj się kontem bloga, aby dołączyć do rozmowy w czasie rzeczywistym
            </p>
            <button
              onClick={signIn}
              className="w-full py-3 px-4 bg-gray-200 hover:bg-gray-300 text-gray-700 font-semibold rounded-none transition duration-200 shadow-sm cursor-pointer"
            >
              Sign in with Google
            </button>
          </div>
        </div>
      </div>
    )
  }

  const myDisplayName =
    session.user.user_metadata?.full_name ||
    session.user.user_metadata?.name ||
    session.user.email

  return (
    <div className="w-full h-screen flex flex-col bg-[#f2f2f7] font-sans overflow-hidden">
      {/* Górne menu bloga */}
      <BlogNavbar />

      {/* Kontener główny czatu */}
      <div className="flex-1 flex justify-center items-center p-2 sm:p-6 min-h-0">
        <div className="bg-white border border-gray-200/80 max-w-[1200px] w-full h-full rounded-none shadow-xl flex flex-col overflow-hidden">
          {/* Nagłówek czatu */}
          <header className="px-6 py-3.5 border-b border-gray-200 flex justify-between items-center bg-white shrink-0">
            <div>
              <p className="font-semibold text-gray-900">{myDisplayName}</p>
              <p className="text-xs text-gray-500">
                {onlineUsers.length} {onlineUsers.length === 1 ? "user" : "users"} online
              </p>
            </div>
            <a
              href="/"
              className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-none transition"
            >
              ← Powrót do bloga
            </a>
          </header>

          {/* Obszar roboczy: Lewy panel (użytkownicy) + Prawy panel (rozmowa) */}
          <div className="flex flex-1 min-h-0">
            {/* LEWY PANEL: Lista zalogowanych użytkowników */}
            <aside className="w-72 sm:w-80 border-r border-gray-200 bg-white flex flex-col shrink-0">
              <div className="px-4 py-3 border-b border-gray-200 bg-[#f9f9fb]">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-500">
                  Zalogowani użytkownicy
                </p>
              </div>

              <div className="flex-1 overflow-y-auto divide-y divide-gray-100">
                {onlineUsers.length === 0 ? (
                  <p className="p-4 text-xs text-gray-400 text-center">
                    Brak innych zalogowanych użytkowników online.
                  </p>
                ) : (
                  onlineUsers.map((user) => {
                    const isSelected = selectedUser?.email === user.email
                    const userInitials = (user.name || "U")
                      .split(/\s+/)
                      .filter(Boolean)
                      .slice(0, 2)
                      .map((part) => part[0])
                      .join("")
                      .toUpperCase()

                    return (
                      <button
                        key={user.email}
                        onClick={() => setSelectedUser(user)}
                        className={`w-full px-4 py-3 flex items-center gap-3 text-left transition cursor-pointer ${
                          isSelected
                            ? "bg-[#007aff]/10 border-l-4 border-l-[#007aff]"
                            : "hover:bg-[#f9f9fb]"
                        }`}
                      >
                        <div className="relative shrink-0">
                          {user.avatar ? (
                            <img
                              src={user.avatar}
                              alt={user.name}
                              className="w-9 h-9 rounded-full object-cover"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-full bg-[#007aff] text-white flex items-center justify-center text-xs font-bold">
                              {userInitials}
                            </div>
                          )}
                          <span className="absolute bottom-0 right-0 w-2.5 h-2.5 bg-green-500 border-2 border-white rounded-full"></span>
                        </div>

                        <div className="min-w-0 flex-1">
                          <p className="text-sm font-semibold text-gray-900 truncate">
                            {user.name}
                          </p>
                          <p className="text-xs text-gray-500 truncate">{user.email}</p>
                        </div>
                      </button>
                    )
                  })
                )}
              </div>
            </aside>

            {/* PRAWY PANEL: Okno prywatnej rozmowy 1-na-1 */}
            <main className="flex-1 flex flex-col min-w-0 bg-[#f9f9fb]">
              {!selectedUser ? (
                <div className="flex-1 flex items-center justify-center p-6 text-center">
                  <p className="text-sm text-gray-400">
                    Wybierz użytkownika z listy po lewej stronie, aby rozpocząć prywatną rozmowę.
                  </p>
                </div>
              ) : (
                <>
                  {/* Pasek aktywnego rozmówcy */}
                  <div className="px-6 py-3 border-b border-gray-200 bg-white flex items-center gap-2 shrink-0">
                    <span className="w-2 h-2 rounded-full bg-green-500"></span>
                    <span className="text-sm font-semibold text-gray-900">
                      Rozmowa z: {selectedUser.name}
                    </span>
                  </div>

                  {/* Lista wiadomości */}
                  <div
                    ref={chatContainerRef}
                    className="flex-1 overflow-y-auto p-6 space-y-4 bg-[#f9f9fb]"
                  >
                    {messages.length === 0 ? (
                      <p className="text-center text-xs text-gray-400 my-4">
                        Brak wiadomości w tej rozmowie. Napisz pierwszą wiadomość!
                      </p>
                    ) : (
                      messages.map((msg, index) => {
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
                            {showDayDivider && (
                              <div className="my-3 text-center">
                                <span className="px-3 py-1 text-xs text-gray-500 bg-gray-200/70 rounded-full">
                                  {formatDayHeader(messageTime)}
                                </span>
                              </div>
                            )}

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
                      })
                    )}
                  </div>

                  {/* Formularz wysyłania wiadomości */}
                  <form
                    onSubmit={sendMessage}
                    className="p-4 bg-white border-t border-gray-200 flex gap-2 shrink-0"
                  >
                    <input
                      ref={inputRef}
                      autoFocus
                      value={newMessage}
                      onChange={(e) => setNewMessage(e.target.value)}
                      type="text"
                      placeholder={`Napisz wiadomość do ${selectedUser.name}...`}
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
                </>
              )}
            </main>
          </div>
        </div>
      </div>
    </div>
  )
}

export default App
