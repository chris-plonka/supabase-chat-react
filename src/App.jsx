// @ts-nocheck
import { useEffect, useMemo, useRef, useState } from "react"
import { createClient } from "@supabase/supabase-js"
import { supabase } from "../supbaseClient"

const ALWAYS_VISIBLE_ADMIN = {
  id: "admin-krzysztof-plonka",
  email: "krzysztofplonka1976@gmail.com",
  name: "Krzysztof Płonka",
  avatar: "",
  source: "offline",
}

// Kompresuje zdjęcie w przeglądarce PRZED wysłaniem do Supabase Storage.
// Maksymalna szerokość/wysokość: 1600 px; wynik JPEG, jakość 82%.
// PDF-y nie są kompresowane i są wysyłane w oryginalnej postaci.
async function compressImage(file, maxDimension = 1600, quality = 0.82) {
  if (!file || !file.type?.startsWith("image/")) return file

  const objectUrl = URL.createObjectURL(file)

  try {
    const image = await new Promise((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error("Nie udało się odczytać zdjęcia."))
      img.src = objectUrl
    })

    const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight))
    const canvas = document.createElement("canvas")
    canvas.width = Math.max(1, Math.round(image.naturalWidth * scale))
    canvas.height = Math.max(1, Math.round(image.naturalHeight * scale))

    const context = canvas.getContext("2d")
    if (!context) throw new Error("Przeglądarka nie obsługuje kompresji zdjęć.")

    // Białe tło zapobiega czarnym obszarom przy konwersji PNG z przezroczystością do JPEG.
    context.fillStyle = "#ffffff"
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.drawImage(image, 0, 0, canvas.width, canvas.height)

    const blob = await new Promise((resolve, reject) => {
      canvas.toBlob(
        (result) => result ? resolve(result) : reject(new Error("Nie udało się skompresować zdjęcia.")),
        "image/jpeg",
        quality
      )
    })

    // Jeżeli wynik nie jest mniejszy, zachowujemy oryginał.
    if (blob.size >= file.size) return file

    const originalBaseName = file.name.replace(/\.[^.]+$/, "") || "zdjecie"
    return new File([blob], `${originalBaseName}.jpg`, {
      type: "image/jpeg",
      lastModified: Date.now(),
    })
  } catch (error) {
    console.warn("Kompresja zdjęcia nie powiodła się — wysyłam oryginał:", error)
    return file
  } finally {
    URL.revokeObjectURL(objectUrl)
  }
}



// Klient połączony z bazą danych BLOGA (tabela "User")
const BLOG_SUPABASE_URL =
  import.meta.env?.VITE_BLOG_SUPABASE_URL || "https://lngupnuohjcuwxjfebqd.supabase.co"
const BLOG_SUPABASE_ANON_KEY = import.meta.env?.VITE_BLOG_SUPABASE_ANON_KEY || ""

// Osobny klient bloga jest opcjonalny; bez klucza czat nadal działa,
// ale lista użytkowników bloga nie zostanie pobrana.
const blogSupabase =
  BLOG_SUPABASE_ANON_KEY && BLOG_SUPABASE_ANON_KEY !== "WKLEJ_TUTAJ_ANON_KEY_BLOGA"
    ? createClient(BLOG_SUPABASE_URL, BLOG_SUPABASE_ANON_KEY)
    : null

// Konwersja klucza publicznego VAPID do formatu Uint8Array wymaganego przez PushManager
function urlBase64ToUint8Array(base64String) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4)
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/")
  const rawData = window.atob(base64)
  return Uint8Array.from([...rawData].map((char) => char.charCodeAt(0)))
}

// Pobiera obrazek w tle i zapisuje go w localStorage jako Base64, aby nigdy nie migał przy przeładowaniu
async function cacheAvatarAsBase64(imageUrl) {
  if (!imageUrl || imageUrl.startsWith("data:")) return imageUrl
  try {
    const res = await fetch(imageUrl, { referrerPolicy: "no-referrer" })
    if (!res.ok) return imageUrl
    const blob = await res.blob()
    return await new Promise((resolve) => {
      const reader = new FileReader()
      reader.onloadend = () => resolve(typeof reader.result === "string" ? reader.result : imageUrl)
      reader.onerror = () => resolve(imageUrl)
      reader.readAsDataURL(blob)
    })
  } catch {
    return imageUrl
  }
}

