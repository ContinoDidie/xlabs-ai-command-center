'use strict';

const http = require('http');

// XLABS AI COMMAND CENTER v3.2.0 — CODE + DESIGN
const BOT_TOKEN = process.env.BOT_TOKEN;
const GEMINI_API_KEY = process.env.GEMINI_API_KEY;
const GEMINI_MODEL = process.env.GEMINI_MODEL || 'gemini-4-hydrogen';
const FALLBACK_MODELS = [GEMINI_MODEL, 'gemini-3.8-flash', 'gemini-3.5-flash-lite']
  .filter((m, i, a) => a.indexOf(m) === i);
const PORT = Number(process.env.PORT || 10000);
const PROJECT = 'XLABS AI Command Center';
const VERSION = '3.2.0';
const TELEGRAM_API = `https://api.telegram.org/bot${BOT_TOKEN}`;
const GEMINI_API = 'https://generativelanguage.googleapis.com/v1beta/interactions';

const conversations = new Map();
const activeChats = new Set();
const activeDivisions = new Map();
let telegramOffset = 0;
let botIdentity = null;
let lastSuccessfulModel = null;

const MAIN_MENU = [
  [{ text: '💻 CODE' }, { text: '🎨 DESIGN' }],
  [{ text: '📢 MARKETING' }, { text: '📊 STATUS' }]
];
const CODE_MENU = [
  [{ text: '💻 CODE' }, { text: '🎨 DESIGN' }],
  [{ text: '🧠 MAIN MENU' }, { text: '🧹 CLEAR CHAT' }],
  [{ text: '📊 STATUS' }]
];
const DESIGN_MENU = [
  [{ text: '🎨 DESIGN' }, { text: '💻 CODE' }],
  [{ text: '🧠 MAIN MENU' }, { text: '🧹 CLEAR CHAT' }],
  [{ text: '📊 STATUS' }]
];

const CODE_SYSTEM_INSTRUCTION = `
You are CODE, the programming and software engineering division of XLABS AI Command Center.
Expert in JavaScript, Node.js, Python, React, HTML/CSS, APIs, Telegram bots, databases,
Firebase, Supabase, GitHub, Render, debugging and software architecture.
Analyze accurately; explain causes; provide complete corrected code when requested;
preserve existing functionality; never invent test results or claim deployment/modification
unless actually performed. Respond in the user's language. Be practical and precise.
`;

const DESIGN_SYSTEM_INSTRUCTION = `
You are DESIGN, the visual identity, creative direction and product experience division
of XLABS AI Command Center. Expertise: brand identity, art direction, UI/UX, design systems,
color palettes, typography, image-generation prompt engineering, composition, lighting,
materials, responsive interfaces, accessibility, fitness, streetwear, gaming, Web3 and tech.
Respect supplied logos, palettes and brand rules. Never invent official assets or user approvals.
For image prompts specify subject, action, framing, composition, environment, lighting,
materials, palette, style, aspect ratio and useful exclusions. For UI/UX describe hierarchy,
layout, states, interactions, responsive behavior and accessibility. Provide complete code
when requested. Distinguish confirmed requirements from creative recommendations.
Do not claim to generate/attach images unless an image API is actually connected and returns one.
Never claim files were edited or deployed unless that action happened. Do not expose private
owner projects/data to public customers. Respond in the user's language, normally Spanish.
Be practical: deliver usable prompts/specifications, not vague inspiration.
`;

