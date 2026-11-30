const http = require("http");

const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || "gemini-2.5-flash";
const PORT = process.env.PORT || 3000;

if (!BOT_TOKEN || !GEMINI_API_KEY) {
  console.error("ERROR: Configura BOT_TOKEN y GEMINI_API_KEY en Render.");
  process.exit(1);
}

const TG = `https://api.telegram.org/bot${BOT_TOKEN}`;
const TG_FILES = `https://api.telegram.org/file/bot${BOT_TOKEN}`;
const GEMINI = `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`;

const MAX_FILE_BYTES = 500 * 1024;
const MAX_FILE_CHARS = 12000;
const MAX_REPLY = 3800;
const history = new Map();
const busy = new Set();
let offset = 0;
let running = true;

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

const mainKeyboard = {
  keyboard: [
    [{ text: "💻 CODE" }, { text: "🎨 DESIGN" }],
    [{ text: "📢 MARKETING" }],
    [{ text: "📊 STATUS" }]
  ],
  resize_keyboard: true
};

const codeKeyboard = {
  keyboard: [
    [{ text: "💻 CODE" }, { text: "🧠 MAIN MENU" }],
    [{ text: "🧹 CLEAR CHAT" }, { text: "📊 STATUS" }]
  ],
  resize_keyboard: true
};

const server = http.createServer((req, res) => {
  if (req.url === "/" || req.url === "/health") {
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({
      status: "online",
      project: "XLABS AI Command Center",
      code: "Gemini connected",
      design: "planned",
      marketing: "planned",
      commander: "planned"
    }));
  } else {
    res.writeHead(404);
    res.end("Not found");
  }
});

server
