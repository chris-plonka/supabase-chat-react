import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { createClient } from '@supabase/supabase-js';

// ============================================================================
// WBUDOWANE IKONY SVG (ZERO ZEWNĘTRZNYCH ZALEŻNOŚCI IKON - PEŁNA ZGODNOŚĆ Z VITE)
// ============================================================================
const Icon = ({ children, className = 'w-4 h-4' }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    {children}
  </svg>
);

const GoogleLogo = ({ className = 'w-5 h-5' }) => (
  <svg className={className} viewBox="0 0 24 24" xmlns="http://www.w3.org/2000/svg">
    <path
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
      fill="#4285F4"
    />
    <path
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
      fill="#34A853"
    />
    <path
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
      fill="#FBBC05"
    />
    <path
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
      fill="#EA4335"
    />
  </svg>
);

const SendIcon = ({ className }) => (
  <Icon className={className}>
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </Icon>
);

const ImageIcon = ({ className }) => (
  <Icon className={className}>
    <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
    <circle cx="8.5" cy="8.5" r="1.5" />
    <polyline points="21 15 16 10 5 21" />
  </Icon>
);

const XIcon = ({ className }) => (
  <Icon className={className}>
    <line x1="18" y1="6" x2="6" y2="18" />
    <line x1="6" y1="6" x2="18" y2="18" />
  </Icon>
);

const SearchIcon = ({ className }) => (
  <Icon className={className}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
  </Icon>
);

const BellIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
  </Icon>
);

const BellOffIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    <path d="M18.63 13A17.89 17.89 0 0 1 18 8" />
    <path d="M6.26 6.26A5.86 5.86 0 0 0 6 8c0 7-3 9-3 9h14" />
    <path d="M18 8a6 6 0 0 0-9.33-5" />
    <line x1="1" y1="1" x2="23" y2="23" />
  </Icon>
);

const LogOutIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4" />
    <polyline points="16 17 21 12 16 7" />
    <line x1="21" y1="12" x2="9" y2="12" />
  </Icon>
);

const CheckIcon = ({ className }) => (
  <Icon className={className}>
    <polyline points="20 6 9 17 4 12" />
  </Icon>
);

const CheckCheckIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M18 6 7 17l-5-5" />
    <path d="m22 10-7.5 7.5L13 16" />
  </Icon>
);

const ShieldIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />
  </Icon>
);

const MessageSquareIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </Icon>
);

const Loader2Icon = ({ className = 'w-4 h-4' }) => (
  <Icon className={`${className} animate-spin`}>
    <path d="M21 12a9 9 0 1 1-6.219-8.56" />
  </Icon>
);

const UserIcon = ({ className }) => (
  <Icon className={className}>
    <path d="M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2" />
    <circle cx="12" cy="7" r="4" />
  </Icon>
);

const ArrowLeftIcon = ({ className }) => (
  <Icon className={className}>
    <line x1="19" y1="12" x2="5" y2="12" />
    <polyline points="12 19 5 12 12 5" />
  </Icon>
);

const ZoomInIcon = ({ className }) => (
  <Icon className={className}>
    <circle cx="11" cy="11" r="8" />
    <line x1="21" y1="21" x2="16.65" y2="16.65" />
    <line x1="11" y1="8" x2="11" y2="14" />
    <line x1="8" y1="11" x2="14" y2="11" />
  </Icon>
);

// ============================================================================
// KONFIGURACJA KLIENTÓW SUPABASE (BEZPIECZNA INICJALIZACJA)
// ============================================================================
const getEnvVar = (key, fallback = '') => {
  try {
    return (typeof import.meta !== 'undefined' && import.meta.env && import.meta.env[key]) || fallback;
  } catch {
    return fallback;
  }
};

const CHAT_SUPABASE_URL = getEnvVar('VITE_SUPABASE_URL', 'https://twoj-projekt-czatu.supabase.co');
const CHAT_SUPABASE_ANON_KEY = getEnvVar('VITE_SUPABASE_ANON_KEY', 'TWÓJ_KLUCZ_ANON_CZATU');

const BLOG_SUPABASE_URL = getEnvVar('VITE_BLOG_SUPABASE_URL', 'https://lngupnuohjcuwxjfebqd.supabase.co');
const BLOG_SUPABASE_ANON_KEY = getEnvVar('VITE_BLOG_SUPABASE_ANON_KEY', 'TWÓJ_KLUCZ_ANON_BLOGA');

const VAPID_PUBLIC_KEY = getEnvVar('VITE_VAPID_PUBLIC_KEY', '');

const isValidSupabaseConfig = (url, key) =>
  Boolean(url && key && url.startsWith('https://') && !url.includes('twoj-projekt'));

const supabase = isValidSupabaseConfig(CHAT_SUPABASE_URL, CHAT_SUPABASE_ANON_KEY)
  ? createClient(CHAT_SUPABASE_URL, CHAT_SUPABASE_ANON_KEY)
  : null;

const blogSupabase = isValidSupabaseConfig(BLOG_SUPABASE_URL, BLOG_SUPABASE_ANON_KEY)
  ? createClient(BLOG_SUPABASE_URL, BLOG_SUPABASE_ANON_KEY, {
      auth: {
        persistSession: false,
        autoRefreshToken: false,
        detectSessionInUrl: false,
        storageKey: 'blog-lookup-client'
      }
    })
  : null;