// Pomocniczy komponent avatara z ochroną przed blokadą Google (403/429) i fallbackiem na inicjały
function UserAvatar({ src, name, sizeClass = "w-9 h-9", textClass = "text-xs", bgClass = "bg-[#007aff] text-white" }) {
  const [imgError, setImgError] = useState(false)

  useEffect(() => {
    setImgError(false)
  }, [src])

  if (src && !imgError) {
    return (
      <img
        src={src}
        alt={name || "Avatar"}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-full object-cover shrink-0`}
      />
    )
  }

  const initials = (name || "U")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase()

  return (
    <div className={`${sizeClass} rounded-full ${bgClass} flex items-center justify-center ${textClass} font-bold shrink-0`}>
      {initials || "U"}
    </div>
  )
}

const readCachedSession = () => {
  if (typeof window === "undefined") return null
  try {
    const cached = localStorage.getItem("kp_chat_user")
    if (!cached) return null
    const parsed = JSON.parse(cached)
    if (!parsed?.email) return null
    const normalizedEmail = parsed.email.toLowerCase().trim()
    return {
      user: {
        id: parsed.id || normalizedEmail,
        email: normalizedEmail,
        user_metadata: {
          full_name: parsed.name || normalizedEmail,
          name: parsed.name || normalizedEmail,
          avatar_url: parsed.avatar || parsed.rawAvatarUrl || "",
        },
      },
    }
  } catch {
    return null
  }
}

function App() {
  const [selectedImage, setSelectedImage] = useState(null)
  const [imagePreview, setImagePreview] = useState("")
  const [uploadingImage, setUploadingImage] = useState(false)
  const [lightboxImage, setLightboxImage] = useState("")
  const fileInputRef = useRef(null)

  // Zamknięcie podglądu zdjęcia klawiszem Escape.
  useEffect(() => {
    if (!lightboxImage) return
    const handleKeyDown = (event) => {
      if (event.key === "Escape") setLightboxImage("")
    }
    window.addEventListener("keydown", handleKeyDown)
    return () => window.removeEventListener("keydown", handleKeyDown)
  }, [lightboxImage])

  const handleImageSelect = (e) => {
    const file = e.target.files?.[0]
    if (!file) return

    const isImage = file.type.startsWith("image/")
    const isPdf = file.type === "application/pdf" || file.name.toLowerCase().endsWith(".pdf")

    if (!isImage && !isPdf) {
      alert("Wybierz zdjęcie (JPG, PNG, WebP) lub dokument PDF.")
      e.target.value = ""
      return
    }

    if (file.size > 20 * 1024 * 1024) {
      alert("Maksymalny rozmiar załącznika to 20 MB.")
      e.target.value = ""
      return
    }

    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setSelectedImage(file)
    setImagePreview(isImage ? URL.createObjectURL(file) : "")
  }

  const clearSelectedImage = () => {
    if (imagePreview) URL.revokeObjectURL(imagePreview)
    setSelectedImage(null)
    setImagePreview("")
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  const [session, setSession] = useState(() => readCachedSession())
  const [authLoading, setAuthLoading] = useState(() => !readCachedSession())
  const [messages, setMessages] = useState([])
  const [newMessage, setNewMessage] = useState("")
  const [onlineUsers, setOnlineUsers] = useState(() => {
    if (typeof window === "undefined") return []
    try {
      const cached = localStorage.getItem("kp_online_users")
      return cached ? JSON.parse(cached) : []
    } catch {
      return []
    }
  })

  // Wszyscy zarejestrowani użytkownicy z bazy BLOGA (tabela "User") oraz fraza wyszukiwania
  const [blogUsers, setBlogUsers] = useState([])
  const [searchQuery, setSearchQuery] = useState("")

  // Nadawcy nieprzeczytanych wiadomości, którzy są obecnie offline (pozostają na liście z szarą kropką)
  const [offlineUnreadSenders, setOfflineUnreadSenders] = useState({})
  const [selectedUser, setSelectedUser] = useState(null)
  const [unreadByRoom, setUnreadByRoom] = useState({})
  const [sending, setSending] = useState(false)

  // Stany powiadomień Web Push (obsługa iOS Safari, Android oraz Desktop)
  const [pushSupported, setPushSupported] = useState(false)
  const [notificationPermission, setNotificationPermission] = useState("default")
  const [pushSubscribed, setPushSubscribed] = useState(false)
  const [subscribingPush, setSubscribingPush] = useState(false)

  // Stany dla paska nawigacji (identycznego jak w blogu)
  const [darkMode, setDarkMode] = useState(() => {
    if (typeof window !== "undefined") {
      return (
        localStorage.getItem("theme") === "dark" ||
        document.documentElement.classList.contains("dark")
      )
    }
    return false
  })
  const [menuOpen, setMenuOpen] = useState(false)

  const chatContainerRef = useRef(null)
  const inputRef = useRef(null)
  const mountedRef = useRef(true)
  const dropdownRef = useRef(null)
  const hasHistoryEntryRef = useRef(false)
  // Refy zapobiegają przywracaniu starych liczników przez opóźnione zapytania/realtime.
  const activeRoomIdRef = useRef(null)
  const localReadAtRef = useRef({})


  useEffect(() => {
    return () => {
      if (imagePreview) URL.revokeObjectURL(imagePreview)
    }
  }, [imagePreview])

  const currentUserEmail = session?.user?.email?.toLowerCase().trim() || ""

  const getRoomId = (email1, email2) => {
    if (!email1 || !email2) return null
    return [email1.toLowerCase().trim(), email2.toLowerCase().trim()].sort().join("_")
  }

  const roomId = getRoomId(currentUserEmail, selectedUser?.email)

  useEffect(() => {
    activeRoomIdRef.current = roomId
  }, [roomId])

  const totalUnreadCount = Object.values(unreadByRoom).reduce((sum, count) => sum + count, 0)

  // Synchronizacja plakietki (licznika nieprzeczytanych wiadomości) na ikonie aplikacji (PWA Badging API)
  useEffect(() => {
    if (typeof navigator !== "undefined" && "setAppBadge" in navigator) {
      if (totalUnreadCount > 0) {
        navigator.setAppBadge(totalUnreadCount).catch(() => {})
      } else if ("clearAppBadge" in navigator) {
        navigator.clearAppBadge().catch(() => {})
      }
    }
  }, [totalUnreadCount])

  // Sprawdzenie wsparcia i aktualnego statusu Web Push przy starcie
  useEffect(() => {
    if (typeof window === "undefined") return

    const isSupported =
      "Notification" in window &&
      "serviceWorker" in navigator &&
      "PushManager" in window

    setPushSupported(isSupported)

    if ("Notification" in window) {
      setNotificationPermission(Notification.permission)
    }

    if (!isSupported || !currentUserEmail) return

    const syncExistingSubscription = async () => {
      try {
        const registration = await navigator.serviceWorker.register("/sw.js")
        await navigator.serviceWorker.ready
        const existingSub = await registration.pushManager.getSubscription()

        if (existingSub) {
          setPushSubscribed(true)
          const subJson = existingSub.toJSON()
          if (subJson.endpoint && subJson.keys?.p256dh && subJson.keys?.auth) {
            await supabase.from("push_subscriptions").upsert(
              {
                user_email: currentUserEmail,
                endpoint: subJson.endpoint,
                p256dh: subJson.keys.p256dh,
                auth: subJson.keys.auth,
              },
              { onConflict: "endpoint" }
            )
          }
        }
      } catch (err) {
        console.warn("Błąd sprawdzania subskrypcji Push:", err)
      }
    }

    syncExistingSubscription()
  }, [currentUserEmail])

  // Funkcja wywoływana bezpośrednio po kliknięciu przycisku "Włącz powiadomienia" (wymagane przez iOS Safari)
  const handleEnablePushNotifications = async () => {
    if (!pushSupported || !currentUserEmail || subscribingPush) return

    setSubscribingPush(true)
    try {
      const permission = await Notification.requestPermission()
      setNotificationPermission(permission)

      if (permission !== "granted") {
        return
      }

      const registration = await navigator.serviceWorker.register("/sw.js")
      await navigator.serviceWorker.ready

      const vapidPublicKey = import.meta.env?.VITE_VAPID_PUBLIC_KEY
      if (!vapidPublicKey) {
        console.error("Brak zmiennej VITE_VAPID_PUBLIC_KEY w pliku .env")
        return
      }

      let subscription = await registration.pushManager.getSubscription()
      if (!subscription) {
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(vapidPublicKey),
        })
      }

      const subJson = subscription.toJSON()
      if (subJson.endpoint && subJson.keys?.p256dh && subJson.keys?.auth) {
        const { error } = await supabase.from("push_subscriptions").upsert(
          {
            user_email: currentUserEmail,
            endpoint: subJson.endpoint,
            p256dh: subJson.keys.p256dh,
            auth: subJson.keys.auth,
          },
          { onConflict: "endpoint" }
        )

        if (!error) {
          setPushSubscribed(true)
        } else {
          console.error("Błąd zapisu subskrypcji Push w Supabase:", error.message)
        }
      }
    } catch (err) {
      console.error("Błąd aktywacji powiadomień Push:", err)
    } finally {
      setSubscribingPush(false)
    }
  }

  // Wymuszenie odświeżenia ikony (favicon-32x32.png) z pominięciem agresywnej pamięci podręcznej przeglądarki
  useEffect(() => {
    const existingLinks = document.querySelectorAll("link[rel*='icon']")
    existingLinks.forEach((el) => el.remove())

    const newLink = document.createElement("link")
    newLink.rel = "icon"
    newLink.type = "image/png"
    newLink.href = `/favicon/favicon-32x32.png?v=${Date.now()}`

    document.head.appendChild(newLink)
  }, [])

  // Pobranie wszystkich użytkowników z bazy BLOGA (tabela "User"), którzy kiedykolwiek zalogowali się na bloga
  useEffect(() => {
    if (!currentUserEmail || !blogSupabase) return

    let isMounted = true

    const fetchAllBlogUsers = async () => {
      try {
        const { data, error } = await blogSupabase
          .from("User")
          .select("id, name, email, image")
          .order("name", { ascending: true })

        if (!isMounted) return

        if (error) {
          console.error("Błąd pobierania listy użytkowników z bazy bloga:", error.message)
          return
        }

        if (data) {
          const normalized = data
            .filter((u) => u.email && u.email.toLowerCase().trim() !== currentUserEmail)
            .map((u) => {
              const email = u.email.toLowerCase().trim()
              return {
                id: u.id || email,
                email,
                name: u.name || email,
                avatar: u.image || "",
                source: "offline",
              }
            })

          setBlogUsers(normalized)
        }
      } catch (err) {
        console.error("Wyjątek podczas pobierania użytkowników bloga:", err)
      }
    }

    fetchAllBlogUsers()

    return () => {
      isMounted = false
    }
  }, [currentUserEmail])

  // Oznaczenie pokoju jako przeczytany w tabeli chat_reads.
  // Najpierw aktualizujemy stan lokalny i znacznik czasu, aby spóźnione
  // pobranie wiadomości nie mogło ponownie pokazać starego licznika.
  const markRoomAsRead = async (targetRoomId, partnerEmail = null) => {
    if (!currentUserEmail || !targetRoomId) return

    const readAt = Date.now()
    localReadAtRef.current[targetRoomId] = readAt

    setUnreadByRoom((prev) => {
      if (!(targetRoomId in prev)) return prev
      const updated = { ...prev }
      delete updated[targetRoomId]
      return updated
    })

    if (partnerEmail) {
      const normalizedPartner = partnerEmail.toLowerCase().trim()
      setOfflineUnreadSenders((prev) => {
        if (!prev[normalizedPartner]) return prev
        const updated = { ...prev }
        delete updated[normalizedPartner]
        return updated
      })
    }

    const { error } = await supabase.from("chat_reads").upsert(
      {
        user_email: currentUserEmail,
        room_id: targetRoomId,
        last_read_at: new Date(readAt).toISOString(),
      },
      { onConflict: "user_email,room_id" }
    )

    if (error) {
      console.error("Nie udało się zapisać odczytu rozmowy:", error)
    }
  }

  // Synchronizacja trybu ciemnego/jasnego z klasą .dark i localStorage
  useEffect(() => {
    const root = document.documentElement
    if (darkMode) {
      root.classList.add("dark")
      localStorage.setItem("theme", "dark")
    } else {
      root.classList.remove("dark")
      localStorage.setItem("theme", "light")
    }
  }, [darkMode])

  // Zamykanie rozwijanego menu awatara po kliknięciu poza nim
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        setMenuOpen(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  // Obsługa systemowego przycisku i gestu "Wstecz" na telefonie
  const openConversation = (user) => {
    if (!selectedUser) {
      window.history.pushState({ chatRoomOpen: true }, "")
      hasHistoryEntryRef.current = true
    }
    setSelectedUser(user)

    // Ustaw ref synchronicznie, zanim React uruchomi efekty i zapytania.
    const targetRoomId = getRoomId(currentUserEmail, user?.email)
    activeRoomIdRef.current = targetRoomId
    if (targetRoomId) markRoomAsRead(targetRoomId, user?.email)
  }

  const closeConversation = () => {
    // Nie kasuj hasHistoryEntryRef przed history.back(). Zdarzenie popstate
    // musi zobaczyć flagę, aby zamknąć rozmowę już po wykonaniu cofnięcia.
    if (hasHistoryEntryRef.current) {
      window.history.back()
      return
    }

    activeRoomIdRef.current = null
    setSelectedUser(null)
  }

  useEffect(() => {
    const handlePopState = () => {
      if (!hasHistoryEntryRef.current) return

      hasHistoryEntryRef.current = false
      activeRoomIdRef.current = null
      setSelectedUser(null)
    }

    window.addEventListener("popstate", handlePopState)
    return () => window.removeEventListener("popstate", handlePopState)
  }, [])

  // 1. Logowanie: weryfikacja sesji z NextAuth bloga (/api/auth/session) z buforowaniem Base64 i blokadą migania awatara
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
            const normalizedEmail = data.user.email.toLowerCase().trim()
            const normalizedName = data.user.name || normalizedEmail
            const rawAvatarUrl = data.user.image || ""

            let existing = null
            try {
              const existingRaw = localStorage.getItem("kp_chat_user")
              existing = existingRaw ? JSON.parse(existingRaw) : null
            } catch {
              existing = null
            }

            const hasBase64Cached = Boolean(existing?.avatar && existing.avatar.startsWith("data:"))

            if (
              existing &&
              existing.email === normalizedEmail &&
              existing.name === normalizedName &&
              existing.rawAvatarUrl === rawAvatarUrl &&
              (hasBase64Cached || !rawAvatarUrl)
            ) {
              setAuthLoading(false)
              return
            }

            const cachedBase64 =
              hasBase64Cached && existing?.rawAvatarUrl === rawAvatarUrl
                ? existing.avatar
                : await cacheAvatarAsBase64(rawAvatarUrl)

            const freshCache = {
              id: data.user.id || normalizedEmail,
              email: normalizedEmail,
              name: normalizedName,
              avatar: cachedBase64 || rawAvatarUrl,
              rawAvatarUrl: rawAvatarUrl,
            }

            localStorage.setItem("kp_chat_user", JSON.stringify(freshCache))

            const freshUser = {
              id: freshCache.id,
              email: freshCache.email,
              user_metadata: {
                full_name: freshCache.name,
                name: freshCache.name,
                avatar_url: freshCache.avatar,
              },
            }

            if (mountedRef.current) {
              setSession((prev) => {
                if (
                  prev?.user?.email === freshUser.email &&
                  prev?.user?.user_metadata?.avatar_url === freshUser.user_metadata.avatar_url &&
                  prev?.user?.user_metadata?.full_name === freshUser.user_metadata.full_name
                ) {
                  return prev
                }
                return { user: freshUser }
              })
              setAuthLoading(false)
            }
            return
          }
        }
      } catch (err) {
        console.error("Błąd pobierania sesji z bloga:", err)
      }

      if (mountedRef.current) {
        localStorage.removeItem("kp_chat_user")
        setSession(null)
        setAuthLoading(false)
      }
    }

    fetchBlogSession()

    return () => {
      mountedRef.current = false
    }
  }, [])

  // Pobranie początkowych nieprzeczytanych wiadomości oraz danych nadawców offline (z bazy messages)
  useEffect(() => {
    if (!currentUserEmail) {
      setUnreadByRoom({})
      setOfflineUnreadSenders({})
      return
    }

    let active = true

    const fetchAllUnread = async () => {
      const { data: reads } = await supabase
        .from("chat_reads")
        .select("room_id, last_read_at")
        .eq("user_email", currentUserEmail)

      const readMap = new Map(
        (reads || []).map((r) => [r.room_id, new Date(r.last_read_at).getTime()])
      )

      const { data: msgs } = await supabase
        .from("messages")
        .select("room_id, created_at, user_name, full_name, avatar")
        .ilike("room_id", `%${currentUserEmail}%`)
        .neq("user_name", currentUserEmail)
        .order("created_at", { ascending: true })

      if (!msgs) return

      const counts = {}
      const sendersMap = {}

      msgs.forEach((msg) => {
        // Otwarta rozmowa jest traktowana jako przeczytana — nie przywracaj jej licznika
        // nawet wtedy, gdy początkowe pobieranie nieprzeczytanych zakończy się po jej otwarciu.
        if (roomId && msg.room_id === roomId) return

        const lastRead = Math.max(
          readMap.get(msg.room_id) || 0,
          localReadAtRef.current[msg.room_id] || 0
        )
        const msgTime = new Date(msg.created_at).getTime()
        if (msgTime > lastRead) {
          counts[msg.room_id] = (counts[msg.room_id] || 0) + 1

          const senderEmail = (msg.user_name || "").toLowerCase().trim()
          if (senderEmail && senderEmail !== currentUserEmail) {
            sendersMap[senderEmail] = {
              id: senderEmail,
              email: senderEmail,
              name: msg.full_name || senderEmail,
              avatar: msg.avatar || "",
              source: "offline",
            }
          }
        }
      })

      if (!active) return
      setUnreadByRoom(counts)
      setOfflineUnreadSenders(sendersMap)
    }

    fetchAllUnread()
    return () => {
      active = false
    }
  }, [currentUserEmail, roomId])

  useEffect(() => {
    if (!authLoading && session && selectedUser && inputRef.current) {
      inputRef.current.focus()
    }
  }, [authLoading, session, selectedUser])

  const signIn = () => {
    window.location.href = `/login?redirect=${encodeURIComponent("/chat")}`
  }

  const signOut = () => {
    activeRoomIdRef.current = null
    setSelectedUser(null)
    localStorage.removeItem("kp_chat_user")
    localStorage.removeItem("kp_online_users")
    window.location.href = "/api/auth/signout?callbackUrl=/"
  }

  // 2. Globalny kanał obecności (lista zalogowanych użytkowników z deduplikacją blog vs chat i buforowaniem)
  useEffect(() => {
    if (!session?.user || !currentUserEmail) {
      setOnlineUsers([])
      return undefined
    }

    let publicAvatarUrl = session.user.user_metadata?.avatar_url || ""
    try {
      const cachedRaw = localStorage.getItem("kp_chat_user")
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw)
        if (parsed?.rawAvatarUrl) {
          publicAvatarUrl = parsed.rawAvatarUrl
        }
      }
    } catch {
      // ignoruj błąd parsowania
    }

    const metadata = session.user.user_metadata || {}
    const myProfile = {
      id: session.user.id,
      email: currentUserEmail,
      name: metadata.full_name || metadata.name || currentUserEmail,
      avatar: publicAvatarUrl.startsWith("data:") ? "" : publicAvatarUrl,
      source: "chat",
    }

    let leaveTimeout = null

    const lobbyChannel = supabase.channel("global_lobby", {
      config: {
        presence: {
          key: currentUserEmail,
        },
      },
    })

    const updatePresence = () => {
      const presenceState = lobbyChannel.presenceState()

      const deduplicatedOthers = Object.values(presenceState)
        .map((presences) => presences.find((p) => p.source === "chat") || presences[0])
        .filter((user) => user?.email && user.email.toLowerCase().trim() !== currentUserEmail)

      const uniqueUsers = Array.from(
        new Map(deduplicatedOthers.map((u) => [u.email.toLowerCase().trim(), u])).values()
      )

      setOnlineUsers(uniqueUsers)
      localStorage.setItem("kp_online_users", JSON.stringify(uniqueUsers))
    }

    const handleJoinOrSync = () => {
      if (leaveTimeout) {
        clearTimeout(leaveTimeout)
        leaveTimeout = null
      }
      updatePresence()
    }

    const handleLeave = () => {
      if (leaveTimeout) clearTimeout(leaveTimeout)
      leaveTimeout = setTimeout(() => {
        updatePresence()
      }, 2500)
    }

    lobbyChannel
      .on("presence", { event: "sync" }, handleJoinOrSync)
      .on("presence", { event: "join" }, handleJoinOrSync)
      .on("presence", { event: "leave" }, handleLeave)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const { error } = await lobbyChannel.track(myProfile)
          if (error) {
            console.error("Błąd ustawiania statusu online:", error)
          }
        }
      })

    return () => {
      if (leaveTimeout) clearTimeout(leaveTimeout)
      supabase.removeChannel(lobbyChannel)
    }
  }, [session?.user, currentUserEmail])

  // Globalne nasłuchiwanie nowych wiadomości do aktualizacji liczników i zapisu nadawcy (gdy wyjdzie z czatu przed odczytaniem)
  useEffect(() => {
    if (!currentUserEmail) return undefined

    const globalMsgChannel = supabase
      .channel("global-unread-listener")
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          const newMsg = payload.new
          const senderEmail = (newMsg.user_name || "").toLowerCase().trim()

          if (
            newMsg.room_id?.includes(currentUserEmail) &&
            senderEmail &&
            senderEmail !== currentUserEmail
          ) {
            if (newMsg.room_id === activeRoomIdRef.current) {
              markRoomAsRead(newMsg.room_id, senderEmail)
            } else {
              setUnreadByRoom((prev) => ({
                ...prev,
                [newMsg.room_id]: (prev[newMsg.room_id] || 0) + 1,
              }))

              setOfflineUnreadSenders((prev) => ({
                ...prev,
                [senderEmail]: {
                  id: senderEmail,
                  email: senderEmail,
                  name: newMsg.full_name || senderEmail,
                  avatar: newMsg.avatar || prev[senderEmail]?.avatar || "",
                  source: "offline",
                },
              }))
            }
          }
        }
      )
      .subscribe()

    return () => {
      supabase.removeChannel(globalMsgChannel)
    }
  }, [currentUserEmail, roomId])

  // 3. Historia wiadomości oraz kanał Realtime dla wybranego pokoju 1-na-1
  useEffect(() => {
    if (!session?.user?.id || !roomId) {
      setMessages([])
      return undefined
    }

    let active = true

    markRoomAsRead(roomId, selectedUser?.email)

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
  }, [session?.user?.id, roomId, selectedUser?.email])
  
  
  
  

  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  
  

   // 4. Wysyłanie wiadomości i zdjęć do Supabase
  const sendMessage = async (event) => {
    event.preventDefault()

    const textToSend = newMessage.trim()

    if ((!textToSend && !selectedImage) || !session?.user || !roomId || sending) return

    const metadata = session.user.user_metadata || {}
    const fullName = metadata.full_name || metadata.name || session.user.email || "Użytkownik"

    let publicAvatarUrl = metadata.avatar_url || ""
    try {
      const cachedRaw = localStorage.getItem("kp_chat_user")
      if (cachedRaw) {
        const parsed = JSON.parse(cachedRaw)
        if (parsed?.rawAvatarUrl) {
          publicAvatarUrl = parsed.rawAvatarUrl
        }
      }
    } catch {
      // ignoruj błąd parsowania
    }

    setSending(true)
    const imageToUpload = selectedImage
    setNewMessage("")
    clearSelectedImage()

    try {
      let uploadedImageUrl = null

      if (imageToUpload) {
        // Kompresja odbywa się przed uploadem. Dokumenty PDF pozostają bez zmian.
        setUploadingImage(true)
        const isPdf = imageToUpload.type === "application/pdf" || imageToUpload.name.toLowerCase().endsWith(".pdf")
        const fileToUpload = isPdf ? imageToUpload : await compressImage(imageToUpload, 1600, 0.82)
        const fileExt = isPdf ? "pdf" : (fileToUpload.type === "image/jpeg" ? "jpg" : fileToUpload.name.split(".").pop().toLowerCase())
        const safeOriginalName = fileToUpload.name
          .normalize("NFKD")
          .replace(/[^a-zA-Z0-9._-]/g, "_")
          .slice(-100)
        const fileName = `${roomId}/${Date.now()}-${Math.random().toString(36).slice(2)}-${safeOriginalName || `attachment.${fileExt}`}`

        console.info("Załącznik przed wysłaniem:", {
          oryginalnyRozmiar: imageToUpload.size,
          rozmiarDoWyslania: fileToUpload.size,
          skompresowano: fileToUpload !== imageToUpload,
        })

        const { error: uploadError } = await supabase.storage
          .from("chat-images")
          .upload(fileName, fileToUpload, {
            contentType: fileToUpload.type || (isPdf ? "application/pdf" : undefined),
            upsert: false,
          })

        if (uploadError) {
          console.error("Błąd przesyłania załącznika:", uploadError)
          setNewMessage((currentValue) => currentValue || textToSend)
          alert(`Nie udało się przesłać załącznika: ${uploadError.message}`)
          return
        }

        const { data: publicUrlData } = supabase.storage
          .from("chat-images")
          .getPublicUrl(fileName)

        uploadedImageUrl = publicUrlData.publicUrl
      }

      const { data, error } = await supabase
        .from("messages")
        .insert([
          {
            room_id: roomId,
            message: textToSend,
            image_url: uploadedImageUrl,
            full_name: fullName,
            user_name: currentUserEmail,
            avatar: publicAvatarUrl.startsWith("data:") ? "" : publicAvatarUrl,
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
        markRoomAsRead(roomId, selectedUser?.email)
        setMessages((previousMessages) => {
          if (previousMessages.some((message) => message.id === data.id)) {
            return previousMessages
          }
          return [...previousMessages, data]
        })
      }
    } finally {
      setUploadingImage(false)
      setSending(false)
      inputRef.current?.focus()
    }
  }


  // Połączona lista kontaktów: wszyscy zarejestrowani użytkownicy bloga,
  // z nadpisaniem statusu na podstawie kanału obecności Realtime.
  const displayedUsers = useMemo(() => {
    const mergedMap = new Map()
    const onlineMap = new Map()

    onlineUsers.forEach((user) => {
      const email = (user.email || "").toLowerCase().trim()
      if (email) onlineMap.set(email, { ...user, email, isOnline: true })
    })

    const adminEmail = ALWAYS_VISIBLE_ADMIN.email.toLowerCase().trim()
    const isCurrentUserAdmin = currentUserEmail === adminEmail

    // Wstaw najpierw wszystkich zarejestrowanych użytkowników jako offline.
    // Obecność Realtime poniżej nadpisuje ich statusem blog/czat.
    blogUsers.forEach((user) => {
      const email = (user.email || "").toLowerCase().trim()
      if (!email || email === currentUserEmail) return
      mergedMap.set(email, { ...user, email, isOnline: false, source: "offline" })
    })

    // Użytkownicy aktywni: source="chat" oznacza zielony, pozostałe źródła (blog) pomarańczowy.
    onlineMap.forEach((user, email) => {
      if (email !== currentUserEmail) mergedMap.set(email, user)
    })

    // Zachowaj specjalny, zawsze widoczny kontakt administratora.
    if (!isCurrentUserAdmin) {
      const blogAdmin = blogUsers.find((user) => user.email === adminEmail)
      if (!mergedMap.has(adminEmail)) {
        mergedMap.set(adminEmail, {
          ...ALWAYS_VISIBLE_ADMIN,
          id: blogAdmin?.id || ALWAYS_VISIBLE_ADMIN.id,
          name: blogAdmin?.name || ALWAYS_VISIBLE_ADMIN.name,
          avatar: blogAdmin?.avatar || ALWAYS_VISIBLE_ADMIN.avatar,
          email: adminEmail,
          isOnline: false,
          source: "offline",
        })
      }
    }

    // Nadawcy nieprzeczytanych wiadomości mogą nie występować już w tabeli User.
    Object.values(offlineUnreadSenders).forEach((sender) => {
      const email = (sender.email || "").toLowerCase().trim()
      const targetRoomId = getRoomId(currentUserEmail, email)
      const hasUnread = targetRoomId && (unreadByRoom[targetRoomId] || 0) > 0
      if (email && email !== currentUserEmail && !mergedMap.has(email) && hasUnread) {
        mergedMap.set(email, { ...sender, email, isOnline: false, source: "offline" })
      }
    })

    // Nie usuwaj rozmówcy z listy, jeśli lista z bloga chwilowo się odświeża.
    if (selectedUser?.email) {
      const email = selectedUser.email.toLowerCase().trim()
      if (!mergedMap.has(email)) {
        mergedMap.set(email, { ...selectedUser, email, isOnline: false, source: "offline" })
      }
    }

    const query = searchQuery.trim().toLowerCase()
    let users = Array.from(mergedMap.values())
    if (query) {
      users = users.filter((user) =>
        (user.name || "").toLowerCase().includes(query) || user.email.includes(query)
      )
    }

    return users.sort((a, b) => {
      if (a.email === adminEmail) return -1
      if (b.email === adminEmail) return 1
      const statusRank = (user) => user.source === "chat" ? 0 : user.isOnline ? 1 : 2
      const rankDifference = statusRank(a) - statusRank(b)
      if (rankDifference) return rankDifference
      return (a.name || a.email).localeCompare(b.name || b.email, "pl")
    })
  }, [onlineUsers, blogUsers, searchQuery, offlineUnreadSenders, unreadByRoom, currentUserEmail, selectedUser])

  // Sprawdzenie, czy aktualny rozmówca w prawym panelu jest obecnie online
  const isSelectedUserOnline = useMemo(() => {
    if (!selectedUser?.email) return false
    const selectedEmail = selectedUser.email.toLowerCase().trim()
    return onlineUsers.some((u) => u.email.toLowerCase().trim() === selectedEmail)
  }, [onlineUsers, selectedUser])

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

  const isSameCalendarDay = (iso1, iso2) => {
    if (!iso1 || !iso2) return false
    const date1 = new Date(iso1)
    const date2 = new Date(iso2)
    if (Number.isNaN(date1.getTime()) || Number.isNaN(date2.getTime())) return false

    return (
      date1.getFullYear() === date2.getFullYear() &&
      date1.getMonth() === date2.getMonth() &&
      date1.getDate() === date2.getDate()
    )
  }

  const formatDayHeader = (isoString) => {
    if (!isoString) return ""
    const messageDate = new Date(isoString)
    const today = new Date()
    if (isSameCalendarDay(messageDate.toISOString(), today.toISOString())) {
      return "Dziś"
    }
    return formatFullDateTime24(isoString)
  }

  const renderMessageWithLinks = (messageText) => {
    if (!messageText) return null
    const tokens = messageText.split(/(\s+)/)

    return tokens.map((token, index) => {
      if (/^\s+$/.test(token)) return token

      const cleanToken = token.replace(/[.,!?;:)"'\]]+$/, "")
      const trailingPunctuation = token.slice(cleanToken.length)

      const isUrl =
        /^https?:\/\/.+/i.test(cleanToken) ||
        /^www\..+\..+/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+\.[a-zA-Z]{2,}(\/.*)?$/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+\.(pl|com|net|org|eu|io|dev|app|info|biz|co|uk|de)(\/.*)?$/i.test(cleanToken)

      if (!isUrl) return <span key={index}>{token}</span>

      const href = /^https?:\/\//i.test(cleanToken) ? cleanToken : `https://${cleanToken}`

      return (
        <span key={index}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#007aff] underline hover:text-[#0056b3] cursor-pointer break-all"
          >
            {cleanToken}
          </a>
          {trailingPunctuation}
        </span>
      )
    })
  }

  // Przewijanie rozmowy do najnowszej wiadomości.
  // Uruchamiamy je zarówno po zmianie wiadomości, jak i po otwarciu
  // innej rozmowy. Dodatkowe klatki uwzględniają renderowanie DOM i zdjęć.
  useEffect(() => {
    if (!selectedUser) return

    let timeoutId
    let animationFrameId

    const scrollToLatestMessage = () => {
      const container = chatContainerRef.current
      if (!container) return
      container.scrollTop = container.scrollHeight
    }

    animationFrameId = window.requestAnimationFrame(() => {
      scrollToLatestMessage()
      animationFrameId = window.requestAnimationFrame(scrollToLatestMessage)
    })
    timeoutId = window.setTimeout(scrollToLatestMessage, 150)

    return () => {
      window.cancelAnimationFrame(animationFrameId)
      window.clearTimeout(timeoutId)
    }
  }, [messages, selectedUser?.email])

  const myDisplayName =
    session?.user?.user_metadata?.full_name ||
    session?.user?.user_metadata?.name ||
    session?.user?.email ||
    ""
  const myAvatar = session?.user?.user_metadata?.avatar_url || ""

  // Wspólny pasek nawigacji
  const renderNavbar = () => (
    <header
      className={`fixed inset-x-0 top-0 z-40 shadow-sm saturate-100 backdrop-blur-[10px] border-b transition-colors ${
        darkMode
          ? "bg-zinc-950/75 border-zinc-800 text-zinc-100"
          : "bg-white/75 border-gray-200/80 text-gray-900"
      }`}
    >
      <div className="mx-auto flex h-[60px] w-full min-w-0 max-w-[1200px] items-center justify-between gap-2 overflow-hidden px-4">
        <a
          href="https://krzysztofplonka.pl"
          target="_self"
          className="text-lg font-bold tracking-tight hover:opacity-80 transition"
        >
          One Blog
        </a>

        <div className="flex min-w-0 shrink-0 items-center gap-2 sm:gap-3">
          {/* Transparentny przycisk Chat z migającą zieloną kropką, ikoną dymku i licznikiem nieprzeczytanych wiadomości */}
          <a
            href="/chat"
            className={`relative inline-flex shrink-0 whitespace-nowrap items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition cursor-pointer bg-transparent ${
              darkMode
                ? "hover:bg-zinc-800 text-zinc-100"
                : "hover:bg-gray-100 text-gray-900"
            }`}
          >
            <span className="w-2 h-2 rounded-full bg-green-500 animate-pulse shrink-0"></span>
            <svg
              xmlns="http://www.w3.org/2000/svg"
              width="16"
              height="16"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.2"
              strokeLinecap="round"
              strokeLinejoin="round"
              className="shrink-0"
            >
              <path d="M7.9 20A9 9 0 1 0 4 16.1L2 22Z" />
            </svg>
            <span>Chat</span>
            {totalUnreadCount > 0 && (
              <span className="pointer-events-none absolute -right-1 -top-1 z-10 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white shadow-sm">
                {totalUnreadCount > 99 ? "99+" : totalUnreadCount}
              </span>
            )}
          </a>

          {/* ThemeToggle (Słońce / Księżyc) */}
          <button
            type="button"
            onClick={() => setDarkMode((prev) => !prev)}
            aria-label="Toggle theme"
            className={`inline-flex h-9 w-9 items-center justify-center rounded-md transition cursor-pointer ${
              darkMode ? "hover:bg-zinc-800 text-zinc-100" : "hover:bg-gray-100 text-gray-900"
            }`}
          >
            {darkMode ? (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            ) : (
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="20"
                height="20"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
              >
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2" />
                <path d="M12 20v2" />
                <path d="m4.93 4.93 1.41 1.41" />
                <path d="m17.66 17.66 1.41 1.41" />
                <path d="M2 12h2" />
                <path d="M20 12h2" />
                <path d="m6.34 17.66-1.41 1.41" />
                <path d="m19.07 4.93-1.41 1.41" />
              </svg>
            )}
          </button>

          {/* Menu użytkownika */}
          {!session ? (
            <button
              type="button"
              onClick={signIn}
              className={`inline-flex h-9 items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition cursor-pointer ${
                darkMode
                  ? "bg-zinc-100 text-zinc-900 hover:bg-zinc-200"
                  : "bg-zinc-900 text-white hover:bg-zinc-800"
              }`}
            >
              Log in
            </button>
          ) : (
            <div className="relative" ref={dropdownRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((prev) => !prev)}
                className="rounded-full outline-none focus:outline-none cursor-pointer flex items-center"
              >
                <div className="rounded-full border border-gray-300/50 overflow-hidden">
                  <UserAvatar
                    src={myAvatar}
                    name={myDisplayName}
                    sizeClass="h-9 w-9"
                    bgClass={darkMode ? "bg-zinc-800 text-zinc-100" : "bg-gray-200 text-gray-800"}
                  />
                </div>
              </button>

              {menuOpen && (
                <div
                  className={`absolute right-0 mt-2 w-56 rounded-md border p-1 shadow-lg z-50 ${
                    darkMode
                      ? "bg-zinc-900 border-zinc-800 text-zinc-100"
                      : "bg-white border-gray-200 text-gray-900"
                  }`}
                >
                  <a
                    href={`/users/${session.user.id}`}
                    className={`block rounded-sm px-2.5 py-2 text-sm transition ${
                      darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"
                    }`}
                  >
                    <div className="font-medium truncate">{myDisplayName}</div>
                    <div
                      className={`text-xs truncate ${
                        darkMode ? "text-zinc-400" : "text-gray-500"
                      }`}
                    >
                      {currentUserEmail}
                    </div>
                  </a>

                  <div
                    className={`my-1 h-px ${darkMode ? "bg-zinc-800" : "bg-gray-200"}`}
                  />

                  <a
                    href="/me/posts"
                    className={`block rounded-sm px-2.5 py-1.5 text-sm transition ${
                      darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"
                    }`}
                  >
                    Posts
                  </a>
                  <a
                    href="/me/settings"
                    className={`block rounded-sm px-2.5 py-1.5 text-sm transition ${
                      darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"
                    }`}
                  >
                    Settings
                  </a>

                  <div
                    className={`my-1 h-px ${darkMode ? "bg-zinc-800" : "bg-gray-200"}`}
                  />

                  <a
                    target="_blank"
                    rel="noopener noreferrer"
                    href="mailto:info@krzysztofplonka.pl?subject=Bug%20Report%20for%20Threads%20Application"
                    className={`block rounded-sm px-2.5 py-1.5 text-sm transition ${
                      darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"
                    }`}
                  >
                    Report a bug
                  </a>
                  <button
                    type="button"
                    onClick={signOut}
                    className={`w-full text-left rounded-sm px-2.5 py-1.5 text-sm transition cursor-pointer ${
                      darkMode ? "hover:bg-zinc-800" : "hover:bg-gray-100"
                    }`}
                  >
                    Log out
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </header>
  )

  if (authLoading) {
    return (
      <div
        className={`w-full min-h-screen pt-[60px] flex justify-center items-center font-sans ${
          darkMode ? "bg-zinc-950 text-zinc-400" : "bg-[#f2f2f7] text-gray-500"
        }`}
      >
        {renderNavbar()}
        <p className="text-sm">Ładowanie czatu...</p>
      </div>
    )
  }

  if (!session) {
    return (
      <div
        className={`w-full min-h-screen pt-[60px] flex justify-center items-center p-4 font-sans ${
          darkMode ? "bg-zinc-950 text-zinc-100" : "bg-[#f2f2f7] text-gray-900"
        }`}
      >
        {renderNavbar()}
        <div
          className={`p-8 rounded-none shadow-lg border text-center max-w-sm w-full ${
            darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
          }`}
        >
          <div className="w-16 h-16 bg-[#007aff] text-white rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl shadow-md">
            💬
          </div>
          <h1 className="text-xl font-bold mb-2">iChat</h1>
          <p
            className={`text-sm mb-6 ${
              darkMode ? "text-zinc-400" : "text-gray-500"
            }`}
          >
            Zaloguj się przez konto bloga, aby dołączyć do rozmowy w czasie rzeczywistym
          </p>
          <button
            onClick={signIn}
            className={`w-full py-3 px-4 font-semibold rounded-none transition duration-200 shadow-sm cursor-pointer ${
              darkMode
                ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                : "bg-gray-200 hover:bg-gray-300 text-gray-700"
            }`}
          >
            Log in
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`w-full min-w-0 max-w-full min-h-screen overflow-x-hidden pt-[60px] flex justify-center items-center p-0 sm:p-6 font-sans transition-colors ${
        darkMode ? "bg-zinc-950 text-zinc-100" : "bg-[#f2f2f7] text-gray-900"
      }`}
    >
      {renderNavbar()}

      <div
        className={`border-0 sm:border max-w-[1200px] min-w-0 w-full h-[calc(100vh-60px)] sm:h-[calc(100vh-100px)] rounded-none shadow-xl flex flex-col overflow-hidden ${
          darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200/80"
        }`}
      >
        {/* Pasek statusu czatu z dyskretnym przyciskiem aktywacji powiadomień Push */}
        <div
          className={`${
            selectedUser ? "hidden md:flex" : "flex"
          } px-4 sm:px-6 py-3 border-b justify-between items-center gap-3 shrink-0 ${
            darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
          }`}
        >
          <div className="min-w-0">
            <p className="font-semibold text-sm truncate">{myDisplayName}</p>
            <p className={`text-xs ${darkMode ? "text-zinc-400" : "text-gray-500"}`}>
              {onlineUsers.length} {onlineUsers.length === 1 ? "user" : "users"} online
            </p>
          </div>

          {/* Dyskretny przycisk "Włącz powiadomienia" (wymagany m.in. na iPhone iOS Safari) */}
          {pushSupported && !pushSubscribed && notificationPermission !== "denied" && (
            <button
              type="button"
              onClick={handleEnablePushNotifications}
              disabled={subscribingPush}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium border transition cursor-pointer shrink-0 ${
                darkMode
                  ? "bg-zinc-800/80 hover:bg-zinc-800 border-zinc-700 text-zinc-200"
                  : "bg-gray-50 hover:bg-gray-100 border-gray-200 text-gray-700"
              }`}
            >
              <svg
                xmlns="http://www.w3.org/2000/svg"
                width="13"
                height="13"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="text-[#007aff] shrink-0"
              >
                <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" />
                <path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
              </svg>
              <span>{subscribingPush ? "Włączanie..." : "Włącz powiadomienia"}</span>
            </button>
          )}
        </div>

        {/* Obszar roboczy: Lewy panel (wyszukiwarka + użytkownicy) + Prawy panel (rozmowa) */}
        <div className="flex flex-1 min-h-0 min-w-0 max-w-full overflow-hidden">
          {/* LEWY PANEL: Wyszukiwarka wszystkich użytkowników bloga + lista aktywnych i offline */}
          <aside
            className={`${
              selectedUser ? "hidden md:flex" : "flex"
            } w-full min-w-0 max-w-full md:w-80 md:border-r flex-col shrink-0 overflow-hidden ${
              darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
            }`}
          >
            <div
              className={`p-3 border-b space-y-2 ${
                darkMode
                  ? "bg-zinc-950/50 border-zinc-800"
                  : "bg-[#f9f9fb] border-gray-200"
              }`}
            >
              <p
                className={`text-xs font-semibold uppercase tracking-wider ${
                  darkMode ? "text-zinc-400" : "text-gray-500"
                }`}
              >
                Rozmowy i użytkownicy
              </p>
              <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] ${darkMode ? "text-zinc-400" : "text-gray-500"}`} aria-label="Legenda statusów użytkowników">
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-green-500" /> Online w czacie</span>
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-amber-400" /> Na blogu</span>
                <span className="inline-flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-gray-400" /> Offline</span>
              </div>

              {/* Pole wyszukiwarki użytkowników bloga */}
              <div className="relative">
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Szukaj użytkownika bloga..."
                  className={`w-full py-1.5 pl-8 pr-7 text-xs rounded-md border focus:outline-none focus:border-[#007aff] transition ${
                    darkMode
                      ? "bg-zinc-900 text-zinc-100 placeholder-zinc-500 border-zinc-700"
                      : "bg-white text-gray-900 placeholder-gray-400 border-gray-300"
                  }`}
                />
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="14"
                  height="14"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className={`absolute left-2.5 top-1/2 -translate-y-1/2 ${
                    darkMode ? "text-zinc-500" : "text-gray-400"
                  }`}
                >
                  <circle cx="11" cy="11" r="8" />
                  <path d="m21 21-4.3-4.3" />
                </svg>

                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    aria-label="Wyczyść wyszukiwanie"
                    className={`absolute right-2 top-1/2 -translate-y-1/2 text-xs cursor-pointer ${
                      darkMode
                        ? "text-zinc-400 hover:text-zinc-200"
                        : "text-gray-400 hover:text-gray-600"
                    }`}
                  >
                    ✕
                  </button>
                )}
              </div>
            </div>

            <div
              className={`flex-1 overflow-y-auto divide-y ${
                darkMode ? "divide-zinc-800" : "divide-gray-100"
              }`}
            >
              {displayedUsers.length === 0 ? (
                <p
                  className={`p-4 text-xs text-center ${
                    darkMode ? "text-zinc-500" : "text-gray-400"
                  }`}
                >
                  {searchQuery.trim()
                    ? `Nie znaleziono użytkownika pasującego do „${searchQuery}”.`
                    : (blogSupabase
                        ? "Brak zarejestrowanych użytkowników do wyświetlenia."
                        : "Nie skonfigurowano klucza VITE_BLOG_SUPABASE_ANON_KEY — lista użytkowników bloga nie może zostać pobrana.")}
                </p>
              ) : (
                displayedUsers.map((user) => {
                  const isSelected = selectedUser?.email === user.email
                  const targetRoomId = getRoomId(currentUserEmail, user.email)
                  const unread = targetRoomId ? unreadByRoom[targetRoomId] || 0 : 0

                  // Kolor kropki statusu: zielony w czacie, pomarańczowy na blogu, szary gdy offline
                  let dotColorClass = "bg-gray-400"
                  let statusTitle = "Offline"
                  if (user.isOnline) {
                    if (user.source === "chat") {
                      dotColorClass = "bg-green-500"
                      statusTitle = "Online w czacie"
                    } else {
                      dotColorClass = "bg-amber-400"
                      statusTitle = "Online na blogu"
                    }
                  }

                  return (
                    <button
                      key={user.email}
                      onClick={() => openConversation(user)}
                      className={`w-full min-w-0 max-w-full overflow-hidden px-4 py-3.5 md:py-3 flex items-center gap-3 text-left transition cursor-pointer ${
                        isSelected
                          ? "bg-[#007aff]/15 md:border-l-4 md:border-l-[#007aff]"
                          : darkMode
                          ? "hover:bg-zinc-800/60"
                          : "hover:bg-[#f9f9fb]"
                      }`}
                    >
                      <div className="relative shrink-0">
                        <UserAvatar
                          src={user.avatar}
                          name={user.name}
                          sizeClass="w-10 h-10 md:w-9 md:h-9"
                        />
                        <span
                          title={statusTitle}
                          className={`absolute bottom-0 right-0 w-2.5 h-2.5 border-2 rounded-full ${
                            darkMode ? "border-zinc-900" : "border-white"
                          } ${dotColorClass}`}
                        ></span>
                      </div>

                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold truncate">{user.name}</p>
                        <p
                          className={`text-xs truncate ${
                            darkMode ? "text-zinc-400" : "text-gray-500"
                          }`}
                        >
                          {user.source === "chat"
                            ? "Online w czacie"
                            : user.isOnline
                            ? "Aktywny na blogu"
                            : user.email}
                        </p>
                      </div>

                      {unread > 0 && (
                        <span className="ml-2 flex h-5 min-w-[20px] items-center justify-center rounded-full bg-red-500 px-1.5 text-[11px] font-bold text-white shrink-0">
                          {unread > 99 ? "99+" : unread}
                        </span>
                      )}
                    </button>
                  )
                })
              )}
            </div>
          </aside>

          {/* PRAWY PANEL: Okno prywatnej rozmowy 1-na-1 */}
          <main
            className={`${
              selectedUser ? "flex" : "hidden md:flex"
            } flex-1 flex-col min-w-0 w-full ${
              darkMode ? "bg-zinc-950/60" : "bg-[#f9f9fb]"
            }`}
          >
            {!selectedUser ? (
              <div className="flex-1 flex items-center justify-center p-6 text-center">
                <p
                  className={`text-sm ${
                    darkMode ? "text-zinc-500" : "text-gray-400"
                  }`}
                >
                  Wybierz użytkownika z listy lub wyszukaj go po lewej stronie, aby rozpocząć rozmowę.
                </p>
              </div>
            ) : (
              <>
                <div
                  className={`px-4 sm:px-6 py-3 border-b flex items-center justify-between gap-2 shrink-0 ${
                    darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    {/* Przycisk powrotu do listy użytkowników na ekranach mobilnych */}
                    <button
                      type="button"
                      onClick={closeConversation}
                      aria-label="Powrót do listy użytkowników"
                      className={`md:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition cursor-pointer shrink-0 ${
                        darkMode
                          ? "bg-zinc-800 hover:bg-zinc-700 text-zinc-100"
                          : "bg-gray-100 hover:bg-gray-200 text-gray-800"
                      }`}
                    >
                      ← Wróć
                    </button>

                    <span
                      className={`w-2 h-2 rounded-full shrink-0 ${
                        isSelectedUserOnline ? "bg-green-500" : "bg-gray-400"
                      }`}
                    ></span>
                    <span className="text-sm font-semibold truncate">
                      {selectedUser.name}
                    </span>
                    {!isSelectedUserOnline && (
                      <span
                        className={`text-xs shrink-0 ${
                          darkMode ? "text-zinc-400" : "text-gray-500"
                        }`}
                      >
                        (Offline)
                      </span>
                    )}
                  </div>
                </div>

                <div
                  ref={chatContainerRef}
                  className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4"
                >
                  {messages.length === 0 ? (
                    <p
                      className={`text-center text-xs my-4 ${
                        darkMode ? "text-zinc-500" : "text-gray-400"
                      }`}
                    >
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

                      return (
                        <div key={msg.id || index} className="w-full flex flex-col">
                          {showDayDivider && (
                            <div className="my-3 text-center">
                              <span
                                className={`px-3 py-1 text-xs rounded-full ${
                                  darkMode
                                    ? "text-zinc-300 bg-zinc-800"
                                    : "text-gray-500 bg-gray-200/70"
                                }`}
                              >
                                {formatDayHeader(messageTime)}
                              </span>
                            </div>
                          )}

                          <div className="flex items-start gap-3">
                            <UserAvatar src={avatar} name={displayName} sizeClass="w-9 h-9" />

                            <div className="flex-1 min-w-0">
                              <div className="flex justify-between items-baseline gap-2">
                                <span className="font-semibold text-sm">
                                  {displayName}
                                </span>
                                <span
                                  className={`text-xs shrink-0 ${
                                    darkMode ? "text-zinc-500" : "text-gray-400"
                                  }`}
                                >
                                  {formatFullDateTime24(messageTime)}
                                </span>
                              </div>
                              <p
                                className={`text-sm mt-1 break-words ${
                                  darkMode ? "text-zinc-200" : "text-gray-800"
                                }`}
                              >
                                {msg.message && renderMessageWithLinks(msg.message)}

{msg.image_url && (
  (msg.image_url.split("?")[0].toLowerCase().endsWith(".pdf")) ? (
    <a
      href={msg.image_url}
      target="_blank"
      rel="noopener noreferrer"
      download
      className={`inline-flex items-center gap-2 mt-2 max-w-full rounded-lg border px-3 py-2 text-sm underline underline-offset-2 ${
        darkMode ? "border-zinc-700 bg-zinc-800 text-blue-300 hover:bg-zinc-700" : "border-gray-200 bg-gray-50 text-blue-700 hover:bg-gray-100"
      }`}
      onClick={(event) => event.stopPropagation()}
    >
      <span aria-hidden="true" className="text-xl">📄</span>
      <span className="break-all">{decodeURIComponent(msg.image_url.split("/").pop().split("?")[0]).replace(/^\d+-[a-z0-9]+-/i, "") || "Dokument PDF"}</span>
      <span className="shrink-0 text-xs">Otwórz PDF ↗</span>
    </a>
  ) : (
    <button
      type="button"
      onClick={() => setLightboxImage(msg.image_url)}
      aria-label="Powiększ zdjęcie"
      className={`block p-0 border-0 bg-transparent cursor-zoom-in text-left ${msg.message ? "mt-2" : ""}`}
    >
      <img
        src={msg.image_url}
        alt="Załączone zdjęcie — kliknij, aby powiększyć"
        loading="lazy"
        className="max-w-[240px] sm:max-w-[300px] max-h-72 object-cover border border-black/10 rounded-none transition-opacity hover:opacity-90"
      />
    </button>
  )
)}

                              </p>
                            </div>
                          </div>
                        </div>
                      )
                    })
                  )}
                </div>

                <div className="shrink-0">
  {selectedImage && (
    <div
      className={`px-3 sm:px-4 pt-3 pb-1 border-t flex items-center gap-3 ${
        darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
      }`}
    >
      <div className="relative inline-flex h-16 w-16 items-center justify-center border border-gray-400/50 bg-gray-100 dark:bg-zinc-800">
        {selectedImage.type === "application/pdf" || selectedImage.name.toLowerCase().endsWith(".pdf") ? (
          <span className="text-3xl" aria-label="Dokument PDF">📄</span>
        ) : (
          <img src={imagePreview} alt="Podgląd" className="h-full w-full object-cover" />
        )}
        <button
          type="button"
          onClick={clearSelectedImage}
          title="Usuń zdjęcie"
          className="absolute -top-2 -right-2 bg-red-600 text-white text-xs w-5 h-5 flex items-center justify-center rounded-none cursor-pointer hover:bg-red-700"
        >
          ✕
        </button>
      </div>
      <span className={`text-xs truncate max-w-[200px] ${darkMode ? "text-zinc-400" : "text-gray-500"}`}>
        {selectedImage?.name}
      </span>
    </div>
  )}

  <form
    onSubmit={sendMessage}
    className={`p-3 sm:p-4 border-t flex gap-2 shrink-0 ${
      darkMode ? "bg-zinc-900 border-zinc-800" : "bg-white border-gray-200"
    }`}
  >
    <input
      ref={fileInputRef}
      type="file"
      accept="image/*,application/pdf,.pdf"
      onChange={handleImageSelect}
      className="hidden"
    />

    <button
      type="button"
      onClick={() => fileInputRef.current?.click()}
      disabled={sending}
      title="Dodaj zdjęcie lub plik PDF"
      className={`px-3 py-2.5 text-sm font-medium rounded-none border transition cursor-pointer disabled:cursor-not-allowed shrink-0 ${
        darkMode
          ? "bg-zinc-800 hover:bg-zinc-700 border-zinc-700 text-zinc-300"
          : "bg-[#f2f2f7] hover:bg-gray-200 border-gray-300/70 text-gray-700"
      }`}
    >
      📎
    </button>

    <input
      ref={inputRef}
      autoFocus
      value={newMessage}
      onChange={(e) => setNewMessage(e.target.value)}
      type="text"
      placeholder={`Napisz wiadomość do ${selectedUser.name}...`}
      className={`flex-1 py-2.5 px-3.5 sm:px-4 text-[15px] rounded-none border focus:outline-none focus:border-[#007aff] transition ${
        darkMode
          ? "bg-zinc-800 text-zinc-100 placeholder-zinc-500 border-zinc-700 focus:bg-zinc-900"
          : "bg-[#f2f2f7] text-gray-900 placeholder-gray-400 border-gray-300/70 focus:bg-white"
      }`}
    />

    <button
      type="submit"
      disabled={(!newMessage.trim() && !selectedImage) || sending}
      className={`px-4 sm:px-5 py-2.5 text-sm font-semibold rounded-none transition cursor-pointer disabled:cursor-not-allowed shrink-0 ${
        darkMode
          ? "bg-zinc-800 hover:bg-zinc-700 disabled:bg-zinc-900 text-zinc-200 disabled:text-zinc-600"
          : "bg-gray-200 hover:bg-gray-300 disabled:bg-gray-100 text-gray-600 disabled:text-gray-400"
      }`}
    >
      {sending ? "..." : "Send"}
    </button>
  </form>
</div>

              </>
            )}
          </main>
        </div>
      </div>

      {lightboxImage && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Podgląd zdjęcia"
          onClick={() => setLightboxImage("")}
          className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 p-3 sm:p-8 cursor-zoom-out animate-in fade-in duration-150"
        >
          <button
            type="button"
            onClick={() => setLightboxImage("")}
            aria-label="Zamknij podgląd zdjęcia"
            className="absolute right-4 top-4 z-[101] !flex !h-11 !w-11 !min-h-11 !min-w-11 !items-center !justify-center !border-0 !bg-transparent !p-0 focus:outline-none focus:ring-2 focus:ring-white"
            style={{ width: "44px", height: "44px", minWidth: "44px", minHeight: "44px", padding: 0, background: "transparent", border: 0 }}
          >
            <span
              aria-hidden="true"
              className="grid h-full w-full place-items-center text-3xl leading-none text-white transition hover:opacity-70"
              style={{ display: "grid", placeItems: "center", textAlign: "center", width: "100%", height: "100%", padding: 0, background: "transparent", border: 0, borderRadius: 0, color: "#fff", lineHeight: 1 }}
            >
              ×
            </span>
          </button>
          <img
            src={lightboxImage}
            alt="Powiększone zdjęcie"
            onClick={(event) => event.stopPropagation()}
            className="max-h-[92vh] max-w-[96vw] object-contain shadow-2xl cursor-default"
          />
        </div>
      )}
    </div>
  )
}

export default App
