const http = require("http");

const BOT_TOKEN = process.env.BOT_TOKEN;
const PORT = process.env.PORT || 3000;

if (!BOT_TOKEN) {
  console.error("ERROR: BOT_TOKEN no está configurado.");
  process.exit(1);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

let offset = 0;
let running = true;

const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

const server = http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "application/json" });
  res.end(JSON.stringify({
    status: "online",
    project: "XLABS AI Command Center"
  }));
});

server.listen(PORT, "0.0.0.0", () => {
  console.log(`XLABS AI Command Center activo en puerto ${PORT}`);
});

async function sendMessage(chatId, text, keyboard = null) {
  const body = { chat_id: chatId, text };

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
    console.error("Error Telegram:", await response.text());
  }
}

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
      "⚡ XLABS AI COMMAND CENTER\n\nBienvenido al centro de operaciones de Xinergy Labs.\n\nSelecciona una división:",
      menu
    );
  } else if (text === "/help") {
    await sendMessage(chatId, "Comandos disponibles:\n/start\n/help\n/status");
  } else if (text === "/status" || text === "📊 STATUS") {
    await sendMessage(
      chatId,
      "🟢 XLABS AI COMMAND CENTER\n\nBot: Online\nServidor: Online\nCODE | DESIGN | MARKETING",
      menu
    );
  } else if (text === "💻 CODE" || text === "CODE") {
    await sendMessage(
      chatId,
      "💻 DIVISIÓN CODE\n\nDesarrollo y programación.\nAgente de IA pendiente de conexión."
    );
  } else if (text === "🎨 DESIGN" || text === "DESIGN") {
    await sendMessage(
      chatId,
      "🎨 DIVISIÓN DESIGN\n\nDiseño gráfico e identidad visual.\nAgente de IA pendiente de conexión."
    );
  } else if (text === "📢 MARKETING" || text === "MARKETING") {
    await sendMessage(
      chatId,
      "📢 DIVISIÓN MARKETING\n\nEstrategia, contenido y crecimiento.\nAgente de IA pendiente de conexión."
    );
  } else {
    await sendMessage(chatId, "Selecciona una división del menú.", menu);
  }
}

async function pollTelegram() {
  while (running) {
    try {
      const url = `${API}/getUpdates?offset=${offset}&timeout=25`;
      const response = await fetch(url);
      const data = await response.json();

      if (!data.ok) {
        console.error("Telegram:", data.description);
        await sleep(5000);
        continue;
      }

      for (const update of data.result) {
        offset = update.update_id + 1;

        if (update.message) {
          await handleMessage(update.message);
        }
      }
    } catch (error) {
      console.error("Error de conexión:", error.message);
      await sleep(5000);
    }
  }
}

pollTelegram();

process.on("SIGTERM", () => {
  console.log("Cerrando servidor...");
  running = false;
  server.close();
});

process.on("SIGINT", () => {
  running = false;
  server.close();
});