// Stały administrator przypięty zawsze na pierwszej pozycji listy kontaktów
const PINNED_ADMIN = {
  email: 'krzysztofplonka1976@gmail.com',
  name: 'Krzysztof Płonka',
  role: 'Administrator'
};

// ============================================================================
// FUNKCJE POMOCNICZE (KOMPRESJA OBRAZÓW, VAPID, BADGE)
// ============================================================================
async function compressImageToJpeg(file, maxDimension = 1200, quality = 0.82) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);

    img.onload = () => {
      URL.revokeObjectURL(objectUrl);
      let { width, height } = img;

      if (width > maxDimension || height > maxDimension) {
        if (width > height) {
          height = Math.round((height * maxDimension) / width);
          width = maxDimension;
        } else {
          width = Math.round((width * maxDimension) / height);
          height = maxDimension;
        }
      }

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Brak obsługi Canvas 2D w przeglądarce.'));
        return;
      }

      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);

      canvas.toBlob(
        (blob) => {
          if (!blob) {
            reject(new Error('Nie udało się skompresować obrazu do JPEG.'));
            return;
          }
          const compressedFile = new File([blob], `chat_${Date.now()}.jpg`, {
            type: 'image/jpeg',
            lastModified: Date.now()
          });
          resolve(compressedFile);
        },
        'image/jpeg',
        quality
      );
    };

    img.onerror = (err) => {
      URL.revokeObjectURL(objectUrl);
      reject(err);
    };

    img.src = objectUrl;
  });
}

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function updateAppBadgeCount(count) {
  if (typeof navigator !== 'undefined' && 'setAppBadge' in navigator && 'clearAppBadge' in navigator) {
    if (count > 0) {
      navigator.setAppBadge(count).catch(() => {});
    } else {
      navigator.clearAppBadge().catch(() => {});
    }
  }
}

function formatTime(isoString) {
  if (!isoString) return '';
  const date = new Date(isoString);
  return date.toLocaleTimeString('pl-PL', { hour: '2-digit', minute: '2-digit' });
}

