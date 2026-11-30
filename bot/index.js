'use strict';

const http = require('http');

const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-2.5-flash';

const PORT = Number(process.env.PORT || 10000);
const VERSION = '2.0.0';
const PROJECT = 'XLABS AI Command Center';

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;

const conversations = new Map();
const activeChats = new Set();

let telegramOffset = 0;
let polling = false;
let botIdentity = null;

// --------------------------------------------------
// HTTP SERVER - RENDER
// --------------------------------------------------

const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (req.url === '/health' || req.url === '/') {
        res.writeHead(200);

        return res.end(JSON.stringify({
            status: 'online',
            project: PROJECT,
            version: VERSION,
            code: 'Gemini configured',
            design: 'Pending connection',
            marketing: 'Pending connection',
            commander: 'Pending development',
            bot: botIdentity ? botIdentity.username : 'Starting'
        }));
    }

    res.writeHead(404);
    res.end(JSON.stringify({
        status: 'error',
        message: 'Not found'
    }));
});

server.listen(PORT, () => {
    console.log(`${PROJECT} v${VERSION}`);
    console.log(`HTTP server listening on port ${PORT}`);
});

// --------------------------------------------------
// TELEGRAM API
// --------------------------------------------------

async function telegram(method, data = {}) {
    const response = await fetch(`${TELEGRAM_API}/${method}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json'
        },
        body: JSON.stringify(data)
    });

    const result = await response.json();

    if (!result.ok) {
        throw new Error(
            result.description || `Telegram error: ${method}`
        );
    }

    return result.result;
}

async function sendMessage(chatId, text, keyboard = null) {
    const payload = {
        chat_id: chatId,
        text: String(text).slice(0, 4000)
    };

    if (keyboard) {
        payload.reply_markup = {
            keyboard,
            resize_keyboard: true,
            is_persistent: true
        };
    }

    return telegram('sendMessage', payload);
}

// --------------------------------------------------
// KEYBOARDS
// --------------------------------------------------

const MAIN_MENU = [
    [
        { text: '💻 CODE' },
        { text: '🎨 DESIGN' }
    ],
    [
        { text: '📢 MARKETING' },
        { text: '📊 STATUS' }
    ]
];

const CODE_MENU = [
    [
        { text: '💻 CODE' },
        { text: '🧠 MAIN MENU' }
    ],
    [
        { text: '🧹 CLEAR CHAT' },
        { text: '📊 STATUS' }
    ]
];

// --------------------------------------------------
// GEMINI AI
// --------------------------------------------------

async function askGemini(chatId, prompt) {
    if (!GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY is not configured in Render.');
    }

    let history = conversations.get(chatId) || [];

    history.push({
        role: 'user',
        parts: [{ text: prompt }]
    });

    // Limit conversation history to avoid oversized requests.
    if (history.length > 20) {
        history = history.slice(-20);
    }

    const systemInstruction = {
        parts: [{
            text:
                'You are CODE, the programming and development AI division ' +
                'of XLABS AI Command Center, part of the Xinergy Labs ecosystem. ' +
                'You are an expert software engineer. Help with programming, ' +
                'debugging, architecture, APIs, Telegram bots, JavaScript, ' +
                'Node.js, Python, React, HTML, CSS, databases and deployment. ' +
                'Give practical, accurate solutions. When modifying code, ' +
                'provide complete replacement sections or complete files ' +
                'when requested. Never claim to have deployed, executed, or ' +
                'modified external systems unless that action was actually performed. ' +
                'Respond in the language used by the user.'
        }]
    };

    const response = await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${GEMINI_API_KEY}`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                systemInstruction,
                contents: history,
                generationConfig: {
                    temperature: 0.4,
                    maxOutputTokens: 8192
                }
            })
        }
    );

    const result = await response.json();

    if (!response.ok) {
        const message =
            result.error?.message ||
            `Gemini API error (${response.status})`;

        throw new Error(message);
    }

    const answer = result.candidates?.[0]?.content?.parts
        ?.map(part => part.text || '')
        .join('')
        .trim();

    if (!answer) {
        throw new Error('Gemini returned an empty response.');
    }

    history.push({
        role: 'model',
        parts: [{ text: answer }]
    });

    conversations.set(chatId, history.slice(-20));

    return answer;
}

// --------------------------------------------------
// FILE HANDLING
// --------------------------------------------------

