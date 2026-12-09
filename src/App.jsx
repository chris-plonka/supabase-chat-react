import { useEffect, useRef, useState } from "react"
import { supabase } from "../supbaseClient"

function App() {
  const [session, setSession] = useState(null)
  const [authLoading, setAuthLoading] = useState(true)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState("")
  const [sending, setSending] = useState(false)

  // Lista wszystkich zalogowanych użytkowników oraz aktualnie wybrany rozmówca
  const [onlineUsers, setOnlineUsers] = useState([])
  const [selectedUser, setSelectedUser] = useState(null)

  const chatContainerRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)

  const currentUserEmail = session?.user?.email?.toLowerCase().trim() || ""

  // Unikalne ID pokoju dla Ciebie i wybranej osoby z lewej listy
  const roomId = currentUserEmail && selectedUser?.email ? [currentUserEmail, selectedUser.email.toLowerCase().trim()].sort().join("_") : null

  // 1. AUTORYZACJA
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
      } = await supabase.auth.getSession()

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

  const signIn = async () => {
    await supabase.auth.signInWithOAuth({ provider: "google" })
  }

  const signOut = async () => {
    await supabase.auth.signOut()
    setSelectedUser(null)
  }

  // 2. GLOBALNY KANAŁ OBECNOŚCI (Lista zalogowanych użytkowników z lewej strony)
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

    const syncOnlineUsers = () => {
      const state = lobbyChannel.presenceState()
      // Wyciągamy dane każdego zalogowanego użytkownika (pomijając samego siebie)
      const usersList = Object.values(state)
        .flat()
        .filter((user) => user.email !== currentUserEmail)

      setOnlineUsers(usersList)
    }

    lobbyChannel
      .on("presence", { event: "sync" }, syncOnlineUsers)
      .on("presence", { event: "join" }, syncOnlineUsers)
      .on("presence", { event: "leave" }, syncOnlineUsers)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await lobbyChannel.track(myProfile)
        }
      })

    return () => {
      supabase.removeChannel(lobbyChannel)
    }
  }, [session?.user, currentUserEmail])

  // 3. PRYWATNY POKÓJ ROZMOWY (Wiadomości z wybranym użytkownikiem)
  useEffect(() => {
    if (!session?.user?.id || !roomId) {
      setMessages([])
      return undefined
    }

    let active = true

    const fetchMessages = async () => {
      const { data, error } = await supabase.from("messages").select("*").eq("room_id", roomId).order("created_at", { ascending: true })

      if (active && !error) {
        setMessages(data || [])
      }
    }

    fetchMessages()

    const privateChannel = supabase
      .channel(`chat_${roomId}`)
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
          setMessages((prev) => {
            if (prev.some((m) => m.id === payload.new.id)) return prev
            return [...prev, payload.new]
          })
        },
      )
      .subscribe()

    return () => {
      active = false
      supabase.removeChannel(privateChannel)
    }
  }, [session?.user?.id, roomId])

  // Automatyczne przewijanie czatu na dół
  useEffect(() => {
    if (chatContainerRef.current) {
      chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight
    }
  }, [messages])

  // Fokus na polu tekstowym po wybraniu rozmówcy
  useEffect(() => {
    if (selectedUser && inputRef.current) {
      inputRef.current.focus()
    }
  }, [selectedUser])

  // 4. WYSYŁANIE WIADOMOŚCI
  const sendMessage = async (event) => {
    event.preventDefault()
    const textToSend = newMessage.trim()
    if (!textToSend || !session?.user || !roomId || sending) return

    const metadata = session.user.user_metadata || {}
    const fullName = metadata.full_name || metadata.name || currentUserEmail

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

      if (!error && data) {
        setMessages((prev) => (prev.some((m) => m.id === data.id) ? prev : [...prev, data]))
      }
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }

  // EKRAN ŁADOWANIA I LOGOWANIA
  if (authLoading) {
    return <div className="flex h-screen items-center justify-center">Ładowanie...</div>
  }

  if (!session) {
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-4 bg-gray-100">
        <h1 className="text-2xl font-bold">Czat 1-na-1</h1>
        <button onClick={signIn} className="rounded-lg bg-blue-600 px-6 py-3 font-medium text-white hover:bg-blue-700">
          Zaloguj się przez Google
        </button>
      </div>
    )
  }

  // GŁÓWNY WIDOK CZATU (LEWY PANEL + PRAWY PANEL)
  return (
    <div className="flex h-screen bg-gray-100">
      {/* LEWY PANEL: LISTA ZALOGOWANYCH UŻYTKOWNIKÓW */}
      <aside className="flex w-80 flex-col border-r border-gray-300 bg-white">
        <div className="border-b border-gray-200 p-4">
          <div className="flex items-center justify-between">
            <span className="font-semibold text-gray-800">Online ({onlineUsers.length})</span>
            <button onClick={signOut} className="text-xs text-red-500 hover:underline">
              Wyloguj
            </button>
          </div>
          <p className="mt-1 truncate text-xs text-gray-500">Zalogowano jako: {currentUserEmail}</p>
        </div>

        <div className="flex-1 overflow-y-auto p-2">
          {onlineUsers.length === 0 ? (
            <p className="p-4 text-center text-sm text-gray-400">Brak innych zalogowanych użytkowników. Otwórz aplikację w drugim oknie lub na innym koncie, aby przetestować.</p>
          ) : (
            <ul className="space-y-1">
              {onlineUsers.map((user) => {
                const isSelected = selectedUser?.email === user.email
                return (
                  <li key={user.email}>
                    <button onClick={() => setSelectedUser(user)} className={`flex w-full items-center gap-3 rounded-lg p-3 text-left transition ${isSelected ? "bg-blue-50 text-blue-700" : "hover:bg-gray-100"}`}>
                      <div className="relative">
                        {user.avatar ? <img src={user.avatar} alt={user.name} className="h-10 w-10 rounded-full object-cover" /> : <div className="flex h-10 w-10 items-center justify-center rounded-full bg-blue-500 font-bold text-white">{user.name.charAt(0).toUpperCase()}</div>}
                        <span className="absolute bottom-0 right-0 h-3 w-3 rounded-full border-2 border-white bg-green-500"></span>
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-medium text-gray-900">{user.name}</p>
                        <p className="truncate text-xs text-gray-500">{user.email}</p>
                      </div>
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </aside>

      {/* PRAWY PANEL: OKNO ROZMOWY */}
      <main className="flex flex-1 flex-col bg-gray-50">
        {!selectedUser ? (
          <div className="flex flex-1 items-center justify-center text-gray-400">Wybierz użytkownika z listy po lewej stronie, aby rozpocząć rozmowę</div>
        ) : (
          <>
            {/* Nagłówek rozmowy */}
            <header className="flex items-center justify-between border-b border-gray-200 bg-white p-4 shadow-sm">
              <div className="flex items-center gap-3">
                {selectedUser.avatar ? <img src={selectedUser.avatar} alt={selectedUser.name} className="h-9 w-9 rounded-full object-cover" /> : <div className="flex h-9 w-9 items-center justify-center rounded-full bg-blue-500 font-bold text-white">{selectedUser.name.charAt(0).toUpperCase()}</div>}
                <div>
                  <h2 className="font-semibold text-gray-800">{selectedUser.name}</h2>
                  <div className="flex items-center gap-1.5">
                    <span className="h-2 w-2 rounded-full bg-green-500"></span>
                    <p className="text-xs text-gray-500">{selectedUser.email}</p>
                  </div>
                </div>
              </div>
            </header>

            {/* Lista wiadomości */}
            <div ref={chatContainerRef} className="flex-1 space-y-3 overflow-y-auto p-4">
              {messages.length === 0 ? (
                <p className="mt-10 text-center text-sm text-gray-400">Brak wiadomości. Przywitaj się!</p>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.user_name === currentUserEmail
                  return (
                    <div key={msg.id} className={`flex flex-col ${isMine ? "items-end" : "items-start"}`}>
                      <div className={`max-w-md rounded-2xl px-4 py-2 text-sm shadow-sm ${isMine ? "bg-blue-600 text-white" : "border border-gray-200 bg-white text-gray-800"}`}>{renderMessageWithLinks(msg.message)}</div>
                      <span className="mt-1 px-1 text-[11px] text-gray-400">{formatFullDateTime24(msg.created_at)}</span>
                    </div>
                  )
                })
              )}
            </div>

            {/* Pole wpisywania wiadomości */}
            <form onSubmit={sendMessage} className="flex items-center gap-2 border-t border-gray-200 bg-white p-4">
              <input ref={inputRef} type="text" value={newMessage} onChange={(e) => setNewMessage(e.target.value)} placeholder={`Napisz do ${selectedUser.name}...`} className="flex-1 rounded-full border border-gray-300 px-4 py-2 text-sm focus:border-blue-500 focus:outline-none" />
              <button type="submit" disabled={!newMessage.trim() || sending} className="rounded-full bg-blue-600 px-6 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:opacity-50">
                {sending ? "Wysyłanie..." : "Wyślij"}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  )
}
export default App;