// ============================================================================
// GŁÓWNY KOMPONENT APLIKACJI
// ============================================================================
export default function App() {
  const [session, setSession] = useState(null);
  const [authEmail, setAuthEmail] = useState('');
  const [authPassword, setAuthPassword] = useState('');
  const [authMode, setAuthMode] = useState('login');
  const [authLoading, setAuthLoading] = useState(false);
  const [googleLoading, setGoogleLoading] = useState(false);
  const [authError, setAuthError] = useState('');

  const [recentContacts, setRecentContacts] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [blogSearchResults, setBlogSearchResults] = useState([]);
  const [isSearchingBlog, setIsSearchingBlog] = useState(false);
  const [selectedContact, setSelectedContact] = useState(null);

  const [onlineUsers, setOnlineUsers] = useState({});

  const [messages, setMessages] = useState([]);
  const [unreadCounts, setUnreadCounts] = useState({});
  const [loadingMessages, setLoadingMessages] = useState(false);

  const [messageText, setMessageText] = useState('');
  const [pendingImageFile, setPendingImageFile] = useState(null);
  const [pendingImagePreview, setPendingImagePreview] = useState(null);
  const [isCompressingImage, setIsCompressingImage] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [lightboxUrl, setLightboxUrl] = useState(null);

  const [pushStatus, setPushStatus] = useState('default');
  const [isSubscribingPush, setIsSubscribingPush] = useState(false);

  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  const currentUser = session?.user || null;
  const currentUserEmail = currentUser?.email?.toLowerCase() || '';
  const currentUserAvatar = currentUser?.user_metadata?.avatar_url || currentUser?.user_metadata?.picture || '';
  const currentUserName = currentUser?.user_metadata?.full_name || currentUser?.user_metadata?.name || currentUserEmail;

  // --------------------------------------------------------------------------
  // 1. ZARZĄDZANIE SESJĄ SUPABASE (GOOGLE OAUTH + EMAIL/HASŁO)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!supabase) return;

    supabase.auth.getSession().then(({ data: { session: initialSession } }) => {
      setSession(initialSession);
    });

    const {
      data: { subscription }
    } = supabase.auth.onAuthStateChange((_event, newSession) => {
      setSession(newSession);
    });

    return () => subscription.unsubscribe();
  }, []);

  const handleGoogleLogin = async () => {
    if (!supabase) {
      setAuthError('Brak konfiguracji VITE_SUPABASE_URL lub VITE_SUPABASE_ANON_KEY.');
      return;
    }

    setGoogleLoading(true);
    setAuthError('');

    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: window.location.origin
        }
      });
      if (error) throw error;
    } catch (err) {
      setAuthError(err.message || 'Nie udało się połączyć z kontem Google.');
      setGoogleLoading(false);
    }
  };

  const handleAuthSubmit = async (e) => {
    e.preventDefault();
    if (!supabase) {
      setAuthError('Brak konfiguracji VITE_SUPABASE_URL lub VITE_SUPABASE_ANON_KEY.');
      return;
    }

    setAuthLoading(true);
    setAuthError('');

    try {
      if (authMode === 'login') {
        const { error } = await supabase.auth.signInWithPassword({
          email: authEmail.trim(),
          password: authPassword
        });
        if (error) throw error;
      } else {
        const { error } = await supabase.auth.signUp({
          email: authEmail.trim(),
          password: authPassword
        });
        if (error) throw error;
        setAuthError('Konto utworzone. Sprawdź skrzynkę e-mail lub zaloguj się.');
      }
    } catch (err) {
      setAuthError(err.message || 'Wystąpił błąd logowania.');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    if (supabase) {
      await supabase.auth.signOut();
    }
    setSelectedContact(null);
    setMessages([]);
    updateAppBadgeCount(0);
  };

  // --------------------------------------------------------------------------
  // 2. POWIADOMIENIA WEB PUSH I PLAKIETKI (setAppBadge)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (typeof window === 'undefined' || !('Notification' in window) || !('serviceWorker' in navigator)) {
      setPushStatus('unsupported');
      return;
    }
    setPushStatus(Notification.permission);
  }, []);

  const totalUnread = useMemo(() => {
    return Object.values(unreadCounts).reduce((acc, val) => acc + val, 0);
  }, [unreadCounts]);

  useEffect(() => {
    updateAppBadgeCount(totalUnread);
  }, [totalUnread]);

  const handleEnableNotifications = async () => {
    if (!('Notification' in window) || !('serviceWorker' in navigator)) {
      alert(
        'Twoja przeglądarka nie obsługuje powiadomień Web Push. Na iOS dodaj aplikację do ekranu głównego (PWA).'
      );
      return;
    }

    setIsSubscribingPush(true);
    try {
      const permission = await Notification.requestPermission();
      setPushStatus(permission);

      if (permission === 'granted' && currentUserEmail && supabase) {
        const registration = await navigator.serviceWorker.ready;
        if (VAPID_PUBLIC_KEY && registration.pushManager) {
          const subscription = await registration.pushManager.subscribe({
            userVisibleOnly: true,
            applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY)
          });

          await supabase.from('push_subscriptions').upsert(
            {
              user_email: currentUserEmail,
              subscription: subscription.toJSON(),
              updated_at: new Date().toISOString()
            },
            { onConflict: 'user_email' }
          );
        }
      }
    } catch (err) {
      console.error('Błąd subskrypcji Web Push:', err);
    } finally {
      setIsSubscribingPush(false);
    }
  };

  // --------------------------------------------------------------------------
  // 3. REALTIME PRESENCE (STATUS ONLINE / ZARAZ WRACAM / OFFLINE)
  // --------------------------------------------------------------------------
  useEffect(() => {
    if (!currentUserEmail || !supabase) return;

    const presenceChannel = supabase.channel('global-chat-presence', {
      config: {
        presence: {
          key: currentUserEmail
        }
      }
    });

    presenceChannel
      .on('presence', { event: 'sync' }, () => {
        const state = presenceChannel.presenceState();
        const mapped = {};
        Object.keys(state).forEach((emailKey) => {
          const entries = state[emailKey];
          if (entries && entries.length > 0) {
            const latest = entries[entries.length - 1];
            mapped[emailKey.toLowerCase()] = {
              status: latest.status || 'online',
              online_at: latest.online_at
            };
          }
        });
        setOnlineUsers(mapped);
      })
      .subscribe(async (status) => {
        if (status === 'SUBSCRIBED') {
          await presenceChannel.track({
            email: currentUserEmail,
            status: document.visibilityState === 'visible' ? 'online' : 'away',
            online_at: new Date().toISOString()
          });
        }
      });

    const handleVisibilityChange = () => {
      presenceChannel.track({
        email: currentUserEmail,
        status: document.visibilityState === 'visible' ? 'online' : 'away',
        online_at: new Date().toISOString()
      });
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);

    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      supabase.removeChannel(presenceChannel);
    };
  }, [currentUserEmail]);

  // --------------------------------------------------------------------------
  // 4. WYSZUKIWARKA UŻYTKOWNIKÓW Z BAZY BLOGA (lngupnuohjcuwxjfebqd.supabase.co)
  // --------------------------------------------------------------------------
  useEffect(() => {
    const query = searchQuery.trim();
    if (!query || !blogSupabase) {
      setBlogSearchResults([]);
      setIsSearchingBlog(false);
      return;
    }

    const timer = setTimeout(async () => {
      setIsSearchingBlog(true);
      try {
        const { data, error } = await blogSupabase
          .from('User')
          .select('id, email, name')
          .or(`email.ilike.%${query}%,name.ilike.%${query}%`)
          .limit(15);

        if (error) {
          console.error('Błąd wyszukiwania w bazie bloga:', error.message);
          setBlogSearchResults([]);
        } else {
          const normalized = (data || [])
            .filter((u) => u.email && u.email.toLowerCase() !== currentUserEmail)
            .map((u) => ({
              id: u.id,
              email: u.email.toLowerCase(),
              name: u.name || u.email.split('@')[0],
              source: 'blog'
            }));
          setBlogSearchResults(normalized);
        }
      } catch (err) {
        console.error('Wyjątek podczas wyszukiwania w bazie bloga:', err);
      } finally {
        setIsSearchingBlog(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [searchQuery, currentUserEmail]);

  // --------------------------------------------------------------------------
  // 5. POBIERANIE KONWERSACJI I LICZNIKA NIEPRZECZYTANYCH WIADOMOŚCI
  // --------------------------------------------------------------------------
  const fetchConversationsAndUnread = useCallback(async () => {
    if (!currentUserEmail || !supabase) return;

    const { data, error } = await supabase
      .from('messages')
      .select('id, sender_email, receiver_email, content, image_url, is_read, created_at')
      .or(`sender_email.eq.${currentUserEmail},receiver_email.eq.${currentUserEmail}`)
      .order('created_at', { ascending: false })
      .limit(200);

    if (error) {
      console.error('Błąd pobierania konwersacji:', error.message);
      return;
    }

    const contactsMap = new Map();
    const unreadMap = {};

    (data || []).forEach((msg) => {
      const sender = msg.sender_email?.toLowerCase();
      const receiver = msg.receiver_email?.toLowerCase();
      const partnerEmail = sender === currentUserEmail ? receiver : sender;

      if (!partnerEmail) return;

      if (receiver === currentUserEmail && !msg.is_read) {
        unreadMap[sender] = (unreadMap[sender] || 0) + 1;
      }

      if (!contactsMap.has(partnerEmail) && partnerEmail !== PINNED_ADMIN.email.toLowerCase()) {
        contactsMap.set(partnerEmail, {
          email: partnerEmail,
          name: partnerEmail.split('@')[0],
          lastMessage: msg.image_url ? '📷 Zdjęcie' : msg.content,
          lastMessageAt: msg.created_at
        });
      }
    });

    setUnreadCounts(unreadMap);
    setRecentContacts(Array.from(contactsMap.values()));
  }, [currentUserEmail]);

  useEffect(() => {
    if (currentUserEmail) {
      fetchConversationsAndUnread();
    }
  }, [currentUserEmail, fetchConversationsAndUnread]);

  // Stały administrator Krzysztof Płonka zawsze przypięty na 1. pozycji
  const displayedContacts = useMemo(() => {
    const adminEntry = {
      email: PINNED_ADMIN.email.toLowerCase(),
      name: PINNED_ADMIN.name,
      isAdmin: true
    };

    const q = searchQuery.trim().toLowerCase();

    if (q.length > 0) {
      const mergedMap = new Map();
      blogSearchResults.forEach((u) => {
        if (u.email !== adminEntry.email) mergedMap.set(u.email, u);
      });
      recentContacts.forEach((c) => {
        if (
          c.email !== adminEntry.email &&
          (c.email.includes(q) || (c.name && c.name.toLowerCase().includes(q)))
        ) {
          if (!mergedMap.has(c.email)) mergedMap.set(c.email, c);
        }
      });

      return [adminEntry, ...Array.from(mergedMap.values())];
    }

    return [adminEntry, ...recentContacts];
  }, [searchQuery, blogSearchResults, recentContacts]);

  // --------------------------------------------------------------------------
  // 6. POBIERANIE WIADOMOŚCI AKTYWNEJ ROZMOWY I NASŁUCH REALTIME
  // --------------------------------------------------------------------------
  const markMessagesAsRead = useCallback(
    async (partnerEmail) => {
      if (!currentUserEmail || !partnerEmail || !supabase) return;

      setUnreadCounts((prev) => {
        if (!prev[partnerEmail]) return prev;
        const copy = { ...prev };
        delete copy[partnerEmail];
        return copy;
      });

      await supabase
        .from('messages')
        .update({ is_read: true })
        .eq('sender_email', partnerEmail)
        .eq('receiver_email', currentUserEmail)
        .eq('is_read', false);
    },
    [currentUserEmail]
  );

  useEffect(() => {
    if (!currentUserEmail || !selectedContact?.email || !supabase) return;

    const partnerEmail = selectedContact.email.toLowerCase();
    let isMounted = true;

    const loadChatHistory = async () => {
      setLoadingMessages(true);
      const { data, error } = await supabase
        .from('messages')
        .select('*')
        .or(
          `and(sender_email.eq.${currentUserEmail},receiver_email.eq.${partnerEmail}),and(sender_email.eq.${partnerEmail},receiver_email.eq.${currentUserEmail})`
        )
        .order('created_at', { ascending: true });

      if (isMounted) {
        if (!error && data) {
          setMessages(data);
        }
        setLoadingMessages(false);
        markMessagesAsRead(partnerEmail);
      }
    };

    loadChatHistory();

    return () => {
      isMounted = false;
    };
  }, [currentUserEmail, selectedContact, markMessagesAsRead]);

  useEffect(() => {
    if (!currentUserEmail || !supabase) return;

    const channel = supabase
      .channel('realtime-messages-channel')
      .on(
        'postgres_changes',
        {
          event: 'INSERT',
          schema: 'public',
          table: 'messages'
        },
        (payload) => {
          const newMsg = payload.new;
          const sender = newMsg.sender_email?.toLowerCase();
          const receiver = newMsg.receiver_email?.toLowerCase();

          if (sender !== currentUserEmail && receiver !== currentUserEmail) return;

          const activePartner = selectedContact?.email?.toLowerCase();
          const isForActiveChat =
            (sender === currentUserEmail && receiver === activePartner) ||
            (sender === activePartner && receiver === currentUserEmail);

          if (isForActiveChat) {
            setMessages((prev) => {
              if (prev.some((m) => m.id === newMsg.id)) return prev;
              return [...prev, newMsg];
            });
            if (sender === activePartner) {
              markMessagesAsRead(activePartner);
            }
          } else if (receiver === currentUserEmail) {
            setUnreadCounts((prev) => ({
              ...prev,
              [sender]: (prev[sender] || 0) + 1
            }));
          }

          fetchConversationsAndUnread();
        }
      )
      .on(
        'postgres_changes',
        {
          event: 'UPDATE',
          schema: 'public',
          table: 'messages'
        },
        (payload) => {
          const updated = payload.new;
          setMessages((prev) => prev.map((m) => (m.id === updated.id ? updated : m)));
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }, [currentUserEmail, selectedContact, markMessagesAsRead, fetchConversationsAndUnread]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  // --------------------------------------------------------------------------
  // 7. OBSŁUGA ZDJĘĆ: WYBÓR PLIKU, WKLEJANIE ZE SCHOWKA (CTRL + V) I KOMPRESJA
  // --------------------------------------------------------------------------
  const processSelectedImageFile = async (rawFile) => {
    if (!rawFile || !rawFile.type.startsWith('image/')) return;

    setIsCompressingImage(true);
    try {
      const compressedFile = await compressImageToJpeg(rawFile, 1200, 0.82);
      if (pendingImagePreview) {
        URL.revokeObjectURL(pendingImagePreview);
      }
      const previewUrl = URL.createObjectURL(compressedFile);
      setPendingImageFile(compressedFile);
      setPendingImagePreview(previewUrl);
    } catch (err) {
      console.error('Błąd kompresji obrazu:', err);
      alert('Nie udało się przetworzyć wybranego zdjęcia.');
    } finally {
      setIsCompressingImage(false);
    }
  };

  const handleFileInputChange = (e) => {
    const file = e.target.files?.[0];
    if (file) {
      processSelectedImageFile(file);
    }
    e.target.value = '';
  };

  const handlePaste = (e) => {
    const items = e.clipboardData?.items;
    if (!items) return;

    for (let i = 0; i < items.length; i++) {
      if (items[i].type.startsWith('image/')) {
        const pastedFile = items[i].getAsFile();
        if (pastedFile) {
          e.preventDefault();
          processSelectedImageFile(pastedFile);
          break;
        }
      }
    }
  };

  const clearPendingImage = () => {
    if (pendingImagePreview) {
      URL.revokeObjectURL(pendingImagePreview);
    }
    setPendingImageFile(null);
    setPendingImagePreview(null);
  };

  // --------------------------------------------------------------------------
  // 8. WYSYŁANIE WIADOMOŚCI I UPLOAD ZDJĘĆ DO SUPABASE STORAGE (chat-images)
  // --------------------------------------------------------------------------
  const handleSendMessage = async (e) => {
    e.preventDefault();
    if (!selectedContact?.email || !currentUserEmail || !supabase) return;
    if (!messageText.trim() && !pendingImageFile) return;

    setIsSending(true);
    let uploadedImageUrl = null;

    try {
      if (pendingImageFile) {
        const filePath = `${currentUserEmail}/${Date.now()}_${Math.random()
          .toString(36)
          .slice(2, 8)}.jpg`;

        const { error: uploadError } = await supabase.storage
          .from('chat-images')
          .upload(filePath, pendingImageFile, {
            contentType: 'image/jpeg',
            cacheControl: '3600',
            upsert: false
          });

        if (uploadError) throw uploadError;

        const { data: publicUrlData } = supabase.storage
          .from('chat-images')
          .getPublicUrl(filePath);

        uploadedImageUrl = publicUrlData?.publicUrl || null;
      }

      const payload = {
        sender_email: currentUserEmail,
        receiver_email: selectedContact.email.toLowerCase(),
        content: messageText.trim(),
        image_url: uploadedImageUrl,
        is_read: false
      };

      const { error: insertError } = await supabase.from('messages').insert([payload]);
      if (insertError) throw insertError;

      setMessageText('');
      clearPendingImage();
      fetchConversationsAndUnread();
    } catch (err) {
      console.error('Błąd wysyłania wiadomości:', err);
      alert(`Nie udało się wysłać wiadomości: ${err.message}`);
    } finally {
      setIsSending(false);
    }
  };

  const renderPresenceDot = (email) => {
    const info = onlineUsers[email?.toLowerCase()];
    if (!info) {
      return (
        <span
          title="Offline"
          className="inline-block w-3 h-3 rounded-full bg-slate-400 ring-2 ring-white shrink-0"
        />
      );
    }
    if (info.status === 'away') {
      return (
        <span
          title="Zaraz wracam (online)"
          className="inline-block w-3 h-3 rounded-full bg-amber-500 ring-2 ring-white shrink-0"
        />
      );
    }
    return (
      <span
        title="Online"
        className="inline-block w-3 h-3 rounded-full bg-emerald-500 ring-2 ring-white shrink-0"
      />
    );
  };

  // ==========================================================================
  // EKRAN LOGOWANIA (KONTO GOOGLE + E-MAIL/HASŁO)
  // ==========================================================================
  if (!session) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white rounded-2xl shadow-lg border border-slate-200 p-8">
          <div className="flex items-center justify-center w-12 h-12 rounded-xl bg-indigo-600 text-white mx-auto mb-4">
            <MessageSquareIcon className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-center text-slate-900 mb-1">
            Komunikator Bloga
          </h1>
          <p className="text-sm text-center text-slate-500 mb-6">
            Zaloguj się kontem Google lub adresem e-mail
          </p>

          {!supabase && (
            <div className="mb-4 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-800">
              Skonfiguruj zmienne środowiskowe <strong>VITE_SUPABASE_URL</strong> oraz{' '}
              <strong>VITE_SUPABASE_ANON_KEY</strong> w ustawieniach Vercel.
            </div>
          )}

          {authError && (
            <div className="mb-4 p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
              {authError}
            </div>
          )}

          {/* PRZYCISK LOGOWANIA KONTEM GOOGLE */}
          <button
            type="button"
            onClick={handleGoogleLogin}
            disabled={googleLoading || authLoading}
            className="w-full py-2.5 px-4 rounded-xl bg-white hover:bg-slate-50 text-slate-800 font-medium text-sm border border-slate-300 shadow-sm transition flex items-center justify-center gap-3 disabled:opacity-60"
          >
            {googleLoading ? <Loader2Icon className="w-5 h-5" /> : <GoogleLogo className="w-5 h-5" />}
            <span>Kontynuuj z kontem Google</span>
          </button>

          <div className="relative my-6">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-white px-3 text-slate-400">lub przez e-mail</span>
            </div>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Adres e-mail
              </label>
              <input
                type="email"
                required
                value={authEmail}
                onChange={(e) => setAuthEmail(e.target.value)}
                placeholder="twoj@email.pl"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Hasło
              </label>
              <input
                type="password"
                required
                value={authPassword}
                onChange={(e) => setAuthPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>

            <button
              type="submit"
              disabled={authLoading || googleLoading}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-medium text-sm transition flex items-center justify-center gap-2 disabled:opacity-60"
            >
              {authLoading && <Loader2Icon className="w-4 h-4" />}
              {authMode === 'login' ? 'Zaloguj się' : 'Utwórz konto'}
            </button>
          </form>

          <div className="mt-5 text-center">
            <button
              type="button"
              onClick={() => {
                setAuthMode(authMode === 'login' ? 'register' : 'login');
                setAuthError('');
              }}
              className="text-xs text-indigo-600 hover:underline font-medium"
            >
              {authMode === 'login'
                ? 'Nie masz konta? Zarejestruj się'
                : 'Masz już konto? Zaloguj się'}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ==========================================================================
  // GŁÓWNY INTERFEJS CZATU
  // ==========================================================================
  return (
    <div className="h-screen bg-slate-100 flex overflow-hidden text-slate-800">
      <aside
        className={`w-full md:w-80 lg:w-96 bg-white border-r border-slate-200 flex flex-col shrink-0 ${
          selectedContact ? 'hidden md:flex' : 'flex'
        }`}
      >
        <div className="p-4 border-b border-slate-200 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            {currentUserAvatar ? (
              <img
                src={currentUserAvatar}
                alt={currentUserName}
                referrerPolicy="no-referrer"
                className="w-9 h-9 rounded-full object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-9 h-9 rounded-full bg-indigo-100 text-indigo-700 font-semibold text-sm flex items-center justify-center shrink-0">
                {currentUserEmail[0]?.toUpperCase()}
              </div>
            )}

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <span className="font-semibold text-sm text-slate-900 truncate">
                  {currentUserName}
                </span>
                {totalUnread > 0 && (
                  <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-600 text-white shrink-0">
                    {totalUnread}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-500 truncate">{currentUserEmail}</p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {pushStatus !== 'granted' && pushStatus !== 'unsupported' && (
              <button
                type="button"
                onClick={handleEnableNotifications}
                disabled={isSubscribingPush}
                title="Włącz powiadomienia push"
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-50 text-indigo-700 hover:bg-indigo-100 border border-indigo-200 transition"
              >
                {isSubscribingPush ? (
                  <Loader2Icon className="w-3.5 h-3.5" />
                ) : (
                  <BellIcon className="w-3.5 h-3.5" />
                )}
                <span className="hidden sm:inline">Włącz powiadomienia</span>
              </button>
            )}

            {pushStatus === 'granted' && (
              <span
                title="Powiadomienia push aktywne"
                className="p-1.5 rounded-lg text-emerald-600 bg-emerald-50"
              >
                <BellIcon className="w-4 h-4" />
              </span>
            )}

            {pushStatus === 'denied' && (
              <span
                title="Powiadomienia zablokowane w ustawieniach przeglądarki"
                className="p-1.5 rounded-lg text-slate-400 bg-slate-100"
              >
                <BellOffIcon className="w-4 h-4" />
              </span>
            )}

            <button
              type="button"
              onClick={handleLogout}
              title="Wyloguj się"
              className="p-1.5 rounded-lg text-slate-500 hover:text-red-600 hover:bg-slate-100 transition"
            >
              <LogOutIcon className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="p-3 border-b border-slate-100">
          <div className="relative">
            <SearchIcon className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Szukaj użytkowników bloga (imię lub e-mail)..."
              className="w-full pl-9 pr-8 py-2 rounded-xl bg-slate-100 text-xs text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white transition"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <XIcon className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
          {isSearchingBlog && (
            <p className="text-[11px] text-slate-400 mt-1.5 px-1 flex items-center gap-1">
              <Loader2Icon className="w-3 h-3" /> Przeszukiwanie tabeli User bloga...
            </p>
          )}
        </div>

        <div className="flex-1 overflow-y-auto divide-y divide-slate-100">
          {displayedContacts.map((contact) => {
            const isSelected = selectedContact?.email?.toLowerCase() === contact.email.toLowerCase();
            const unread = unreadCounts[contact.email.toLowerCase()] || 0;

            return (
              <button
                key={contact.email}
                type="button"
                onClick={() => setSelectedContact(contact)}
                className={`w-full px-4 py-3 flex items-center gap-3 text-left transition ${
                  isSelected
                    ? 'bg-indigo-50/80 border-l-4 border-indigo-600'
                    : contact.isAdmin
                    ? 'bg-amber-50/40 hover:bg-amber-50/70'
                    : 'hover:bg-slate-50'
                }`}
              >
                <div className="relative shrink-0">
                  <div
                    className={`w-10 h-10 rounded-full flex items-center justify-center font-semibold text-sm ${
                      contact.isAdmin
                        ? 'bg-indigo-600 text-white'
                        : 'bg-slate-200 text-slate-700'
                    }`}
                  >
                    {contact.isAdmin ? (
                      <ShieldIcon className="w-5 h-5" />
                    ) : (
                      (contact.name?.[0] || contact.email[0]).toUpperCase()
                    )}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5">
                    {renderPresenceDot(contact.email)}
                  </div>
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-semibold text-sm text-slate-900 truncate flex items-center gap-1.5">
                      {contact.name}
                      {contact.isAdmin && (
                        <span className="text-[10px] uppercase tracking-wider px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 font-bold">
                          Admin
                        </span>
                      )}
                    </span>
                    {unread > 0 && (
                      <span className="px-2 py-0.5 text-[11px] font-bold rounded-full bg-indigo-600 text-white shrink-0">
                        {unread}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500 truncate">{contact.email}</p>
                  {contact.lastMessage && (
                    <p className="text-[11px] text-slate-400 truncate mt-0.5">
                      {contact.lastMessage}
                    </p>
                  )}
                </div>
              </button>
            );
          })}

          {displayedContacts.length === 1 && searchQuery.trim() !== '' && !isSearchingBlog && (
            <div className="p-6 text-center text-xs text-slate-400">
              Brak innych użytkowników pasujących do „{searchQuery}” w bazie bloga.
            </div>
          )}
        </div>
      </aside>

      <main
        className={`flex-1 flex flex-col bg-slate-50 ${
          !selectedContact ? 'hidden md:flex' : 'flex'
        }`}
      >
        {!selectedContact ? (
          <div className="flex-1 flex flex-col items-center justify-center text-slate-400 p-6 text-center">
            <div className="w-16 h-16 rounded-2xl bg-white shadow-sm border border-slate-200 flex items-center justify-center mb-4">
              <MessageSquareIcon className="w-8 h-8 text-indigo-500" />
            </div>
            <h2 className="text-base font-semibold text-slate-700 mb-1">
              Wybierz rozmówcę z listy
            </h2>
            <p className="text-xs max-w-xs">
              Napisz bezpośrednio do administratora ({PINNED_ADMIN.name}) lub wyszukaj użytkownika z bazy bloga.
            </p>
          </div>
        ) : (
          <>
            <header className="h-16 px-4 bg-white border-b border-slate-200 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <button
                  type="button"
                  onClick={() => setSelectedContact(null)}
                  className="md:hidden p-1.5 rounded-lg text-slate-600 hover:bg-slate-100"
                >
                  <ArrowLeftIcon className="w-5 h-5" />
                </button>

                <div className="relative shrink-0">
                  <div className="w-9 h-9 rounded-full bg-indigo-600 text-white flex items-center justify-center font-semibold text-sm">
                    {selectedContact.isAdmin ? (
                      <ShieldIcon className="w-4 h-4" />
                    ) : (
                      (selectedContact.name?.[0] || selectedContact.email[0]).toUpperCase()
                    )}
                  </div>
                  <div className="absolute -bottom-0.5 -right-0.5">
                    {renderPresenceDot(selectedContact.email)}
                  </div>
                </div>

                <div className="min-w-0">
                  <h2 className="font-semibold text-sm text-slate-900 truncate">
                    {selectedContact.name}
                  </h2>
                  <p className="text-xs text-slate-500 truncate">
                    {selectedContact.email} •{' '}
                    {onlineUsers[selectedContact.email.toLowerCase()]
                      ? onlineUsers[selectedContact.email.toLowerCase()].status === 'away'
                        ? 'Zaraz wracam'
                        : 'Online'
                      : 'Offline'}
                  </p>
                </div>
              </div>
            </header>

            <div className="flex-1 overflow-y-auto p-4 space-y-3">
              {loadingMessages ? (
                <div className="flex items-center justify-center h-full text-slate-400 text-xs gap-2">
                  <Loader2Icon className="w-4 h-4" /> Ładowanie wiadomości...
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-slate-400 text-xs">
                  <UserIcon className="w-8 h-8 mb-2 opacity-40" />
                  Rozpocznij rozmowę z {selectedContact.name}.
                </div>
              ) : (
                messages.map((msg) => {
                  const isMine = msg.sender_email?.toLowerCase() === currentUserEmail;

                  return (
                    <div
                      key={msg.id}
                      className={`flex flex-col ${isMine ? 'items-end' : 'items-start'}`}
                    >
                      <div
                        className={`max-w-[78%] sm:max-w-[65%] rounded-2xl px-3.5 py-2.5 shadow-sm ${
                          isMine
                            ? 'bg-indigo-600 text-white rounded-br-sm'
                            : 'bg-white text-slate-800 border border-slate-200 rounded-bl-sm'
                        }`}
                      >
                        {msg.image_url && (
                          <div className="mb-1.5 relative group">
                            <img
                              src={msg.image_url}
                              alt="Załącznik"
                              onClick={() => setLightboxUrl(msg.image_url)}
                              className="max-h-64 w-auto rounded-xl object-cover cursor-zoom-in hover:opacity-95 transition"
                            />
                            <button
                              type="button"
                              onClick={() => setLightboxUrl(msg.image_url)}
                              className="absolute bottom-2 right-2 p-1.5 rounded-lg bg-black/50 text-white opacity-0 group-hover:opacity-100 transition"
                              title="Powiększ zdjęcie"
                            >
                              <ZoomInIcon className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        )}

                        {msg.content && (
                          <p className="text-sm whitespace-pre-wrap break-words leading-relaxed">
                            {msg.content}
                          </p>
                        )}

                        <div
                          className={`mt-1 flex items-center justify-end gap-1 text-[10px] ${
                            isMine ? 'text-indigo-200' : 'text-slate-400'
                          }`}
                        >
                          <span>{formatTime(msg.created_at)}</span>
                          {isMine &&
                            (msg.is_read ? (
                              <CheckCheckIcon className="w-3.5 h-3.5 text-sky-300" />
                            ) : (
                              <CheckIcon className="w-3.5 h-3.5" />
                            ))}
                        </div>
                      </div>
                    </div>
                  );
                })
              )}
              <div ref={messagesEndRef} />
            </div>

            {(pendingImagePreview || isCompressingImage) && (
              <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center gap-3">
                {isCompressingImage ? (
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Loader2Icon className="w-4 h-4 text-indigo-600" />
                    Kompresowanie obrazu (JPEG, max 1200px)...
                  </div>
                ) : (
                  <div className="relative inline-block">
                    <img
                      src={pendingImagePreview}
                      alt="Podgląd przed wysłaniem"
                      className="h-20 w-auto rounded-xl border border-slate-300 object-cover shadow-sm"
                    />
                    <button
                      type="button"
                      onClick={clearPendingImage}
                      title="Usuń zdjęcie"
                      className="absolute -top-2 -right-2 w-6 h-6 rounded-full bg-slate-800 text-white flex items-center justify-center hover:bg-red-600 transition shadow"
                    >
                      <XIcon className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
                {pendingImageFile && (
                  <div className="text-xs text-slate-500">
                    <p className="font-medium text-slate-700">Gotowe do wysłania</p>
                    <p>{(pendingImageFile.size / 1024).toFixed(0)} KB • JPEG (max 1200px)</p>
                  </div>
                )}
              </div>
            )}

            <form
              onSubmit={handleSendMessage}
              onPaste={handlePaste}
              className="p-3 bg-white border-t border-slate-200 flex items-end gap-2 shrink-0"
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileInputChange}
                className="hidden"
              />

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isSending || isCompressingImage}
                title="Wybierz zdjęcie z dysku"
                className="p-2.5 rounded-xl text-slate-500 hover:text-indigo-600 hover:bg-indigo-50 transition shrink-0 disabled:opacity-50"
              >
                <ImageIcon className="w-5 h-5" />
              </button>

              <div className="flex-1 relative">
                <textarea
                  rows={1}
                  value={messageText}
                  onChange={(e) => setMessageText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      handleSendMessage(e);
                    }
                  }}
                  placeholder="Napisz wiadomość lub wklej zrzut ekranu (Ctrl + V)..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-slate-100 text-sm text-slate-800 placeholder-slate-400 focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:bg-white resize-none max-h-32"
                />
              </div>

              <button
                type="submit"
                disabled={
                  isSending ||
                  isCompressingImage ||
                  (!messageText.trim() && !pendingImageFile)
                }
                className="p-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white transition shrink-0 disabled:opacity-40 flex items-center justify-center"
              >
                {isSending ? (
                  <Loader2Icon className="w-5 h-5" />
                ) : (
                  <SendIcon className="w-5 h-5" />
                )}
              </button>
            </form>
          </>
        )}
      </main>

      {lightboxUrl && (
        <div
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 p-2 rounded-full bg-white/10 text-white hover:bg-white/20"
          >
            <XIcon className="w-6 h-6" />
          </button>
          <img
            src={lightboxUrl}
            alt="Powiększenie"
            className="max-h-[90vh] max-w-[92vw] rounded-xl shadow-2xl object-contain"
          />
        </div>
      )}
    </div>
  );
}
