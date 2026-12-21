import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import webpush from "npm:web-push@3.6.7";

webpush.setVapidDetails(
  "mailto:info@krzysztofplonka.pl",
  Deno.env.get("VAPID_PUBLIC_KEY")!,
  Deno.env.get("VAPID_PRIVATE_KEY")!
);

const supabase = createClient(
  Deno.env.get("SUPABASE_URL")!,
  Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
);

Deno.serve(async (req) => {
  try {
    const payload = await req.json();
    const record = payload.record;

    if (!record?.room_id || !record?.user_name) {
      return new Response("Brak wymaganych danych wiadomości", { status: 400 });
    }

    const senderEmail = record.user_name.toLowerCase().trim();
    const participants = record.room_id.split("_");
    const recipientEmail = participants.find(
      (email: string) => email.toLowerCase().trim() !== senderEmail
    );

    if (!recipientEmail) {
      return new Response("Nie znaleziono odbiorcy w room_id", { status: 200 });
    }

    const normalizedRecipient = recipientEmail.toLowerCase().trim();

    // 1. Pobierz daty ostatniego odczytu rozmów przez odbiorcę
    const { data: reads } = await supabase
      .from("chat_reads")
      .select("room_id, last_read_at")
      .eq("user_email", normalizedRecipient);

    const readMap = new Map(
      (reads || []).map((r: { room_id: string; last_read_at: string }) => [
        r.room_id,
        new Date(r.last_read_at).getTime(),
      ])
    );

    // 2. Policz wszystkie nieprzeczytane wiadomości dla odbiorcy
    const { data: msgs } = await supabase
      .from("messages")
      .select("room_id, created_at, user_name")
      .ilike("room_id", `%${normalizedRecipient}%`)
      .neq("user_name", normalizedRecipient);

    const unreadCount = (msgs || []).filter(
      (m: { room_id: string; created_at: string; user_name: string }) => {
        if ((m.user_name || "").toLowerCase().trim() === normalizedRecipient) {
          return false;
        }
        const lastRead = readMap.get(m.room_id) || 0;
        return new Date(m.created_at).getTime() > lastRead;
      }
    ).length;

    // 3. Pobierz zapisane subskrypcje Web Push urządzeń odbiorcy
    const { data: subscriptions, error: subError } = await supabase
      .from("push_subscriptions")
      .select("*")
      .eq("user_email", normalizedRecipient);

    if (subError) {
      return new Response(`Błąd pobierania subskrypcji: ${subError.message}`, {
        status: 500,
      });
    }

    if (!subscriptions || subscriptions.length === 0) {
      return new Response("Odbiorca nie ma aktywnych subskrypcji Push", {
        status: 200,
      });
    }

    const notificationPayload = JSON.stringify({
      title: record.full_name || senderEmail,
      body: record.message,
      unreadCount: Math.max(unreadCount, 1),
      roomId: record.room_id,
      url: "/chat",
    });

    // 4. Wyślij powiadomienie na wszystkie zarejestrowane urządzenia odbiorcy
    let sentCount = 0;
    for (const sub of subscriptions) {
      try {
        await webpush.sendNotification(
          {
            endpoint: sub.endpoint,
            keys: {
              p256dh: sub.p256dh,
              auth: sub.auth,
            },
          },
          notificationPayload
        );
        sentCount++;
      } catch (err: unknown) {
        const pushError = err as { statusCode?: number };
        if (pushError.statusCode === 410 || pushError.statusCode === 404) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id);
        }
      }
    }

    return new Response(JSON.stringify({ sent: sentCount }), {
      headers: { "Content-Type": "application/json" },
      status: 200,
    });
  } catch (err: unknown) {
    const errorMessage = err instanceof Error ? err.message : "Nieznany błąd";
    return new Response(`Błąd serwera: ${errorMessage}`, { status: 500 });
  }
});
