/**
 * XLABS AI COMMAND CENTER
 * Core Telegram Bot
 * Version: 1.0.0
 */

const BOT_TOKEN = process.env.BOT_TOKEN;

if (!BOT_TOKEN) {
    console.error("ERROR: Falta configurar BOT_TOKEN.");
    process.exit(1);
}

const API = `https://api.telegram.org/bot${BOT_TOKEN}`;

let offset = 0;
let running = true;

const mainKeyboard = {
    keyboard: [
        [{ text: "💻 CODE AGENT" }, { text: "🎨 DESIGN AGENT" }],
        [{ text: "📢 MARKETING AGENT" }],
        [{ text: "⚡ COMMAND CENTER" }, { text: "ℹ️ HELP" }]
    ],
    resize_keyboard: true
};

async function telegram(method, data = {}) {
    const response = await fetch(`${API}/${method}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!result.ok) {
        throw new Error(result.description || "Telegram API error");
    }

    return result.result;
}

async function sendMessage(chatId, text, keyboard = mainKeyboard) {
    return telegram("sendMessage", {
        chat_id: chatId,
        text,
        reply_markup: keyboard
    });
}

async function handleMessage(message) {
    const chatId = message.chat.id;
    const text = (message.text || "").trim();

    if (text.startsWith("/start")) {
        return sendMessage(
            chatId,
            "⚡ WELCOME TO XLABS AI COMMAND CENTER\n\n" +
            "BUILD. AUTOMATE. GROW.\n\n" +
            "Your AI operations hub for the Xinergy Labs ecosystem.\n\n" +
            "Select a division to continue."
        );
    }

    if (text === "/help" || text === "ℹ️ HELP") {
        return sendMessage(
            chatId,
            "📘 XLABS AI — HELP\n\n" +
            "/start — Main menu\n" +
            "/status — System status\n" +
            "/help — Help information\n\n" +
            "CODE: Development and programming\n" +
            "DESIGN: Visual identity and creativity\n" +
            "MARKETING: Content and promotion"
        );
    }

    if (text === "/status" || text === "⚡ COMMAND CENTER") {
        return sendMessage(
            chatId,
            "⚡ XLABS COMMAND CENTER\n\n" +
            "Core: ONLINE\n" +
            "Telegram connection: ACTIVE\n" +
            "Code Agent: PENDING\n" +
            "Design Agent: PENDING\n" +
            "Marketing Agent: PENDING\n\n" +
            "AI agents will be connected in the next development phase."
        );
    }

    const divisions = {
        "💻 CODE AGENT":
            "💻 CODE DIVISION\n\nProgramming, debugging and code analysis.\n\nStatus: Waiting for AI integration.",

        "🎨 DESIGN AGENT":
            "🎨 DESIGN DIVISION\n\nVisual identity, creative concepts and design assistance.\n\nStatus: Waiting for AI integration.",

        "📢 MARKETING AGENT":
            "📢 MARKETING DIVISION\n\nContent strategy, advertising and digital marketing.\n\nStatus: Waiting for AI integration."
    };

    if (divisions[text]) {
        return sendMessage(chatId, divisions[text]);
    }

    return sendMessage(
        chatId,
        "I didn't recognize that command. Use the menu or type /help."
    );
}

async function startBot() {
    console.log("================================");
    console.log("XLABS AI COMMAND CENTER");
    console.log("Telegram core starting...");
    console.log("================================");

    while (running) {
        try {
            const updates = await telegram("getUpdates", {
                offset,
                timeout: 30,
                allowed_updates: ["message"]
            });

            for (const update of updates) {
                offset = update.update_id + 1;

                if (update.message) {
                    try {
                        await handleMessage(update.message);
                    } catch (error) {
                        console.error("Message error:", error.message);
                    }
                }
            }
        } catch (error) {
            console.error("Connection error:", error.message);
            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

process.on("SIGINT", () => {
    running = false;
    console.log("XLABS AI shutting down...");
    process.exit(0);
});

startBot();
