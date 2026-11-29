const http = require("http");

const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
  console.error("ERROR: Falta configurar BOT_TOKEN en Render.");
  process.exit(1);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

const PORT = process.env.PORT || 3000;

let offset = 0;
let running = true;

// Servidor HTTP para Render
const server = http.createServer((req, res) => {
  if (req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    return res.end(JSON.stringify({
      status: "online",
      project: "XLABS AI Command Center"
    }));
  }

  res.writeHead(200, { "Content-Type": "text/plain" });
  res.end("XLABS AI Command Center is running.");
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`Servidor HTTP activo en el puerto ${PORT}`);
});

// Enviar mensajes a Telegram
async function sendMessage(chatId, text, keyboard = null) {
  const body = {
    chat_id: chatId,
    text
  };

  if (keyboard) {
    body.reply_markup = {
      keyboard,
      resize_keyboard: true
    };
  }

  const response = await fetch(`${API}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body)
  });

  if (!response.ok) {
    console.error("Error enviando mensaje:", await response.text());
  }
}

// Procesar mensajes
async function handleMessage(message) {
  if (!message || !message.chat || !message.text) return;

  const chatId = message.chat.id;
  const text = message.text.trim();

  const menu = [
    [{ text: "💻 CODE" }, { text: "🎨 DESIGN" }],
    [{ text: "📢 MARKETING" }],
    [{ text: "📊 STATUS" }]
  ];

  if (text === "/start") {
    await sendMessage(
      chatId,
      "⚡ XLABS AI COMMAND CENTER\n\nBienvenido al centro de operaciones de Xinergy Labs.\n\nSelecciona tu división:\n\n💻 CODE\n🎨 DESIGN\n📢 MARKETING",
      menu
    );
    return;
  }

  if (text === "/help") {
    await sendMessage(
      chatId,
      "Comandos disponibles:\n/start - Abrir menú\n/help - Ayuda\n/status - Estado del sistema"
    );
    return;
  }

  if (text === "/status" || text === "📊 STATUS") {
    await sendMessage