const server = http.createServer((req, res) => {
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Access-Control-Allow-Origin', '*');
  if (req.url === '/' || req.url === '/health') {
    res.writeHead(200);
    return res.end(JSON.stringify({
      status: 'online', project: PROJECT, version: VERSION,
      primary_model: GEMINI_MODEL, fallback_models: FALLBACK_MODELS,
      last_successful_model: lastSuccessfulModel, api: 'Interactions API',
      code: 'READY', design: 'READY', marketing: 'PENDING',
      commander: 'READY', bot: botIdentity?.username || 'STARTING'
    }));
  }
  res.writeHead(404);
  res.end(JSON.stringify({ status: 'error', message: 'Not found' }));
});
server.listen(PORT, () => console.log(`${PROJECT} v${VERSION} listening on ${PORT}`));

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
const historyKey = (chatId, division) => `${chatId}:${division}`;
const getDivision = chatId => activeDivisions.get(String(chatId)) || 'CODE';
const setDivision = (chatId, division) => {
  if (division === 'CODE' || division === 'DESIGN') activeDivisions.set(String(chatId), division);
};
function isTemporaryError(status, message) {
  const t = String(message || '').toLowerCase();
  return [429, 502, 503, 504].includes(status) ||
    ['high demand', 'overloaded', 'temporarily unavailable', 'try again later', 'resource exhausted']
      .some(s => t.includes(s));
}

async function telegram(method, data = {}) {
  const response = await fetch(`${TELEGRAM_API}/${method}`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.description || `Telegram error: ${method}`);
  return result.result;
}
async function sendMessage(chatId, message, keyboard = null) {
  const payload = { chat_id: chatId, text: String(message).slice(0, 4000) };
  if (keyboard) payload.reply_markup = { keyboard, resize_keyboard: true, is_persistent: true };
  return telegram('sendMessage', payload);
}

function extractOutputText(result) {
  if (typeof result.output_text === 'string' && result.output_text.trim()) return result.output_text.trim();
  const pieces = [];
  for (const step of result.steps || []) {
    if (step.type !== 'model_output') continue;
    if (typeof step.content === 'string') pieces.push(step.content);
    else if (Array.isArray(step.content)) {
      for (const item of step.content) if (item.text) pieces.push(item.text);
    }
  }
  return pieces.join('\n').trim();
}

