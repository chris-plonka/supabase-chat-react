import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "../supbaseClient";

function App() {
  const [session, setSession] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [usersOnline, setUsersOnline] = useState([]);
  const [sending, setSending] = useState(false);

  const chatContainerRef = useRef(null);
  const inputRef = useRef(null);
  const shouldScrollToBottomRef = useRef(true);

  // Sortowanie chronologiczne i usuwanie duplikatów po ID.
  const mergeMessages = useCallback((current, incoming) => {
    const byId = new Map();

    [...current, ...incoming].forEach((message) => {
      const key = message.id ?? `${message.created_at}-${message.message}`;
      byId.set(key, message);
    });

    return Array.from(byId.values()).sort((a, b) => {
      const dateA = new Date(a.created_at || a.timestamp || 0).getTime();
      const dateB = new Date(b.created_at || b.timestamp || 0).getTime();
      return dateA - dateB;
    });
  }, []);

  // Pobranie sesji i nasłuchiwanie zmian stanu logowania.
  useEffect(() => {
    let mounted = true;

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (mounted) {
        setSession(nextSession);
        setAuthLoading(false);
      }
    });

    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (!mounted) return;

        if (error) {
          console.error("Błąd pobierania sesji:", error);
        }

        setSession(data?.session ?? null);
        setAuthLoading(false);
      })
      .catch((error) => {
        console.error("Błąd pobierania sesji:", error);
        if (mounted) setAuthLoading(false);
      });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  // Logowanie przez Google.
  const signIn = async () => {
    const { error } = await supabase.auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: window.location.origin,
      },
    });

    if (error) {
      console.error("Błąd logowania Google:", error);
      window.alert("Nie udało się rozpocząć logowania przez Google.");
    }
  };

  // Wylogowanie.
  const signOut = async () => {
    const { error } = await supabase.auth.signOut();

    if (error) {
      console.error("Błąd wylogowania:", error);
      window.alert("Nie udało się wylogować.");
    }
  };

  // Historia wiadomości, Realtime i Presence.
  useEffect(() => {
    const user = session?.user;

    if (!user?.id) {
      setUsersOnline([]);
      setMessages([]);
      return undefined;
    }

    let active = true;

    const channel = supabase.channel("room_one", {
      config: {
        presence: {
          key: user.id,
        },
      },
    });

    const updatePresence = () => {
      const presenceState = channel.presenceState();
      const onlineUsers = Object.entries(presenceState).map(([id, entries]) => {
        const firstEntry = Array.isArray(entries) ? entries[0] : null;

        return {
          id,
          full_name: firstEntry?.full_name || firstEntry?.name || "Użytkownik",
        };
      });

      if (active) setUsersOnline(onlineUsers);
    };

    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          if (!active || !payload?.new) return;
          setMessages((current) => mergeMessages(current, [payload.new]));
        }
      )
      .on("presence", { event: "sync" }, updatePresence)
      .on("presence", { event: "join" }, updatePresence)
      .on("presence", { event: "leave" }, updatePresence)
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          const metadata = user.user_metadata || {};

          const { error } = await channel.track({
            id: user.id,
            full_name:
              metadata.full_name ||
              metadata.name ||
              user.email ||
              "Użytkownik",
            online_at: new Date().toISOString(),
          });

          if (error) {
            console.error("Błąd ustawiania statusu online:", error);
          }

          updatePresence();
        }

        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Problem z kanałem Supabase Realtime:", status);
        }
      });

    // Subskrypcja jest uruchamiana przed pobraniem historii, aby ograniczyć
    // ryzyko pominięcia wiadomości wysłanej w trakcie pobierania.
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .order("created_at", { ascending: true });

      if (!active) return;

      if (error) {
        console.error("Błąd pobierania wiadomości:", error);
        return;
      }

      if (data) {
        setMessages((current) => mergeMessages(current, data));
      }
    };

    fetchMessages();

    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [session?.user?.id, mergeMessages]);

  // Wysyłanie wiadomości.
  const sendMessage = async (event) => {
    event.preventDefault();

    const textToSend = newMessage.trim();
    const user = session?.user;

    if (!textToSend || !user || sending) return;

    setSending(true);

    const metadata = user.user_metadata || {};
    const fullName =
      metadata.full_name || metadata.name || user.email || "Użytkownik";

    const { error } = await supabase.from("messages").insert([
      {
        message: textToSend,
        full_name: fullName,
        user_name: user.email || metadata.email || null,
        avatar: metadata.avatar_url || metadata.picture || null,
      },
    ]);

    if (error) {
      console.error("Błąd wysyłania wiadomości:", error);
      window.alert("Nie udało się wysłać wiadomości. Spróbuj ponownie.");
    } else {
      setNewMessage("");
      shouldScrollToBottomRef.current = true;
      inputRef.current?.focus();
    }

    setSending(false);
  };

  // Data i godzina w formacie polskim, 24-godzinnym.
  const formatFullDateTime24 = (isoString) => {
    if (!isoString) return "";

    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";

    return new Intl.DateTimeFormat("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(date);
  };

  // Porównanie dni kalendarzowych w lokalnej strefie czasowej.
  const isSameCalendarDay = (dateA, dateB) => {
    if (!dateA || !dateB) return false;

    const first = new Date(dateA);
    const second = new Date(dateB);

    if (
      Number.isNaN(first.getTime()) ||
      Number.isNaN(second.getTime())
    ) {
      return false;
    }

    return (
      first.getFullYear() === second.getFullYear() &&
      first.getMonth() === second.getMonth() &&
      first.getDate() === second.getDate()
    );
  };

  const formatDayHeader = (isoString) => {
    if (!isoString) return "";

    if (isSameCalendarDay(isoString, new Date().toISOString())) {
      return "Dziś";
    }

    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";

    return new Intl.DateTimeFormat("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
    }).format(date);
  };

  // Zamiana adresów URL w wiadomości na bezpieczne, klikalne linki.
  const renderMessageWithLinks = (message) => {
    if (!message) return null;

    const tokens = message.split(/(\s+)/);

    return tokens.map((token, index) => {
      if (/^\s+$/.test(token)) {
        return token;
      }

      // Zachowujemy znaki interpunkcyjne na końcu adresu.
      const cleanToken = token.replace(/[.,!?;:)"'\]}]+$/, "");
      const trailingPunctuation = token.slice(cleanToken.length);

      const looksLikeUrl =
        /^(https?:\/\/|www\.)/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+\.[a-zA-Z]{2,}(\/.*)?$/i.test(
          cleanToken
        );

      if (!looksLikeUrl) {
        return <span key={index}>{token}</span>;
      }

      const href = /^https?:\/\//i.test(cleanToken)
        ? cleanToken
        : `https://${cleanToken}`;

      return (
        <span key={index}>
          <a
            href={href}
            target="_blank"
            rel="noopener noreferrer"
            className="text-[#007aff] underline hover:text-[#0056b3] break-all"
          >
            {cleanToken}
          </a>
          {trailingPunctuation}
        </span>
      );
    });
  };

  // Przewijanie po nowych wiadomościach. Jeśli użytkownik czyta starsze
  // wiadomości, nie wymuszamy przewinięcia na sam dół.
  useEffect(() => {
    const container = chatContainerRef.current;
    if (!container) return;

    if (shouldScrollToBottomRef.current) {
      requestAnimationFrame(() => {
        container.scrollTop = container.scrollHeight;
      });
    }
  }, [messages]);

  const handleChatScroll = () => {
    const container = chatContainerRef.current;
    if (!container) return;

    const distanceFromBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight;

    shouldScrollToBottomRef.current = distanceFromBottom < 100;
  };

  if (authLoading) {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] font-sans">
        <p className="text-sm text-gray-500">Ładowanie czatu...</p>
      </div>
    );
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
            type="button"
            onClick={signIn}
            className="w-full py-3 px-4 bg-gray-200 hover:bg-gray-300 text-gray-600 font-semibold rounded-none transition duration-200 shadow-sm cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-2 sm:p-6 font-sans">
      <div className="bg-white border border-gray-200/80 max-w-3xl w-full h-[85vh] rounded-none shadow-xl flex flex-col overflow-hidden">
        {/* Nagłówek */}
        <div className="flex justify-between items-center px-6 py-4 bg-gray-50/90 border-b border-gray-200">
          <div>
            <p className="text-sm font-semibold text-gray-900">
              {session.user.user_metadata?.full_name ||
                session.user.user_metadata?.name ||
                session.user.email}
            </p>

            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-green-500 inline-block" />
              <p className="text-xs text-gray-500">
                {usersOnline.length}{" "}
                {usersOnline.length === 1 ? "użytkownik online" : "użytkowników online"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={signOut}
            className="px-4 py-1.5 bg-gray-200/80 hover:bg-gray-300/80 text-gray-600 text-xs font-semibold rounded-none transition cursor-pointer"
          >
            Sign out
          </button>
        </div>

        {/* Lista wiadomości */}
        <div
          ref={chatContainerRef}
          onScroll={handleChatScroll}
          className="flex-1 p-5 flex flex-col overflow-y-auto bg-white space-y-5"
        >
          {messages.length === 0 && (
            <p className="text-center text-sm text-gray-400 my-auto">
              Brak wiadomości. Napisz coś jako pierwszy.
            </p>
          )}

          {messages.map((msg, index) => {
            const previousMessage = index > 0 ? messages[index - 1] : null;
            const messageTime = msg.created_at || msg.timestamp;
            const previousTime = previousMessage
              ? previousMessage.created_at || previousMessage.timestamp
              : null;

            const showDayDivider =
              !previousMessage ||
              !isSameCalendarDay(previousTime, messageTime);

            const displayName =
              msg.full_name || msg.user_name || "Użytkownik";

            const isOwnMessage = msg.user_id
              ? msg.user_id === session.user.id
              : msg.user_name === session.user.email;

            return (
              <div
                key={msg.id || `${messageTime}-${index}`}
                className="w-full flex flex-col"
              >
                {showDayDivider && (
                  <div className="flex items-center my-4">
                    <div className="flex-1 border-t border-gray-200" />
                    <span className="px-3 text-xs font-medium text-gray-400">
                      {formatDayHeader(messageTime)}
                    </span>
                    <div className="flex-1 border-t border-gray-200" />
                  </div>
                )}

                <div
                  className={`flex w-full items-start gap-3 ${
                    isOwnMessage ? "justify-end" : "justify-start"
                  }`}
                >
                  {!isOwnMessage && (
                    <div className="w-9 h-9 rounded-full bg-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                      {msg.avatar ? (
                        <img
                          src={msg.avatar}
                          alt=""
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-sm text-gray-600">
                          {displayName.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={`max-w-[85%] min-w-0 flex flex-col ${
                      isOwnMessage ? "items-end" : "items-start"
                    }`}
                  >
                    <div className="flex flex-wrap items-baseline gap-x-2 mb-1">
                      <span className="text-xs font-semibold text-gray-700">
                        {displayName}
                      </span>
                      <span className="text-[10px] text-gray-400">
                        {formatFullDateTime24(messageTime)}
                      </span>
                    </div>

                    <div
                      className={`px-4 py-2.5 text-sm whitespace-pre-wrap break-words ${
                        isOwnMessage
                          ? "bg-[#007aff] text-white"
                          : "bg-[#f2f2f7] text-gray-900"
                      }`}
                    >
                      {renderMessageWithLinks(msg.message)}
                    </div>
                  </div>

                  {isOwnMessage && (
                    <div className="w-9 h-9 rounded-full bg-gray-200 overflow-hidden flex items-center justify-center shrink-0">
                      {session.user.user_metadata?.avatar_url ||
                      session.user.user_metadata?.picture ? (
                        <img
                          src={
                            session.user.user_metadata.avatar_url ||
                            session.user.user_metadata.picture
                          }
                          alt=""
                          className="w-full h-full object-cover"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <span className="text-sm text-gray-600">
                          {displayName.charAt(0).toUpperCase()}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        {/* Formularz wysyłania */}
        <form
          onSubmit={sendMessage}
          className="flex items-center gap-2 p-4 border-t border-gray-200 bg-white"
        >
          <input
            ref={inputRef}
            value={newMessage}
            onChange={(event) => setNewMessage(event.target.value)}
            type="text"
            placeholder="Napisz wiadomość..."
            autoComplete="off"
            className="flex-1 min-w-0 py-2.5 px-4 bg-[#f2f2f7] text-gray-900 placeholder-gray-400 text-[15px] rounded-none border border-gray-300/70 focus:outline-none focus:bg-white focus:border-[#007aff] transition"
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
  );
}

export default App;
