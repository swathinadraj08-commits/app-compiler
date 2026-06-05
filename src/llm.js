/**
 * LLM Client — OpenRouter
 * Uses OpenRouter API (OpenAI-compatible) with free models.
 */

const OpenAI = require('openai');
const path = require('path');

// Force-load .env with override to bypass dotenvx injection
require('dotenv').config({ override: true, path: path.join(__dirname, '../.env') });

let client = null;

function getClient() {
  if (!client) {
    const apiKey = process.env.OPENROUTER_API_KEY;
    if (!apiKey || !apiKey.startsWith('sk-or-v1-')) {
      throw new Error('OPENROUTER_API_KEY missing or invalid. Expected format: sk-or-v1-...');
    }
    client = new OpenAI({
      apiKey,
      baseURL: 'https://openrouter.ai/api/v1',
      defaultHeaders: {
        'HTTP-Referer': 'http://localhost:3001',
        'X-Title': 'AppCompiler',
      },
    });
  }
  return client;
}

function getModel() {
  return process.env.OPENROUTER_MODEL || 'moonshotai/kimi-k2.6:free';
}

// Fallback models if primary hits rate limit
const FALLBACK_MODELS = [
  'moonshotai/kimi-k2.6:free',
  'nvidia/nemotron-3-super-120b-a12b:free',
  'google/gemma-4-31b-it:free',
  'poolside/laguna-m.1:free',
  'nvidia/nemotron-3-nano-30b-a3b:free',
];

const callLog = [];

async function callLLM({ system, user, stage, temperature = 0.2, maxRetries = 3, timeoutMs = 120000 }) {
  const model = getModel();
  let lastError;

  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    const t0 = Date.now();
    const currentModel = attempt === 1 ? model : (FALLBACK_MODELS.find(m => m !== model) || model);
    try {
      const systemWithJson = system +
        '\n\nIMPORTANT: Return ONLY a valid JSON object. No markdown, no code fences, no explanation. Output must start with { and end with }.';

      // Per-call HTTP timeout via AbortSignal
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      let response;
      try {
        response = await getClient().chat.completions.create({
          model: currentModel,
          temperature,
          messages: [
            { role: 'system', content: systemWithJson },
            { role: 'user', content: user },
          ],
        }, { signal: controller.signal });
      } finally {
        clearTimeout(timer);
      }

      const content = response.choices[0].message.content || '';

      callLog.push({
        stage,
        model: currentModel,
        attempt,
        latency_ms: Date.now() - t0,
        prompt_tokens: response.usage?.prompt_tokens,
        completion_tokens: response.usage?.completion_tokens,
        cost_usd: 0, // free model
        success: true,
      });

      return content;
    } catch (err) {
      lastError = err;
      callLog.push({
        stage, model, attempt,
        latency_ms: Date.now() - t0,
        error: err.message,
        success: false,
      });
      if (attempt < maxRetries) await sleep(1000 * attempt);
    }
  }

  throw new Error(`LLM call failed after ${maxRetries} attempts [${stage}]: ${lastError.message}`);
}

function getCallLog() { return callLog; }
function getTotalCost() { return 0; } // free tier
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

module.exports = { callLLM, getCallLog, getTotalCost };
