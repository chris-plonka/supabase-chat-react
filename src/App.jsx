import { useEffect, useState, useRef } from "react";
import { supabase } from "../supbaseClient";

function App() {
  const [session, setSession] = useState(null);
  const [messages, setMessages] = useState([]);
  const [newMessage, setNewMessage] = useState("");
  const [usersOnline, setUsersOnline] = useState([]);

  const chatContainerRef = useRef(null);
  const scroll = useRef();

  useEffect(() => {
    supabase.auth.getSession().then(({ data: { session } }) => {
      setSession(session);
    });

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange((_event, session) => {
      setSession(session);
    });

    return () => subscription.unsubscribe();
  }, []);

  // Logowanie przez Google
  const signIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "google",
    });
  };

  // Wylogowanie
  const signOut = async () => {
    await supabase.auth.signOut();
  };

  useEffect(() => {
    if (!session?.user) {
      setUsersOnline([]);
      setMessages([]);
      return;
    }

    // 1. Pobieranie historii wiadomości z bazy Supabase
    const fetchMessages = async () => {
      const { data, error } = await supabase
        .from("messages")
        .select("*")
        .order("created_at", { ascending: true });

      if (!error && data) {
        setMessages(data);
      } else if (error) {
        console.error("Błąd pobierania wiadomości:", error);
      }
    };

    fetchMessages();

    // 2. Kanał Realtime: nowe wiadomości z bazy + status online
    const roomOne = supabase.channel("room_one", {
      config: {
        presence: {
          key: session?.user?.id,
        },
      },
    });

    roomOne
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
        },
        (payload) => {
          setMessages((prevMessages) => {
            if (prevMessages.some((m) => m.id === payload.new.id)) {
              return prevMessages;
            }
            return [...prevMessages, payload.new];
          });
        }
      )
      .on("presence", { event: "sync" }, () => {
        const state = roomOne.presenceState();
        setUsersOnline(Object.keys(state));
      })
      .subscribe(async (status) => {
        if (status === "SUBSCRIBED") {
          await roomOne.track({
            id: session?.user?.id,
          });
        }
      });

    return () => {
      supabase.removeChannel(roomOne);
    };
  }, [session]);

  // Zapisywanie wiadomości do bazy Supabase
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    const textToSend = newMessage;
    setNewMessage("");

    const fullName =
      session?.user?.user_metadata?.full_name ||
      session?.user?.user_metadata?.name ||
      session?.user?.email;

    const { error } = await supabase.from("messages").insert([
      {
        message: textToSend,
        full_name: fullName,
        user_name: session?.user?.user_metadata?.email,
        avatar: session?.user?.user_metadata?.avatar_url,
      },
    ]);

    if (error) {
      console.error("Błąd wysyłania wiadomości:", error);
      setNewMessage(textToSend);
    }
  };

  // Format dokładnej daty i godziny 24h (np. "08.12.2026, 17:51")
  const formatFullDateTime24 = (isoString) => {
    if (!isoString) return "";
    const date = new Date(isoString);
    return date.toLocaleString("pl-PL", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
  };

  // Sprawdzenie, czy dwie daty to ten sam dzień kalendarzowy
  const isSameCalendarDay = (iso1, iso2) => {
    if (!iso1 || !iso2) return false;
    const d1 = new Date(iso1);
    const d2 = new Date(iso2);
    return (
      d1.getFullYear() === d2.getFullYear() &&
      d1.getMonth() === d2.getMonth() &&
      d1.getDate() === d2.getDate()
    );
  };

  // Etykieta na linii nad wiadomościami ("Dziś" lub data i godzina 1. wiadomości z danego dnia)
  const formatDayHeader = (isoString) => {
    if (!isoString) return "";
    const msgDate = new Date(isoString);
    const today = new Date();

    if (isSameCalendarDay(msgDate.toISOString(), today.toISOString())) {
      return "Dziś";
    }

    return formatFullDateTime24(isoString);
  };

  // Niezawodna zamiana linków (http://, https://, www. oraz domen typu strona.pl) na klikalne linki
  const renderMessageWithLinks = (text) => {
    if (!text) return null;

    // Dzielimy tekst po spacjach i znakach nowej linii, zachowując je w tablicy
    const tokens = text.split(/(\s+)/);

    return tokens.map((token, index) => {
      // Jeśli token to sama spacja lub enter, zwracamy go bez zmian
      if (/^\s+$/.test(token)) {
        return token;
      }

      // Oddzielamy ewentualne znaki interpunkcyjne z końca słowa (np. kropkę na końcu zdania)
      const cleanToken = token.replace(/[.,!?;:)"'\]]+$/, "");
      const trailingPunctuation = token.slice(cleanToken.length);

      // Sprawdzamy, czy słowo jest linkiem (http://, https://, www. lub domena z rozszerzeniem)
      const isUrl =
        /^https?:\/\/.+/i.test(cleanToken) ||
        /^www\..+\..+/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+\.[a-zA-Z]{2,}(\/.*)?$/i.test(cleanToken) ||
        /^[a-zA-Z0-9-]+\.(pl|com|net|org|eu|io|dev|app|info|biz|co|uk|de)(\/.*)?$/i.test(cleanToken);

      if (isUrl) {
        const href = /^https?:\/\//i.test(cleanToken)
          ? cleanToken
          : `https://${cleanToken}`;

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
        );
      }

      return token;
    });
  };

  useEffect(() => {
    setTimeout(() => {
      if (chatContainerRef.current) {
        chatContainerRef.current.scrollTop =
          chatContainerRef.current.scrollHeight;
      }
    }, 100);
  }, [messages]);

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
    );
  }

  return (
    <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-2 sm:p-6 font-sans">
      {/* Prostokątne okno czatu */}
      <div className="bg-white border border-gray-200/80 max-w-3xl w-full h-[85vh] rounded-none shadow-xl flex flex-col overflow-hidden">
        {/* Nagłówek */}
        <div className="flex justify-between items-center px-6 py-4 bg-gray-50/90 backdrop-blur-md border-b border-gray-200">
          <div>
            <p className="text-sm font-semibold text-gray-900">
              {session?.user?.user_metadata?.full_name ||
                session?.user?.user_metadata?.email}
            </p>
            <div className="flex items-center gap-1.5 mt-0.5">
              <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
              <p className="text-xs text-gray-500">
                {usersOnline.length}{" "}
                {usersOnline.length === 1 ? "user" : "users"} online
              </p>
            </div>
          </div>
          <button
            onClick={signOut}
            className="px-4 py-1.5 bg-gray-200/80 hover:bg-gray-300/80 text-gray-600 text-xs font-semibold rounded-none transition cursor-pointer"
          >
            Sign out
          </button>
        </div>

        {/* Lista wiadomości */}
        <div
          ref={chatContainerRef}
          className="flex-1 p-5 flex flex-col overflow-y-auto bg-white space-y-5"
        >
          {messages.map((msg, idx) => {
            const prevMsg = idx > 0 ? messages[idx - 1] : null;
            const msgTime = msg.created_at || msg.timestamp;
            const prevTime = prevMsg
              ? prevMsg.created_at || prevMsg.timestamp
              : null;

            const showDayDivider =
              !prevMsg || !isSameCalendarDay(prevTime, msgTime);

            const displayName =
              msg?.full_name || msg?.user_name || "Użytkownik";

            return (
              <div key={msg.id || idx} className="w-full flex flex-col">
                {/* Separator dnia ("Dziś" lub data i godzina 1. wiadomości) */}
                {showDayDivider && (
                  <div className="flex items-center my-4">
                    <div className="flex-1 border-t border-gray-200"></div>
                    <span className="px-3 text-xs font-medium text-gray-400">
                      {formatDayHeader(msgTime)}
                    </span>
                    <div className="flex-1 border-t border-gray-200"></div>
                  </div>
                )}

                {/* Wiersz wiadomości */}
                <div className="flex w-full items-start gap-3">
                  {/* Awatar po lewej */}
Używaj kodu z rozwagą.
{/* Imię i nazwisko, czas po prawej oraz czysta treść niżej */}



{displayName}


{formatFullDateTime24(msgTime)}

{renderMessageWithLinks(msg.message)}
);
})}
{/* Formularz wysyłania */}

<input
value={newMessage}
onChange={(e) => setNewMessage(e.target.value)}
type="text"
placeholder="Napisz wiadomość..."
className="flex-1 py-2.5 px-4 bg-[#f2f2f7] text-gray-900 placeholder-gray-400 text-[15px] rounded-none border border-gray-300/70 focus:outline-none focus:bg-white focus:border-[#007aff] transition"
/>

Send





);
}
export default App;
