import { useEffect, useState, useRef } from "react"
import { supabase } from "../supbaseClient"

function App() {
  const [session, setSession] = useState(null)
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState("")
  const [usersOnline, setUsersOnline] = useState([])

  const chatContainerRef = useRef(null)
  const scroll = useRef()

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session)
    })

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session)
    })

    return () => subscription.unsubscribe()
  }, [])

  // sign in
  const signIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "google",
    })
  }

  // sign out
  const signOut = async () => {
    await supabase.auth.signOut()
  }

  useEffect(() => {
    if (!session?.user) {
      setUsersOnline([])
      return
    }
    const roomOne = supabase.channel("room_one", {
      config: {
        presence: {
          key: session?.user?.id,
        },
      },
    })

    roomOne.on("broadcast", { event: "message" }, (payload) => {
      setMessages((prevMessages) => [...prevMessages, payload.payload])
    })

    roomOne.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await roomOne.track({
          id: session?.user?.id,
        })
      }
    })

    roomOne.on("presence", { event: "sync" }, () => {
      const state = roomOne.presenceState()
      setUsersOnline(Object.keys(state))
    })

    return () => {
      roomOne.unsubscribe()
    }
  }, [session])

  // send message
  const sendMessage = async (e) => {
    e.preventDefault()
    if (!newMessage.trim()) return

    // Pobieranie imienia i nazwiska z metadanych Google (z zapasem na e-mail)
    const fullName = session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.name || session?.user?.email

    supabase.channel("room_one").send({
      type: "broadcast",
      event: "message",
      payload: {
        message: newMessage,
        full_name: fullName,
        user_name: session?.user?.user_metadata?.email,
        avatar: session?.user?.user_metadata?.avatar_url,
        timestamp: new Date().toISOString(),
      },
    })
    setNewMessage("")
  }

  // Format dokładnej daty i godziny 24h (np. "08.12.2026, 17:11")
  const formatFullDateTime24 = (isoString) => {
    if (!isoString) return ""
    const date = new Date(isoString)
    return date.toLocaleString("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    })
  }

  // Sprawdzenie, czy wiadomość pochodzi z tego samego dnia kalendarzowego
  const isSameCalendarDay = (iso1, iso2) => {
    if (!iso1 || !iso2) return false
    const d1 = new Date(iso1)
    const d2 = new Date(iso2)
    return d1.getFullYear() === d2.getFullYear() && d1.getMonth() === d2.getMonth() && d1.getDate() === d2.getDate()
  }

  // Etykieta na linii nad wiadomościami z danego dnia ("Dziś" lub data i godzina 1. wiadomości)
  const formatDayHeader = (isoString) => {
    if (!isoString) return ""
    const msgDate = new Date(isoString)
    const today = new Date()

    if (isSameCalendarDay(msgDate.toISOString(), today.toISOString())) {
      return "Dziś"
    }

    return formatFullDateTime24(isoString)
  }

  useEffect(() => {
    setTimeout(() => {
      if (chatContainerRef.current) {
        chatContainerRef.current.scrollTop = chatContainerRef.current.scrollHeight
      }
    }, 100)
  }, [messages])

  if (!session) {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-4 font-sans">
        <div className="bg-white p-8 rounded-none shadow-lg border border-gray-200 text-center max-w-sm w-full">
          <div className="w-16 h-16 bg-[#007aff] text-white rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl shadow-md">💬</div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">iChat</h1>
          <p className="text-sm text-gray-500 mb-6">Zaloguj się, aby dołączyć do rozmowy w czasie rzeczywistym</p>
          <button onClick={signIn} className="w-full py-3 px-4 bg-gray-200 hover:bg-gray-300 text-gray-600 font-semibold rounded-none transition duration-200 shadow-sm cursor-pointer">
            Sign in with Google
          </button>
        </div>
      </div>
    )
  } else {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-2 sm:p-6 font-sans">
        {/* Prostokątny główny kontener okna czatu */}
        <div className="bg-white border border-gray-200/80 max-w-3xl w-full h-[85vh] rounded-none shadow-xl flex flex-col overflow-hidden">
          {/* Header z efektem rozmycia */}
          <div className="flex justify-between items-center px-6 py-4 bg-gray-50/90 backdrop-blur-md border-b border-gray-200">
            <div>
              <p className="text-sm font-semibold text-gray-900">{session?.user?.user_metadata?.full_name || session?.user?.user_metadata?.email}</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
                <p className="text-xs text-gray-500">
                  {usersOnline.length} {usersOnline.length === 1 ? "user" : "users"} online
                </p>
              </div>
            </div>
            <button onClick={signOut} className="px-4 py-1.5 bg-gray-200/80 hover:bg-gray-300/80 text-gray-600 text-xs font-semibold rounded-none transition cursor-pointer">
              Sign out
            </button>
          </div>

          {/* Obszar wiadomości */}
          <div ref={chatContainerRef} className="flex-1 p-5 flex flex-col overflow-y-auto bg-white space-y-5">
            {messages.map((msg, idx) => {
              const prevMsg = idx > 0 ? messages[idx - 1] : null
              const showDayDivider = !prevMsg || !isSameCalendarDay(prevMsg.timestamp, msg.timestamp)

              const displayName = msg?.full_name || msg?.user_name || "Użytkownik"

              return (
                <div key={idx} className="w-full flex flex-col">
                  {/* Linia rozdzielająca dni z informacją "Dziś" lub datą i czasem 1. wiadomości */}
                  {showDayDivider && (
                    <div className="flex items-center my-4">
                      <div className="flex-1 border-t border-gray-200"></div>
                      <span className="px-3 text-xs font-medium text-gray-400">{formatDayHeader(msg?.timestamp)}</span>
                      <div className="flex-1 border-t border-gray-200"></div>
                    </div>
                  )}

                  {/* Wiersz wiadomości w stylu Slack/Teams: Awatar po lewej, obok Imię i Nazwisko + data po prawej, niżej czysta wiadomość */}
                  <div className="flex w-full items-start gap-3">
                    {/* Okrągły awatar po lewej */}
                    <img src={msg?.avatar} alt="avatar" className="w-9 h-9 rounded-full object-cover border border-gray-200 shrink-0 mt-0.5" />

                    {/* Kolumna z treścią */}
                    <div className="flex-1 min-w-0">
                      {/* Górna linia: Imię i nazwisko po lewej, data i godzina 24h po prawej */}
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-sm font-semibold text-gray-900 truncate">{displayName}</span>
                        <span className="text-[11px] text-gray-400 whitespace-nowrap shrink-0">{formatFullDateTime24(msg?.timestamp)}</span>
                      </div>

                      {/* Treść wiadomości poniżej – bez dymka */}
                      <p className="text-[15px] text-gray-800 leading-relaxed break-words mt-0.5">{msg.message}</p>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {/* Dolny pasek wprowadzania */}
          <form onSubmit={sendMessage} className="flex items-center gap-3 px-4 py-3 bg-white border-t border-gray-200">
            <input value={newMessage} onChange={(e) => setNewMessage(e.target.value)} type="text" placeholder="Napisz wiadomość..." className="flex-1 py-2.5 px-4 bg-[#f2f2f7] text-gray-900 placeholder-gray-400 text-[15px] rounded-none border border-gray-300/70 focus:outline-none focus:bg-white focus:border-[#007aff] transition" />
            <button type="submit" disabled={!newMessage.trim()} className="px-5 py-2.5 bg-gray-200 hover:bg-gray-300 disabled:bg-gray-100 text-gray-600 disabled:text-gray-400 text-sm font-semibold rounded-none transition cursor-pointer disabled:cursor-not-allowed shrink-0">
              Send
            </button>
            <span ref={scroll}></span>
          </form>
        </div>
      </div>
    )
  }
}

export default App