async function downloadTelegramFile(fileId) {
    const file = await telegram('getFile', {
        file_id: fileId
    });

    const fileUrl =
        `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;

    const response = await fetch(fileUrl);

    if (!response.ok) {
        throw new Error('Could not download the Telegram file.');
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    if (buffer.length > 500 * 1024) {
        throw new Error('The file exceeds the 500 KB limit.');
    }

    return buffer;
}

async function processDocument(message) {
    const chatId = message.chat.id;
    const document = message.document;

    const allowedExtensions = [
        'js', 'jsx', 'ts', 'tsx',
        'py', 'html', 'css', 'json',
        'md', 'txt', 'xml', 'yaml',
        'yml', 'sql', 'sh', 'php',
        'java', 'cpp', 'c', 'h',
        'go', 'rs', 'vue', 'svelte'
    ];

    const filename = document.file_name || 'archivo.txt';
    const extension = filename.split('.').pop().toLowerCase();

    if (!allowedExtensions.includes(extension)) {
        return sendMessage(
            chatId,
            '⚠️ Tipo de archivo no admitido.\n' +
            'Envía archivos de código o texto.'
        );
    }

    if (document.file_size > 500 * 1024) {
        return sendMessage(
            chatId,
            '⚠️ El archivo supera el límite de 500 KB.'
        );
    }

    try {
        await sendMessage(chatId, '📂 Recibiendo archivo...');

        const buffer = await downloadTelegramFile(document.file_id);
        const content = buffer.toString('utf8');

        const prompt =
            `Analiza el siguiente archivo: ${filename}\n\n` +
            'Contenido:\n' +
            '```' + extension + '\n' +
            content +
            '\n```\n\n' +
            'Explícame su contenido y espera mis instrucciones.';

        await handleAIRequest(chatId, prompt);

    } catch (error) {
        console.error('Document error:', error.message);

        await sendMessage(
            chatId,
            `❌ No se pudo procesar el archivo: ${error.message}`
        );
    }
}

// --------------------------------------------------
// AI REQUEST HANDLER
// --------------------------------------------------

async function handleAIRequest(chatId, prompt) {
    if (activeChats.has(chatId)) {
        return sendMessage(
            chatId,
            '⏳ Estoy procesando tu solicitud anterior. Espera un momento.'
        );
    }

    activeChats.add(chatId);

    try {
        await sendMessage(chatId, '🧠 CODE está trabajando...');

        const answer = await askGemini(chatId, prompt);

        // Telegram limits individual messages.
        const chunks = answer.match(/[\s\S]{1,3900}/g) || [answer];

        for (const chunk of chunks) {
            await sendMessage(chatId, chunk, CODE_MENU);
        }

    } catch (error) {
        console.error('Gemini error:', error.message);

        await sendMessage(
            chatId,
            '❌ Error procesando la solicitud.\n\n' +
            error.message
        );

    } finally {
        activeChats.delete(chatId);
    }
}

// --------------------------------------------------
// COMMANDS AND MENU ROUTING
// --------------------------------------------------