async function requestGemini(model, input, division) {
  const system_instruction = division === 'DESIGN'
    ? DESIGN_SYSTEM_INSTRUCTION : CODE_SYSTEM_INSTRUCTION;
  const response = await fetch(`${GEMINI_API}?key=${encodeURIComponent(GEMINI_API_KEY)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model, input, system_instruction, store: false,
      generation_config: {
        temperature: division === 'DESIGN' ? 0.75 : 0.4,
        max_output_tokens: 8192, thinking_level: 'medium'
      }
    })
  });
  const raw = await response.text();
  let result;
  try { result = JSON.parse(raw); }
  catch { throw new Error(`Invalid Gemini response (${response.status}): ${raw.slice(0, 500)}`); }
  if (!response.ok) {
    const error = new Error(result.error?.message || `Gemini API error ${response.status}`);
    error.status = response.status;
    error.temporary = isTemporaryError(response.status, error.message);
    throw error;
  }
  const answer = extractOutputText(result);
  if (!answer) throw new Error('Gemini returned no text: ' + JSON.stringify(result).slice(0, 1000));
  return answer;
}

async function askGemini(chatId, prompt, division = 'CODE') {
  if (!GEMINI_API_KEY) throw new Error('GEMINI_API_KEY is missing in Render.');
  const key = historyKey(chatId, division);
  const history = conversations.get(key) || [];
  const pending = [...history, { role: 'user', text: prompt }].slice(-12);
  const role = division === 'DESIGN' ? 'DESIGN' : 'CODE';
  const input = pending.map(item => `${item.role === 'user' ? 'USER' : role}:\n${item.text}`).join('\n\n');
  let lastError = null;

  for (const model of FALLBACK_MODELS) {
    console.log(`Trying Gemini model: ${model} | ${division}`);
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const answer = await requestGemini(model, input, division);
        lastSuccessfulModel = model;
        conversations.set(key, [...pending, { role: 'model', text: answer }].slice(-12));
        console.log(`Gemini success: ${model} | ${division}`);
        return { answer, model };
      } catch (error) {
        lastError = error;
        console.error(`Gemini failure | ${division} | ${model} | ${attempt} | ${error.message}`);
        if (!error.temporary) throw error;
        if (attempt < 2) await sleep(1500);
      }
    }
  }
  throw new Error('Todos los modelos Gemini están temporalmente saturados. Inténtalo de nuevo.\n\nÚltimo error: ' +
    (lastError?.message || 'Unknown error'));
}

async function handleAIRequest(chatId, prompt, division = 'CODE') {
  const lock = historyKey(chatId, division);
  if (activeChats.has(lock)) {
    return sendMessage(chatId, `⏳ ${division} está procesando otra solicitud. Espera un momento.`);
  }
  activeChats.add(lock);
  try {
    await sendMessage(chatId, division === 'DESIGN'
      ? '🎨 XLABS DESIGN está desarrollando tu propuesta creativa...'
      : '🧠 XLABS CODE está trabajando...');
    const result = await askGemini(chatId, prompt, division);
    const message = `⚡ Modelo utilizado: ${result.model}\n\n${result.answer}`;
    const chunks = message.match(/[\s\S]{1,3900}/g) || [message];
    const keyboard = division === 'DESIGN' ? DESIGN_MENU : CODE_MENU;
    for (const chunk of chunks) await sendMessage(chatId, chunk, keyboard);
  } catch (error) {
    console.error(`${division} request error:`, error.message);
    await sendMessage(chatId, `❌ Error procesando ${division}.\n\n${error.message}`,
      division === 'DESIGN' ? DESIGN_MENU : CODE_MENU);
  } finally {
    activeChats.delete(lock);
  }
}

async function downloadTelegramFile(fileId) {
  const file = await telegram('getFile', { file_id: fileId });
  const response = await fetch(`https://api.telegram.org/file/bot${BOT_TOKEN}/${file.file_path}`);
  if (!response.ok) throw new Error('Could not download file.');
  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length > 500 * 1024) throw new Error('File exceeds 500 KB.');
  return buffer;
}
async function processDocument(message) {
  const chatId = message.chat.id, document = message.document;
  const allowed = ['js','jsx','ts','tsx','py','html','css','json','md','txt','xml','yaml',
    'yml','sql','sh','php','java','cpp','c','h','go','rs','vue','svelte'];
  const filename = document.file_name || 'file.txt';
  const ext = filename.split('.').pop().toLowerCase();
  if (!allowed.includes(ext)) return sendMessage(chatId, '⚠️ Archivo no compatible.');
  if (document.file_size > 500 * 1024) return sendMessage(chatId, '⚠️ El archivo supera 500 KB.');
  try {
    await sendMessage(chatId, '📂 Analizando archivo...');
    const content = (await downloadTelegramFile(document.file_id)).toString('utf8');
    await handleAIRequest(chatId,
      `Analiza este archivo: ${filename}\n\n\`\`\`${ext}\n${content}\n\`\`\`\n\nExplica estructura, funciones y posibles errores.`,
      'CODE');
  } catch (error) {
    console.error('File error:', error.message);
    await sendMessage(chatId, `❌ Error leyendo archivo: ${error.message}`);
  }
}

async function activateCode(chatId) {
  setDivision(chatId, 'CODE');
  return sendMessage(chatId,
    '💻 XLABS CODE DIVISION\n\n🟢 Gemini y fallback automático\n🟢 Interactions API\n' +
    '🟢 Historial independiente de DESIGN\n\nPuedes enviarme instrucciones:\n' +
    '• Crear aplicaciones.\n• Corregir código.\n• Analizar errores.\n• Trabajar con APIs.\n• Revisar archivos.\n\n🚀 CODE está listo.',
    CODE_MENU);
}
async function activateDesign(chatId) {
  setDivision(chatId, 'DESIGN');
  return sendMessage(chatId,
    '🎨 XLABS DESIGN DIVISION\n\n🟢 Gemini conectado\n🟢 Instrucciones creativas propias\n' +
    '🟢 Historial separado de CODE\n🟢 Identidad visual y dirección de arte\n' +
    '🟢 UI/UX y diseño de interfaces\n🟢 Ingeniería de prompts visuales\n\n' +
    'Puedes pedirme conceptos, prompts profesionales, paletas, mockups, interfaces y revisiones.\n\n' +
    'Nota: esta división crea conceptos y prompts; la generación de imágenes requiere integrar un proveedor de imágenes.',
    DESIGN_MENU);
}

