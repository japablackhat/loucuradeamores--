import "dotenv/config";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";

const client = new TelegramClient(
  new StringSession(process.env.TELEGRAM_SESSION),
  Number(process.env.TELEGRAM_API_ID),
  process.env.TELEGRAM_API_HASH,
  { connectionRetries: 5 }
);

async function listGroups() {
  console.log("Conectando...");
  await client.connect();
  console.log("Buscando grupos (isso pode levar alguns segundos)...");
  
  // Pegamos apenas alguns para não demorar demais
  const dialogs = await client.getDialogs({ limit: 100 });
  
  console.log("\n=== SEUS GRUPOS E CANAIS ===");
  for (const dialog of dialogs) {
    if (dialog.isGroup || dialog.isChannel) {
      console.log(`Nome: "${dialog.title}"   =>   ID: ${dialog.id}`);
    }
  }
  process.exit(0);
}

listGroups().catch(console.error);