async function handleMessage(message) {
    if (!message || !message.chat) return;

    const chatId = message.chat.id;
    const text = (message.text || '').trim();

    if (message.document) {
        return processDocument(message);
    }

    if (!text) return;

    const command = text.split(' ')[0].toLowerCase();

    if (command === '/start' || command === '/help') {
        conversations.delete(chatId);

        return sendMessage(
            chatId,
            '⚡ XLABS AI COMMAND CENTER\n\n' +
            'Centro de operaciones inteligentes de Xinergy Labs.\n\n' +
            'Selecciona una división para comenzar.',
            MAIN_MENU
        );
    }

    if (command === '/status') {
        return sendMessage(
            chatId,
            '📊 XLABS SYSTEM STATUS\n\n' +
            `Version: ${VERSION}\n` +
            'Server: ONLINE\n' +
            `Gemini: ${GEMINI_API_KEY ? 'CONFIGURED' : 'NOT CONFIGURED'}\n` +
            `Bot: ${botIdentity ? botIdentity.username : 'STARTING'}\n` +
            'CODE: READY\n' +
            'DESIGN: PENDING\n' +
            'MARKETING: PENDING',
            MAIN_MENU
        );
    }

    if (command === '/code') {
        return activateCode(chatId);
    }

    if (command === '/clear') {
        conversations.delete(chatId);

        return sendMessage(
            chatId,
            '🧹 Conversación limpiada. CODE está listo.',
            CODE_MENU
        );
    }

    if (
        text === '🧠 MAIN MENU' ||
        text === 'MAIN MENU'
    ) {
        return sendMessage(
            chatId,
            '⚡ Menú principal de XLABS AI Command Center.',
            MAIN_MENU
        );
    }

    if (
        text === '💻 CODE' ||
        text === 'CODE'
    ) {
        return activateCode(chatId);
    }

    if (
        text === '🎨 DESIGN' ||
        text === 'DESIGN'
    ) {
        return sendMessage(
            chatId,
            '🎨 DIVISIÓN DESIGN\n\n' +
            'Módulo de diseño creativo de Xinergy Labs.\n' +
            'Agente pendiente de conexión.',
            MAIN_MENU
        );
    }

    if (
        text === '📢 MARKETING' ||
        text === 'MARKETING'
    ) {
        return sendMessage(
            chatId,
            '📢 DIVISIÓN MARKETING\n\n' +
            'Módulo de estrategia y marketing digital.\n' +
            'Agente pendiente de conexión.',
            MAIN_MENU
        );
    }

    if (
        text === '📊 STATUS' ||
        text === 'STATUS'
    ) {
        return sendMessage(
            chatId,
            '📊 SYSTEM STATUS\n\n' +
            `Version: ${VERSION}\n` +
            'Server: ONLINE\n' +
            'CODE: READY\n' +
            `Gemini: ${GEMINI_API_KEY ? 'CONFIGURED' : 'NOT CONFIGURED'}`,
            MAIN_MENU
        );
    }

    // Any ordinary text is treated as a CODE instruction.
    // This prevents the old "Select a division" response.
    return handleAIRequest(chatId, text);
}

// --------------------------------------------------
// ACTIVATE CODE DIVISION
// --------------------------------------------------

async function activateCode(chatId) {
    return sendMessage(
        chatId,
        '💻 XLABS CODE DIVISION\n\n' +
        '🟢 Gemini AI connected.\n' +
        '🟢 Programming assistant ready.\n\n' +
        'Puedes escribirme directamente lo que necesitas:\n\n' +
        '• Crear o corregir código.\n' +
        '• Analizar errores.\n' +
        '• Desarrollar aplicaciones.\n' +
        '• Trabajar con APIs y bases de datos.\n' +
        '• Enviar archivos de código para analizarlos.\n\n' +
        '🚀 CODE está listo. ¿Qué vamos a construir?',
        CODE_MENU
    );
}

// --------------------------------------------------
// TELEGRAM POLLING
// --------------------------------------------------

async function pollTelegram() {
    if (polling) return;

    polling = true;

    console.log('Telegram polling started.');

    while (true) {
        try {
            const updates = await telegram('getUpdates', {
                offset: telegramOffset,
                timeout: 30,
                allowed_updates: ['message']
            });

            for (const update of updates) {
                telegramOffset = update.update_id + 1;

                if (update.message) {
                    handleMessage(update.message).catch(error => {
                        console.error(
                            'Message handler error:',
                            error.message
                        );
                    });
                }
            }

        } catch (error) {
            console.error('Telegram polling error:', error.message);

            await new Promise(resolve => setTimeout(resolve, 5000));
        }
    }
}

// --------------------------------------------------
// STARTUP
// --------------------------------------------------

async function startBot() {
    if (!BOT_TOKEN || !GEMINI_API_KEY) {
        console.error(
            'Missing BOT_TOKEN or GEMINI_API_KEY environment variable.'
        );

        process.exit(1);
    }

    try {
        // This bot uses long polling, so remove any old webhook.
        await telegram('deleteWebhook', {
            drop_pending_updates: false
        });

        botIdentity = await telegram('getMe');

        console.log('----------------------------------');
        console.log(`${PROJECT} v${VERSION}`);
        console.log(`Connected Telegram bot: @${botIdentity.username}`);
        console.log(`Gemini model: ${GEMINI_MODEL}`);
        console.log('CODE division: READY');
        console.log('----------------------------------');

        await pollTelegram();

    } catch (error) {
        console.error('Startup error:', error.message);
        process.exit(1);
    }
}

startBot();