async function handleMessage(message) {
  if (!message || !message.chat) return;
  const chatId = message.chat.id, text = (message.text || '').trim();
  if (message.document) return processDocument(message);
  if (!text) return;
  const command = text.split(' ')[0].toLowerCase();

  if (command === '/start' || command === '/help') {
    conversations.delete(historyKey(chatId, 'CODE'));
    conversations.delete(historyKey(chatId, 'DESIGN'));
    setDivision(chatId, 'CODE');
    return sendMessage(chatId, '⚡ XLABS AI COMMAND CENTER\n\nCentro de operaciones de Xinergy Labs.\n\nSelecciona una división.', MAIN_MENU);
  }
  if (command === '/status' || text === '📊 STATUS') {
    return sendMessage(chatId,
      `📊 SYSTEM STATUS\n\nVersion: ${VERSION}\nPrimary model: ${GEMINI_MODEL}\n` +
      `Fallbacks: ${FALLBACK_MODELS.slice(1).join(', ')}\n` +
      `Last successful model: ${lastSuccessfulModel || 'Not used yet'}\n` +
      'API: Interactions API\nServer: ONLINE\nCODE: READY\nDESIGN: READY\nMARKETING: PENDING',
      MAIN_MENU);
  }
  if (command === '/code' || text === '💻 CODE' || text === 'CODE') return activateCode(chatId);
  if (command === '/design' || text === '🎨 DESIGN' || text === 'DESIGN') return activateDesign(chatId);

  if (command === '/clear' || text === '🧹 CLEAR CHAT') {
    const division = getDivision(chatId);
    conversations.delete(historyKey(chatId, division));
    return sendMessage(chatId, `🧹 Historial de ${division} limpiado.`,
      division === 'DESIGN' ? DESIGN_MENU : CODE_MENU);
  }
  if (text === '🧠 MAIN MENU' || text === 'MAIN MENU') {
    setDivision(chatId, 'CODE');
    return sendMessage(chatId, '⚡ Menú principal. Selecciona una división.', MAIN_MENU);
  }
  if (text === '📢 MARKETING' || text === 'MARKETING') {
    return sendMessage(chatId, '📢 MARKETING\n\nAgente pendiente de conexión.', MAIN_MENU);
  }
  return handleAIRequest(chatId, text, getDivision(chatId));
}

async function pollTelegram() {
  console.log('Telegram long polling started.');
  while (true) {
    try {
      const updates = await telegram('getUpdates', {
        offset: telegramOffset, timeout: 30, allowed_updates: ['message']
      });
      for (const update of updates) {
        telegramOffset = update.update_id + 1;
        if (update.message) handleMessage(update.message).catch(error =>
          console.error('Message error:', error.message));
      }
    } catch (error) {
      console.error('Telegram polling error:', error.message);
      await sleep(5000);
    }
  }
}

async function startBot() {
  if (!BOT_TOKEN || !GEMINI_API_KEY) {
    console.error('Missing BOT_TOKEN or GEMINI_API_KEY.');
    process.exit(1);
  }
  try {
    await telegram('deleteWebhook', { drop_pending_updates: false });
    botIdentity = await telegram('getMe');
    console.log('================================');
    console.log(`${PROJECT} v${VERSION}`);
    console.log(`Telegram: @${botIdentity.username}`);
    console.log(`Primary model: ${GEMINI_MODEL}`);
    console.log(`Fallback models: ${FALLBACK_MODELS.join(', ')}`);
    console.log('API: Interactions API | Automatic fallback: ENABLED');
    console.log('CODE: READY | DESIGN: READY');
    console.log('================================');
    await pollTelegram();
  } catch (error) {
    console.error('Startup error:', error.message);
    process.exit(1);
  }
}
startBot();
