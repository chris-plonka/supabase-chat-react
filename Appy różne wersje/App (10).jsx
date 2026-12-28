import React, { useState, useEffect, useMemo, useRef } from 'react';
import { createClient } from '@supabase/supabase-js';

// Konfiguracja klienta Supabase (podmień na swoje zmienne środowiskowe)
const supabaseUrl =
  import.meta.env?.VITE_SUPABASE_URL ||
  process.env.REACT_APP_SUPABASE_URL ||
  'https://TWOJ-PROJEKT.supabase.co';
const supabaseAnonKey =
  import.meta.env?.VITE_SUPABASE_ANON_KEY ||
  process.env.REACT_APP_SUPABASE_ANON_KEY ||
  'TWOJ-KLUCZ-ANON';
const supabase = createClient(supabaseUrl, supabaseAnonKey);

// Nazwa bucketa w Supabase Storage do przechowywania zdjęć z czatu
const CHAT_IMAGES_BUCKET = 'chat-images';

// Stały wpis gwarantujący, że Krzysztof Płonka jest zawsze widoczny dla innych użytkowników,
// nawet gdy nie ma go w Supabase Realtime Presence (brak połączenia z blogiem i czatem)
const PERMANENT_USER = {
  id: 'krzysztof-plonka-permanent',
  full_name: 'Krzysztof Płonka',
  role: 'Administrator / Autor',
  isPermanent: true,
};

