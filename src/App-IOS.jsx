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

  // sign in
  const signIn = async () => {
    await supabase.auth.signInWithOAuth({
      provider: "google",
    });
  };

  // sign out
  const signOut = async () => {
    await supabase.auth.signOut();
  };

  useEffect(() => {
    if (!session?.user) {
      setUsersOnline([]);
      return;
    }
    const roomOne = supabase.channel("room_one", {
      config: {
        presence: {
          key: session?.user?.id,
        },
      },
    });

    roomOne.on("broadcast", { event: "message" }, (payload) => {
      setMessages((prevMessages) => [...prevMessages, payload.payload]);
    });

    roomOne.subscribe(async (status) => {
      if (status === "SUBSCRIBED") {
        await roomOne.track({
          id: session?.user?.id,
        });
      }
    });

    roomOne.on("presence", { event: "sync" }, () => {
      const state = roomOne.presenceState();
      setUsersOnline(Object.keys(state));
    });

    return () => {
      roomOne.unsubscribe();
    };
  }, [session]);

  // send message
  const sendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim()) return;

    supabase.channel("room_one").send({
      type: "broadcast",
      event: "message",
      payload: {
        message: newMessage,
        user_name: session?.user?.user_metadata?.email,
        avatar: session?.user?.user_metadata?.avatar_url,
        timestamp: new Date().toISOString(),
      },
    });
    setNewMessage("");
  };

  const formatTime = (isoString) => {
    return new Date(isoString).toLocaleTimeString("en-us", {
      hour: "numeric",
      minute: "2-digit",
      hour12: true,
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
        <div className="bg-white p-8 rounded-3xl shadow-lg border border-gray-200 text-center max-w-sm w-full">
          <div className="w-16 h-16 bg-[#007aff] text-white rounded-2xl flex items-center justify-center mx-auto mb-4 text-3xl shadow-md">
            💬
          </div>
          <h1 className="text-xl font-bold text-gray-900 mb-2">iChat</h1>
          <p className="text-sm text-gray-500 mb-6">
            Zaloguj się, aby dołączyć do rozmowy w czasie rzeczywistym
          </p>
          <button
            onClick={signIn}
            className="w-full py-3 px-4 bg-[#007aff] hover:bg-[#0062cc] text-white font-semibold rounded-full transition duration-200 shadow-sm cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  } else {
    return (
      <div className="w-full flex h-screen justify-center items-center bg-[#f2f2f7] p-2 sm:p-6 font-sans">
        {/* Główny kontener w stylu okna macOS/iOS */}
        <div className="bg-white border border-gray-200/80 max-w-3xl w-full h-[85vh] rounded-3xl shadow-xl flex flex-col overflow-hidden">

          {/* Header z efektem rozmycia */}
          <div className="flex justify-between items-center px-6 py-4 bg-gray-50/90 backdrop-blur-md border-b border-gray-200">
            <div>
              <p className="text-sm font-semibold text-gray-900">
                {session?.user?.user_metadata?.email}
              </p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <span className="w-2 h-2 rounded-full bg-green-500 inline-block"></span>
                <p className="text-xs text-gray-500">
                  {usersOnline.length} {usersOnline.length === 1 ? "user" : "users"} online
                </p>
              </div>
            </div>
            <button
              onClick={signOut}
              className="px-4 py-1.5 bg-gray-200/80 hover:bg-gray-300/80 text-[#007aff] text-xs font-semibold rounded-full transition cursor-pointer"
            >
              Sign out
            </button>
          </div>

          {/* Obszar wiadomości */}
          <div
            ref={chatContainerRef}
            className="flex-1 p-5 flex flex-col overflow-y-auto bg-white space-y-3"
          >
            {messages.map((msg, idx) => {
              const isMe = msg?.user_name === session?.user?.email;

              return (
                <div
                  key={idx}
                  className={`flex w-full items-end gap-2 ${
                    isMe ? "justify-end" : "justify-start"
                  }`}
                >
                  {/* Awatar odbiorcy (po lewej) */}
                  {!isMe && (
                    <img
                      src={msg?.avatar}
                      alt="avatar"
                      className="w-8 h-8 rounded-full object-cover mb-5 border border-gray-200"
                    />
                  )}

                  <div className={`flex flex-col max-w-[72%] ${isMe ? "items-end" : "items-start"}`}>
                    {/* Dymek wiadomości */}
                    <div
                      className={`px-4 py-2.5 text-[15px] leading-snug break-words shadow-xs ${
                        isMe
                          ? "bg-[#007aff] text-white rounded-2xl rounded-br-xs"
                          : "bg-[#e9e9eb] text-gray-900 rounded-2xl rounded-bl-xs"
                      }`}
                    >
                      <p>{msg.message}</p>
                    </div>

                    {/* Godzina wysłania */}
                    <span className="text-[11px] text-gray-400 mt-1 px-1">
                      {formatTime(msg?.timestamp)}
                    </span>
                  </div>

                  {/* Twój awatar (po prawej) */}
                  {isMe && (
                    <img
                      src={msg?.avatar}
                      alt="avatar"
                      className="w-8 h-8 rounded-full object-cover mb-5 border border-gray-200"
                    />
                  )}
                </div>
              );
            })}
          </div>

          {/* Dolny pasek wprowadzania */}
          <form
            onSubmit={sendMessage}
            className="flex items-center gap-3 px-4 py-3 bg-white border-t border-gray-200"
          >
            <input
              value={newMessage}
              onChange={(e) => setNewMessage(e.target.value)}
              type="text"
              placeholder="iMessage..."
              className="flex-1 py-2.5 px-4 bg-[#f2f2f7] text-gray-900 placeholder-gray-400 text-[15px] rounded-full border border-gray-300/70 focus:outline-none focus:bg-white focus:border-[#007aff] transition"
            />
            <button
              type="submit"
              disabled={!newMessage.trim()}
              className="px-5 py-2.5 bg-[#007aff] hover:bg-[#0062cc] disabled:bg-gray-300 text-white text-sm font-semibold rounded-full transition cursor-pointer disabled:cursor-not-allowed shrink-0"
            >
              Send
            </button>
            <span ref={scroll}></span>
          </form>

        </div>
      </div>
    );
  }
}

export default App;
