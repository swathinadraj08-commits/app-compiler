/**
 * Stage 1: Intent Extractor
 * Parses natural language into a structured intent object.
 * This is the compiler's "lexer/tokenizer" step.
 */

const { callLLM } = require('../llm');

const INTENT_SCHEMA = {
  app_name: 'string',
  app_type: 'string',
  core_features: 'array',
  entities: 'array',
  roles: 'array',
  auth_required: 'boolean',
  payments_required: 'boolean',
  premium_features: 'array',
  ambiguities: 'array',
  assumptions: 'array',
};

const SYSTEM_PROMPT = `You are a software requirements analyst. Extract structured intent from the user's app description.
Return ONLY valid JSON (no explanation, no markdown) matching this exact schema:
{
  "app_name": "string - infer a short name",
  "app_type": "string (e.g. CRM, e-commerce, dashboard, SaaS)",
  "core_features": ["list of distinct features mentioned or strongly implied"],
  "entities": ["list of data entities e.g. User, Contact, Invoice, Product"],
  "roles": ["list of user roles e.g. admin, user, guest"],
  "auth_required": true|false,
  "payments_required": true|false,
  "premium_features": ["features that are gated behind payment or premium plan"],
  "ambiguities": ["anything unclear or underspecified in the input"],
  "assumptions": ["reasonable assumptions made to fill gaps"]
}
Rules:
- Never hallucinate features not mentioned or strongly inferable
- If something is unclear, add it to ambiguities
- Make reasonable assumptions and document them in assumptions
- core_features must be atomic (one capability per item)
- entities must be singular nouns`;

async function extractIntent(userPrompt) {
  const raw = await callLLM({
    system: SYSTEM_PROMPT,
    user: `User input: "${userPrompt}"`,
    stage: 'intent_extraction',
    temperature: 0.2,
  });

  const parsed = parseAndValidateIntent(raw);
  return parsed;
}

function parseAndValidateIntent(raw) {
  let data;
  try {
    // strip markdown fences if LLM added them anyway
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    data = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Stage1 JSON parse failed: ${e.message}\nRaw: ${raw.slice(0, 300)}`);
  }

  // Validate required fields
  const missing = [];
  for (const [key, type] of Object.entries(INTENT_SCHEMA)) {
    if (data[key] === undefined || data[key] === null) {
      missing.push(key);
    } else if (type === 'array' && !Array.isArray(data[key])) {
      data[key] = [data[key]]; // coerce scalar to array
    } else if (type === 'boolean' && typeof data[key] !== 'boolean') {
      data[key] = Boolean(data[key]);
    }
  }

  if (missing.length > 0) {
    // Auto-repair: fill missing fields with safe defaults
    for (const key of missing) {
      const type = INTENT_SCHEMA[key];
      if (type === 'array') data[key] = [];
      else if (type === 'boolean') data[key] = false;
      else data[key] = '';
    }
    data._repaired = data._repaired || [];
    data._repaired.push(...missing.map(k => `filled missing field: ${k}`));
  }

  return data;
}

module.exports = { extractIntent };