export default function App() {
  const [activeTab, setActiveTab] = useState('chat');
  const [currentUser, setCurrentUser] = useState(null);
  const [presenceUsers, setPresenceUsers] = useState([]);
  const [messages, setMessages] = useState([]);
  const [posts, setPosts] = useState([]);

  // Stany formularza wiadomości i wysyłania zdjęć
  const [newMessage, setNewMessage] = useState('');
  const [selectedFile, setSelectedFile] = useState(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [isUploading, setIsUploading] = useState(false);
  const [uploadError, setUploadError] = useState('');
  const fileInputRef = useRef(null);

  // 1. Pobieranie aktualnie zalogowanego użytkownika Supabase Auth
  useEffect(() => {
    supabase.auth.getUser().then(({ data }) => {
      setCurrentUser(data?.user ?? null);
    });

    const { data: authListener } = supabase.auth.onAuthStateChange((_event, session) => {
      setCurrentUser(session?.user ?? null);
    });

    return () => {
      authListener?.subscription?.unsubscribe();
    };
  }, []);

  // 2. Supabase Realtime Presence – śledzenie osób aktualnie połączonych z blogiem/czatem
  useEffect(() => {
    const channel = supabase.channel('online-users-room', {
      config: {
        presence: {
          key: currentUser?.id || `guest-${Math.random().toString(36).slice(2, 9)}`,
        },
      },
    });

    channel
      .on('presence', { event: 'sync' }, () => {
        const state = channel.presenceState();
        const activeList = Object.values(state)
          .flat()
          .map((item) => ({
            id: item.user_id,
            full_name: item.full_name || 'Gość',
            connected_to_chat: Boolean(item.connected_to_chat),
            connected_to_blog: Boolean(item.connected_to_blog),
          }));
        setPresenceUsers(activeList);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: currentUser?.id || 'anonymous',
            full_name:
              currentUser?.user_metadata?.full_name ||
              currentUser?.email ||
              'Gość',
            connected_to_chat: activeTab === 'chat',
            connected_to_blog: activeTab === 'blog',
            online_at: new Date().toISOString(),
          });
        }
      });

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUser, activeTab]);

  // 3. Pobieranie wiadomości czatu (wraz z image_url) i wpisów bloga + subskrypcja na żywo
  useEffect(() => {
    const fetchInitialData = async () => {
      const { data: chatData } = await supabase
        .from('messages')
        .select('*')
        .order('created_at', { ascending: true })
        .limit(50);
      if (chatData) setMessages(chatData);

      const { data: blogData } = await supabase
        .from('posts')
        .select('*')
        .order('created_at', { ascending: false });
      if (blogData) setPosts(blogData);
    };

    fetchInitialData();

    const dbChannel = supabase
      .channel('public-db-changes')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'messages' },
        (payload) => {
          setMessages((prev) => [...prev, payload.new]);
        }
      )
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'posts' },
        (payload) => {
          setPosts((prev) => [payload.new, ...prev]);
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(dbChannel);
    };
  }, []);

  // Czyszczenie tymczasowego URL podglądu zdjęcia
  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  // 4. Scalanie listy obecności z bazowym wpisem Krzysztofa Płonki
  const visibleUsers = useMemo(() => {
    const krzysztofLive = presenceUsers.find(
      (u) =>
        u.id === PERMANENT_USER.id ||
        u.full_name?.trim().toLowerCase() === PERMANENT_USER.full_name.toLowerCase()
    );

    const krzysztofEntry = {
      ...PERMANENT_USER,
      ...(krzysztofLive || {}),
      isConnectedToChat: Boolean(krzysztofLive?.connected_to_chat),
      isConnectedToBlog: Boolean(krzysztofLive?.connected_to_blog),
      alwaysVisible: true,
    };

    const others = presenceUsers.filter(
      (u) =>
        u.id !== PERMANENT_USER.id &&
        u.full_name?.trim().toLowerCase() !== PERMANENT_USER.full_name.toLowerCase()
    );

    return [krzysztofEntry, ...others];
  }, [presenceUsers]);

  // Obsługa wyboru pliku zdjęcia
  const handleFileChange = (e) => {
    setUploadError('');
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      setUploadError('Wybierz poprawny plik graficzny (JPG, PNG, WEBP, GIF).');
      return;
    }

    if (file.size > 5 * 1024 * 1024) {
      setUploadError('Maksymalny rozmiar zdjęcia to 5 MB.');
      return;
    }

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const clearSelectedFile = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl('');
    setUploadError('');
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  // Wysyłanie wiadomości tekstowej i/lub zdjęcia do Supabase Storage + tabeli messages
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!newMessage.trim() && !selectedFile) return;

    setIsUploading(true);
    setUploadError('');

    try {
      let uploadedImageUrl = null;

      if (selectedFile) {
        const fileExt = selectedFile.name.split('.').pop();
        const safeFileName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${fileExt}`;
        const filePath = `public/${safeFileName}`;

        const { error: storageError } = await supabase.storage
          .from(CHAT_IMAGES_BUCKET)
          .upload(filePath, selectedFile, {
            cacheControl: '3600',
            upsert: false,
          });

        if (storageError) {
          throw new Error(`Błąd przesyłania zdjęcia: ${storageError.message}`);
        }

        const { data: publicUrlData } = supabase.storage
          .from(CHAT_IMAGES_BUCKET)
          .getPublicUrl(filePath);

        uploadedImageUrl = publicUrlData?.publicUrl || null;
      }

      const authorName =
        currentUser?.user_metadata?.full_name ||
        currentUser?.email ||
        'Gość';

      const { error: dbError } = await supabase.from('messages').insert([
        {
          author_name: authorName,
          content: newMessage.trim() || null,
          image_url: uploadedImageUrl,
          user_id: currentUser?.id || null,
        },
      ]);

      if (dbError) {
        throw new Error(`Błąd zapisu wiadomości: ${dbError.message}`);
      }

      setNewMessage('');
      clearSelectedFile();
    } catch (err) {
      setUploadError(err.message || 'Nie udało się wysłać wiadomości.');
    } finally {
      setIsUploading(false);
    }
  };

  return (
    <div style={styles.container}>
      <header style={styles.header}>
        <h1 style={styles.title}>Blog & Czat (Supabase)</h1>
        <nav style={styles.nav}>
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            style={{
              ...styles.tabButton,
              ...(activeTab === 'chat' ? styles.activeTab : {}),
            }}
          >
            Czat ({messages.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('blog')}
            style={{
              ...styles.tabButton,
              ...(activeTab === 'blog' ? styles.activeTab : {}),
            }}
          >
            Blog ({posts.length})
          </button>
        </nav>
      </header>

      <div style={styles.layout}>
        {/* Lista użytkowników – Krzysztof Płonka jest tu zawsze widoczny */}
        <aside style={styles.sidebar}>
          <h2 style={styles.sidebarTitle}>
            Użytkownicy ({visibleUsers.length})
          </h2>
          <ul style={styles.userList}>
            {visibleUsers.map((user) => {
              const isKrzysztof = user.isPermanent;
              const isConnected =
                user.isConnectedToChat ||
                user.isConnectedToBlog ||
                user.connected_to_chat ||
                user.connected_to_blog;

              return (
                <li
                  key={user.id || user.full_name}
                  style={{
                    ...styles.userCard,
                    ...(isKrzysztof ? styles.pinnedCard : {}),
                  }}
                >
                  <div style={styles.userRow}>
                    <span
                      style={{
                        ...styles.dot,
                        backgroundColor: isConnected
                          ? '#22c55e'
                          : isKrzysztof
                          ? '#3b82f6'
                          : '#9ca3af',
                      }}
                    />
                    <strong>{user.full_name}</strong>
                  </div>
                  <div style={styles.statusText}>
                    {isKrzysztof
                      ? isConnected
                        ? 'Połączony z blogiem / czatem'
                        : 'Zawsze widoczny (niepołączony z blogiem i czatem)'
                      : isConnected
                      ? 'Połączony'
                      : 'Nieaktywny'}
                  </div>
                </li>
              );
            })}
          </ul>
        </aside>

        {/* Główny widok czatu lub bloga */}
        <main style={styles.main}>
          {activeTab === 'chat' ? (
            <section style={styles.panel}>
              <h2 style={styles.sectionTitle}>Czat na żywo</h2>
              <div style={styles.chatBox}>
                {messages.length === 0 ? (
                  <p style={styles.muted}>
                    Brak wiadomości. Krzysztof Płonka jest widoczny na liście
                    użytkowników obok.
                  </p>
                ) : (
                  messages.map((msg) => (
                    <div key={msg.id} style={styles.messageItem}>
                      <div>
                        <strong>{msg.author_name || 'Użytkownik'}: </strong>
                        {msg.content && <span>{msg.content}</span>}
                      </div>
                      {msg.image_url && (
                        <div style={styles.imageWrapper}>
                          <a
                            href={msg.image_url}
                            target="_blank"
                            rel="noopener noreferrer"
                          >
                            <img
                              src={msg.image_url}
                              alt="Załącznik w czacie"
                              style={styles.chatImage}
                            />
                          </a>
                        </div>
                      )}
                    </div>
                  ))
                )}
              </div>

              {/* Podgląd wybranego zdjęcia przed wysłaniem */}
              {previewUrl && (
                <div style={styles.previewBar}>
                  <img
                    src={previewUrl}
                    alt="Podgląd zdjęcia"
                    style={styles.previewThumb}
                  />
                  <span style={styles.previewName}>{selectedFile?.name}</span>
                  <button
                    type="button"
                    onClick={clearSelectedFile}
                    style={styles.removeBtn}
                  >
                    Usuń
                  </button>
                </div>
              )}

              {uploadError && <p style={styles.errorText}>{uploadError}</p>}

              <form onSubmit={handleSendMessage} style={styles.form}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  onChange={handleFileChange}
                  style={styles.hiddenFileInput}
                  id="chat-photo-upload"
                />
                <label htmlFor="chat-photo-upload" style={styles.photoBtn}>
                  📷 Zdjęcie
                </label>

                <input
                  type="text"
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  placeholder="Wpisz treść wiadomości lub dodaj zdjęcie..."
                  style={styles.input}
                  disabled={isUploading}
                />

                <button
                  type="submit"
                  style={styles.submitBtn}
                  disabled={isUploading || (!newMessage.trim() && !selectedFile)}
                >
                  {isUploading ? 'Wysyłanie...' : 'Wyślij'}
                </button>
              </form>
            </section>
          ) : (
            <section style={styles.panel}>
              <h2 style={styles.sectionTitle}>Wpisy na blogu</h2>
              {posts.length === 0 ? (
                <p style={styles.muted}>
                  Brak wpisów na blogu. Krzysztof Płonka pozostaje widoczny dla
                  wszystkich użytkowników.
                </p>
              ) : (
                posts.map((post) => (
                  <article key={post.id} style={styles.postItem}>
                    <h3>{post.title}</h3>
                    <small>Autor: {post.author_name || 'Krzysztof Płonka'}</small>
                    <p>{post.content}</p>
                  </article>
                ))
              )}
            </section>
          )}
        </main>
      </div>
    </div>
  );
}

const styles = {
  container: {
    fontFamily: 'system-ui, -apple-system, sans-serif',
    maxWidth: '1040px',
    margin: '0 auto',
    padding: '20px',
    color: '#111827',
  },
  header: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderBottom: '1px solid #e5e7eb',
    paddingBottom: '12px',
    marginBottom: '20px',
  },
  title: {
    margin: 0,
    fontSize: '1.4rem',
  },
  nav: {
    display: 'flex',
    gap: '8px',
  },
  tabButton: {
    padding: '8px 16px',
    borderRadius: '6px',
    border: '1px solid #d1d5db',
    backgroundColor: '#ffffff',
    cursor: 'pointer',
    fontWeight: 500,
  },
  activeTab: {
    backgroundColor: '#10b981',
    borderColor: '#10b981',
    color: '#ffffff',
  },
  layout: {
    display: 'grid',
    gridTemplateColumns: '300px 1fr',
    gap: '20px',
  },
  sidebar: {
    backgroundColor: '#f9fafb',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    padding: '16px',
  },
  sidebarTitle: {
    marginTop: 0,
    fontSize: '1.05rem',
    marginBottom: '12px',
  },
  userList: {
    listStyle: 'none',
    padding: 0,
    margin: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: '10px',
  },
  userCard: {
    backgroundColor: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: '6px',
    padding: '10px',
  },
  pinnedCard: {
    borderColor: '#93c5fd',
    backgroundColor: '#eff6ff',
  },
  userRow: {
    display: 'flex',
    alignItems: 'center',
    gap: '8px',
  },
  dot: {
    width: '10px',
    height: '10px',
    borderRadius: '50%',
    display: 'inline-block',
  },
  statusText: {
    fontSize: '0.8rem',
    color: '#4b5563',
    marginTop: '4px',
    paddingLeft: '18px',
  },
  main: {
    backgroundColor: '#ffffff',
    border: '1px solid #e5e7eb',
    borderRadius: '8px',
    padding: '16px',
  },
  panel: {
    display: 'flex',
    flexDirection: 'column',
  },
  sectionTitle: {
    marginTop: 0,
    fontSize: '1.1rem',
  },
  chatBox: {
    minHeight: '280px',
    maxHeight: '420px',
    overflowY: 'auto',
    border: '1px solid #f3f4f6',
    borderRadius: '6px',
    padding: '12px',
    marginBottom: '12px',
    backgroundColor: '#fafafa',
  },
  messageItem: {
    marginBottom: '12px',
    paddingBottom: '8px',
    borderBottom: '1px solid #f3f4f6',
  },
  imageWrapper: {
    marginTop: '6px',
  },
  chatImage: {
    maxWidth: '260px',
    maxHeight: '220px',
    borderRadius: '6px',
    border: '1px solid #e5e7eb',
    objectFit: 'cover',
    display: 'block',
  },
  previewBar: {
    display: 'flex',
    alignItems: 'center',
    gap: '10px',
    padding: '8px 12px',
    marginBottom: '10px',
    backgroundColor: '#f3f4f6',
    borderRadius: '6px',
  },
  previewThumb: {
    width: '44px',
    height: '44px',
    objectFit: 'cover',
    borderRadius: '4px',
  },
  previewName: {
    flex: 1,
    fontSize: '0.85rem',
    color: '#374151',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  removeBtn: {
    padding: '4px 10px',
    backgroundColor: '#ef4444',
    color: '#ffffff',
    border: 'none',
    borderRadius: '4px',
    cursor: 'pointer',
    fontSize: '0.8rem',
  },
  errorText: {
    color: '#dc2626',
    fontSize: '0.85rem',
    margin: '0 0 8px 0',
  },
  muted: {
    color: '#6b7280',
    fontStyle: 'italic',
  },
  form: {
    display: 'flex',
    gap: '8px',
    alignItems: 'center',
  },
  hiddenFileInput: {
    display: 'none',
  },
  photoBtn: {
    padding: '8px 12px',
    backgroundColor: '#f3f4f6',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
    cursor: 'pointer',
    fontSize: '0.9rem',
    fontWeight: 500,
    whiteSpace: 'nowrap',
  },
  input: {
    flex: 1,
    padding: '8px 12px',
    border: '1px solid #d1d5db',
    borderRadius: '6px',
  },
  submitBtn: {
    padding: '8px 16px',
    backgroundColor: '#10b981',
    color: '#ffffff',
    border: 'none',
    borderRadius: '6px',
    cursor: 'pointer',
    fontWeight: 500,
  },
  postItem: {
    borderBottom: '1px solid #e5e7eb',
    paddingBottom: '12px',
    marginBottom: '12px',
  },
};
