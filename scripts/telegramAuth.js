import "dotenv/config";
import { TelegramClient } from "telegram";
import { StringSession } from "telegram/sessions/index.js";
import readline from "readline";

const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = (q) => new Promise((res) => rl.question(q, res));

const apiId = Number(process.env.TELEGRAM_API_ID);
const apiHash = process.env.TELEGRAM_API_HASH;
const stringSession = new StringSession("");

const client = new TelegramClient(stringSession, apiId, apiHash, {
  connectionRetries: 5,
});

await client.start({
  phoneNumber: () => ask("Número de telefone (+55...): "),
  phoneCode: () => ask("Código recebido no Telegram: "),
  password: () => ask("Senha 2FA (se tiver): "),
  onError: (err) => console.error(err),
});

console.log("✅ SESSION STRING (salve no .env):");
console.log(client.session.save());
rl.close();
