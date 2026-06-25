import { NewMessage } from "telegram/events/index.js";
import { Api } from "telegram";

export async function setupTelegramAdminAutoReply(client) {
  const TARGET_GROUP = process.env.TELEGRAM_GROUP_USERNAME?.replace("@", "").trim();
  const REPLY_TEXT = process.env.TELEGRAM_REPLY_TEXT || "✅ Mensagem recebida!";

  const adminCache = new Map();
  let resolvedChatId = null;
  let resolvedChatEntity = null;

  // ─── Estado da fila ─────────────────────────────────────────────────────────
  // pending = true indica que existe UMA mensagem pendente para enviar.
  // Não acumulamos múltiplas — basta uma ser entregue com sucesso para encerrar.
  let pending = false;
  let sending = false;

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  // Loop de envio: tenta indefinidamente até a mensagem ser entregue
  async function startSendLoop() {
    if (sending) return; // já tem um loop rodando
    sending = true;

    let attempt = 0;
    while (pending) {
      attempt++;
      try {
        await client.sendMessage(resolvedChatEntity, { message: REPLY_TEXT });
        console.log(`[AutoReply] ✅ Mensagem entregue com sucesso! (tentativa ${attempt})`);
        pending = false; // entregou — para o loop
      } catch (err) {
        const msg = err?.message || "";

        // FloodWait: Telegram exige espera obrigatória
        const floodMatch = msg.match(/FLOOD_WAIT[_\s]+(\d+)/i);
        if (floodMatch) {
          const wait = parseInt(floodMatch[1]);
          console.log(`[AutoReply] ⚠️  FloodWait ${wait}s — aguardando obrigatório...`);
          await sleep(wait * 1000 + 1000);
          continue;
        }

        // Grupo trancado ou sem permissão momentânea → tenta novamente rápido
        if (
          msg.includes("CHAT_WRITE_FORBIDDEN") ||
          msg.includes("CHAT_RESTRICTED") ||
          msg.includes("not_allowed") ||
          msg.includes("forbidden")
        ) {
          console.log(`[AutoReply] 🔒 Grupo ainda trancado (tentativa ${attempt}) — tentando novamente em 400ms...`);
          await sleep(400);
          continue;
        }

        // SlowMode: espera o tempo exato e tenta
        const slowMatch = msg.match(/SLOWMODE_WAIT[_\s]+(\d+)/i);
        if (slowMatch) {
          const wait = parseInt(slowMatch[1]);
          console.log(`[AutoReply] ⏱️  SlowMode — aguardando ${wait}s...`);
          await sleep(wait * 1000 + 500);
          continue;
        }

        // Erro de conexão/timeout → espera 1s e tenta de novo
        if (
          msg.includes("TIMEOUT") ||
          msg.includes("not connected") ||
          msg.includes("CONNECTION")
        ) {
          console.log(`[AutoReply] 🔌 Erro de conexão (tentativa ${attempt}) — aguardando 1s...`);
          await sleep(1000);
          continue;
        }

        // Erro desconhecido → loga e tenta de novo em 1s (nunca desiste)
        console.error(`[AutoReply] ❌ Erro desconhecido (tentativa ${attempt}): ${msg}`);
        await sleep(1000);
      }
    }

    sending = false;
    console.log("[AutoReply] 🏁 Loop de envio encerrado.");
  }
  // ────────────────────────────────────────────────────────────────────────────

  client.addEventHandler(async (event) => {
    try {
      const msg = event.message;

      // 1. Filtrar pelo grupo alvo
      const rawPeerId = msg.peerId;
      const peerChatId =
        rawPeerId?.channelId?.toString() ||
        rawPeerId?.chatId?.toString() ||
        rawPeerId?.userId?.toString();

      if (resolvedChatId) {
        if (peerChatId !== resolvedChatId) return;
      } else {
        const chat = await msg.getChat();
        if (!chat) return;

        const matchUsername = chat.username && chat.username === TARGET_GROUP;
        const matchTitle =
          chat.title &&
          (chat.title === TARGET_GROUP || chat.title.replace("@", "") === TARGET_GROUP);
        const matchId =
          chat.id &&
          (chat.id.toString() === TARGET_GROUP ||
            "-100" + chat.id.toString() === TARGET_GROUP ||
            TARGET_GROUP.endsWith(chat.id.toString()));

        if (!matchUsername && !matchTitle && !matchId) return;

        resolvedChatId = chat.id.toString();
        resolvedChatEntity = chat;
        console.log(`[AutoReply] Grupo resolvido: "${chat.title}" (${resolvedChatId})`);
      }

      // 2. Sender ID do evento (zero API call)
      const senderId = msg.senderId?.toString();
      if (!senderId) return;

      // 3. Verificar admin (cache)
      let isAdmin = adminCache.get(senderId);
      if (isAdmin === undefined) {
        try {
          const sender = await msg.getSender();
          const perm = await client.invoke(
            new Api.channels.GetParticipant({
              channel: resolvedChatEntity,
              participant: sender,
            })
          );
          const status = perm.participant.className;
          isAdmin = ["ChannelParticipantAdmin", "ChannelParticipantCreator"].includes(status);
          console.log(
            `[AutoReply] Admin check ${senderId}: ${isAdmin ? "✅ admin" : "❌ não admin"} (${status})`
          );
        } catch (e) {
          console.error(`[AutoReply] Erro ao checar admin ${senderId}:`, e.message);
          isAdmin = false;
        }
        adminCache.set(senderId, isAdmin);
      }

      if (!isAdmin) return;

      // 4. Marcar como pendente e iniciar loop (se já estiver rodando, continua)
      console.log(`[AutoReply] 🚀 Admin ${senderId} detectado — iniciando loop de envio`);
      pending = true;
      startSendLoop(); // não aguarda — roda em paralelo

    } catch (err) {
      console.error("[AutoReply] Erro no handler:", err.message);
    }
  }, new NewMessage({}));

  console.log("✅ Telegram Admin Auto-Reply ativo (Loop Infinito + Retry)");
}
