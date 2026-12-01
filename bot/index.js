'use strict';

const http = require('http');

// ============================================
// XLABS AI COMMAND CENTER v3.1.0
// Gemini Interactions API + Automatic Fallback
// ============================================

const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;

const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';

const FALLBACK_MODELS = [
    GEMINI_MODEL,
    'gemini-3.8-flash',
    'gemini-3.5-flash-lite'
].filter((model, index, array) => array.indexOf(model) === index);

const PORT = Number(process.env.PORT || 10000);

const PROJECT = 'XLABS AI Command Center';
const VERSION = '3.1.0';

const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const conversations = new Map();
const activeChats = new Set();

let telegramOffset = 0;
let botIdentity = null;
let lastSuccessfulModel = null;

// ============================================
// HTTP SERVER - RENDER
// ============================================

const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Access-Control-Allow-Origin', '*');

    if (req.url === '/' || req.url === '/health') {
        res.writeHead(200);

        return res.end(JSON.stringify({
            status: 'online',
            project: PROJECT,
            version: VERSION,
            primary_model: GEMINI_MODEL,
            fallback_models: FALLBACK_MODELS,
            last_successful_model: lastSuccessfulModel,
            api: 'Interactions API',
            code: 'READY',
            design: 'PENDING',
            marketing: 'PENDING',
            commander: 'PENDING',
            bot: botIdentity?.username || 'STARTING'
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
    console.log(`HTTP server listening on ${PORT}`);
});

// ============================================
// UTILITIES
// ============================================

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function isTemporaryError(status, message) {
    const text = String(message || '').toLowerCase();

    return (
        status === 429 ||
        status === 503 ||
        status === 502 ||
        status === 504 ||
        text.includes('high demand') ||
        text.includes('overloaded') ||
        text.includes('temporarily unavailable') ||
        text.includes('try again later') ||
        text.includes('resource exhausted')
    );
}

// ============================================
// TELEGRAM
// ============================================

async function telegram(method, data = {}) {
    const response = await fetch(
        `${TELEGRAM_API}/${method}`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(data)
        }
    );

    const result = await response.json();

    if (!response.ok || !result.ok) {
        throw new Error(
            result.description || `Telegram error: ${method}`
        );
    }

    return result.result;
}

async function sendMessage(chatId, message, keyboard = null) {
    const payload = {
        chat_id: chatId,
        text: String(message).slice(0, 4000)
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

// ============================================
// MENUS
// ============================================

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

// ============================================
// GEMINI SYSTEM INSTRUCTION
// ============================================

const SYSTEM_INSTRUCTION = `
You are CODE, the programming and software engineering division
of XLABS AI Command Center, part of the Xinergy Labs ecosystem.

You are an expert in:
- JavaScript and Node.js
- Python
- React and frontend development
- HTML and CSS
- APIs and integrations
- Telegram bots
- Databases
- Firebase and Supabase
- GitHub and Render deployment
- Debugging and software architecture

Your responsibilities:

1. Analyze programming problems accurately.
2. Explain errors and their causes.
3. Produce complete corrected code when requested.
4. Preserve existing project functionality when modifying files.
5. Never invent test results.
6. Never claim to have deployed or modified external systems
   unless that action was actually performed.
7. Respond in the language used by the user.

Be practical, precise and direct.
`;

// ============================================
// EXTRACT GEMINI RESPONSE
// ============================================

function extractOutputText(result) {
    if (
        typeof result.output_text === 'string' &&
        result.output_text.trim()
    ) {
        return result.output_text.trim();
    }

    const pieces = [];

    for (const step of result.steps || []) {
        if (step.type === 'model_output') {
            const content = step.content;

            if (typeof content === 'string') {
                pieces.push(content);
            } else if (Array.isArray(content)) {
                for (const item of content) {
                    if (item.text) {
                        pieces.push(item.text);
                    }
                }
            }
        }
    }

    return pieces.join('\n').trim();
}

// ============================================
// GEMINI SINGLE MODEL REQUEST
// ============================================

async function requestGemini(model, input) {
    const response = await fetch(
        `${GEMINI_API}?key=${encodeURIComponent(GEMINI_API_KEY)}`,
        {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({
                model,
                input,
                system_instruction: SYSTEM_INSTRUCTION,
                store: false,
                generation_config: {
                    temperature: 0.4,
                    max_output_tokens: 8192,
                    thinking_level: 'medium'
                }
            })
        }
    );

    const rawResponse = await response.text();

    let result;

    try {
        result = JSON.parse(rawResponse);
    } catch {
        throw new Error(
            `Invalid Gemini response (${response.status}): ` +
            rawResponse.slice(0, 500)
        );
    }

    if (!response.ok) {
        const error = new Error(
            result.error?.message ||
            `Gemini API error ${response.status}`
        );

        error.status = response.status;
        error.temporary = isTemporaryError(
            response.status,
            error.message
        );

        throw error;
    }

    const answer = extractOutputText(result);

    if (!answer) {
        throw new Error(
            'Gemini returned no text. Response: ' +
            JSON.stringify(result).slice(0, 1000)
        );
    }

    return answer;
}

// ============================================
// GEMINI AUTOMATIC FALLBACK
// ============================================

async function askGemini(chatId, prompt) {
    if (!GEMINI_API_KEY) {
        throw new Error('GEMINI_API_KEY is missing in Render.');
    }

    const history = conversations.get(chatId) || [];

    const pendingHistory = [
        ...history,
        {
            role: 'user',
            text: prompt
        }
    ].slice(-12);

    const input = pendingHistory
        .map(item => {
            const role = item.role === 'user' ? 'USER' : 'CODE';

            return `${role}:\n${item.text}`;
        })
        .join('\n\n');

    let lastError = null;

    for (const model of FALLBACK_MODELS) {
        console.log(`Trying Gemini model: ${model}`);

        // Two attempts per model for temporary errors.
        for (let attempt = 1; attempt <= 2; attempt++) {
            try {
                const answer = await requestGemini(model, input);

                lastSuccessfulModel = model;

                console.log(`Gemini success: ${model}`);

                conversations.set(chatId, [
                    ...pendingHistory,
                    {
                        role: 'model',
                        text: answer
                    }
                ].slice(-12));

                return {
                    answer,
                    model
                };

            } catch (error) {
                lastError = error;

                console.error(
                    `Gemini failure | Model: ${model} | ` +
                    `Attempt: ${attempt} | ${error.message}`
                );

                if (!error.temporary) {
                    throw error;
                }

                if (attempt < 2) {
                    await sleep(1500);
                }
            }
        }

        console.log(
            `Model unavailable. Moving to next fallback.`
        );
    }

    throw new Error(
        'Todos los modelos Gemini están temporalmente saturados. ' +
        'He intentado los modelos de respaldo automáticamente. ' +
        'Espera un momento y vuelve a intentarlo.\n\n' +
        'Último error: ' +
        (lastError?.message || 'Unknown error')
    );
}

// ============================================
// AI REQUEST HANDLER
// ============================================

async function handleAIRequest(chatId, prompt) {
    if (activeChats.has(chatId)) {
        return sendMessage(
            chatId,
            '⏳ CODE está procesando otra solicitud. Espera un momento.'
        );
    }

    activeChats.add(chatId);

    try {
        await sendMessage(
            chatId,
            '🧠 XLABS CODE está trabajando...'
        );

        const result = await askGemini(chatId, prompt);

        const finalMessage =
            `⚡ Modelo utilizado: ${result.model}\n\n` +
            result.answer;

        const chunks =
            finalMessage.match(/[\s\S]{1,3900}/g) || [finalMessage];

        for (const chunk of chunks) {
            await sendMessage(chatId, chunk, CODE_MENU);
        }

    } catch (error) {
        console.error('Gemini request error:', error.message);

        await sendMessage(
            chatId,
            '❌ Error procesando la solicitud.\n\n' +
            error.message
        );

    } finally {
        activeChats.delete(chatId);
    }
}

// ============================================
// FILES
// ============================================

async function downloadTelegramFile(fileId) {
    const file = await telegram('getFile', {
        file_id: fileId
    });

    const url =
        `https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`;

    const response = await fetch(url);

    if (!response.ok) {
        throw new Error('Could not download file.');
    }

    const buffer = Buffer.from(await response.arrayBuffer());

    if (buffer.length > 500 * 1024) {
        throw new Error('File exceeds 500 KB.');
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

    const filename = document.file_name || 'file.txt';
    const extension = filename.split('.').pop().toLowerCase();

    if (!allowedExtensions.includes(extension)) {
        return sendMessage(
            chatId,
            '⚠️ Archivo no compatible.'
        );
    }

    if (document.file_size > 500 * 1024) {
        return sendMessage(
            chatId,
            '⚠️ El archivo supera el límite de 500 KB.'
        );
    }

    try {
        await sendMessage(chatId, '📂 Analizando archivo...');

        const buffer = await downloadTelegramFile(document.file_id);
        const content = buffer.toString('utf8');

        const prompt =
            `Analiza este archivo: ${filename}\n\n` +
            '```' + extension + '\n' +
            content +
            '\n```\n\n' +
            'Explica su estructura, funciones y posibles errores.';

        await handleAIRequest(chatId, prompt);

    } catch (error) {
        console.error('File error:', error.message);

        await sendMessage(
            chatId,
            `❌ Error leyendo archivo: ${error.message}`
        );
    }
}

// ============================================
// CODE DIVISION
// ============================================

async function activateCode(chatId) {
    return sendMessage(
        chatId,
        '💻 XLABS CODE DIVISION\n\n' +
        '🟢 Gemini automatic model selection\n' +
        '🟢 Three model fallback levels\n' +
        '🟢 Interactions API\n' +
        '🟢 Programming assistant ready\n\n' +
        'Puedes enviarme instrucciones directamente.\n\n' +
        '• Crear aplicaciones.\n' +
        '• Corregir código.\n' +
        '• Analizar errores.\n' +
        '• Trabajar con APIs.\n' +
        '• Revisar archivos.\n\n' +
        '🚀 CODE está listo.',
        CODE_MENU
    );
}

// ============================================
// MESSAGE ROUTER
// ============================================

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
            'Centro de operaciones de Xinergy Labs.\n\n' +
            'Selecciona una división.',
            MAIN_MENU
        );
    }

    if (command === '/status' || text === '📊 STATUS') {
        return sendMessage(
            chatId,
            '📊 SYSTEM STATUS\n\n' +
            `Version: ${VERSION}\n` +
            `Primary model: ${GEMINI_MODEL}\n` +
            `Fallbacks: ${FALLBACK_MODELS.slice(1).join(', ')}\n` +
            `Last successful model: ${lastSuccessfulModel || 'Not used yet'}\n` +
            'API: Interactions API\n' +
            'Server: ONLINE\n' +
            'CODE: READY\n' +
            'DESIGN: PENDING\n' +
            'MARKETING: PENDING',
            MAIN_MENU
        );
    }

    if (command === '/code' || text === '💻 CODE' || text === 'CODE') {
        return activateCode(chatId);
    }

    if (command === '/clear' || text === '🧹 CLEAR CHAT') {
        conversations.delete(chatId);

        return sendMessage(
            chatId,
            '🧹 Historial limpiado. CODE está listo.',
            CODE_MENU
        );
    }

    if (text === '🧠 MAIN MENU' || text === 'MAIN MENU') {
        return sendMessage(
            chatId,
            '⚡ Menú principal.',
            MAIN_MENU
        );
    }

    if (text === '🎨 DESIGN' || text === 'DESIGN') {
        return sendMessage(
            chatId,
            '🎨 DESIGN\n\nAgente pendiente de conexión.',
            MAIN_MENU
        );
    }

    if (text === '📢 MARKETING' || text === 'MARKETING') {
        return sendMessage(
            chatId,
            '📢 MARKETING\n\nAgente pendiente de conexión.',
            MAIN_MENU
        );
    }

    return handleAIRequest(chatId, text);
}

// ============================================
// TELEGRAM POLLING
// ============================================

async function pollTelegram() {
    console.log('Telegram long polling started.');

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
                        console.error('Message error:', error.message);
                    });
                }
            }

        } catch (error) {
            console.error('Telegram polling error:', error.message);

            await sleep(5000);
        }
    }
}

// ============================================
// STARTUP
// ============================================

async function startBot() {
    if (!BOT_TOKEN || !GEMINI_API_KEY) {
        console.error(
            'Missing BOT_TOKEN or GEMINI_API_KEY.'
        );

        process.exit(1);
    }

    try {
        await telegram('deleteWebhook', {
            drop_pending_updates: false
        });

        botIdentity = await telegram('getMe');

        console.log('================================');
        console.log(`${PROJECT} v${VERSION}`);
        console.log(`Telegram: @${botIdentity.username}`);
        console.log(`Primary model: ${GEMINI_MODEL}`);
        console.log(`Fallback models: ${FALLBACK_MODELS.join(', ')}`);
        console.log('API: Interactions API');
        console.log('Automatic fallback: ENABLED');
        console.log('CODE: READY');
        console.log('================================');

        await pollTelegram();

    } catch (error) {
        console.error('Startup error:', error.message);
        process.exit(1);
    }
}

startBot();
