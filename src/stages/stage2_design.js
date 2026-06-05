/**
 * Stage 2: System Designer
 * Takes structured intent and produces an app architecture:
 * entity relationships, page flows, role permissions, API surface.
 * This is the compiler's "parser/AST builder" step.
 */

const { callLLM } = require('../llm');

const SYSTEM_PROMPT = `You are a senior software architect. Given a structured app intent, design the application architecture.
Return ONLY valid JSON (no explanation, no markdown) matching this exact schema:
{
  "entities": [
    {
      "name": "string",
      "fields": [
        { "name": "string", "type": "string (string|number|boolean|date|enum|uuid|text|json)", "required": true|false, "unique": false, "enum_values": [] }
      ],
      "relations": [
        { "type": "hasMany|belongsTo|manyToMany", "target": "EntityName", "through": "optional join table" }
      ]
    }
  ],
  "pages": [
    {
      "name": "string",
      "route": "/path",
      "access": ["roles that can access"],
      "components": ["list of UI component types on this page"],
      "actions": ["actions user can perform"]
    }
  ],
  "flows": [
    { "name": "string", "steps": ["step1", "step2"] }
  ],
  "role_permissions": {
    "role_name": {
      "can_read": ["Entity"],
      "can_write": ["Entity"],
      "can_delete": ["Entity"],
      "can_access_pages": ["/route"]
    }
  },
  "premium_gates": [
    { "feature": "string", "gate_type": "page|api|component", "gate_target": "string" }
  ]
}
Rules:
- Every entity must have an 'id' field of type 'uuid' and created_at of type 'date'
- Every app with auth must have a 'User' entity
- Role permissions must be exhaustive — cover every role from intent
- Pages must map to all core_features in intent
- premium_gates must reference actual pages or entities`;

async function designSystem(intent) {
  const raw = await callLLM({
    system: SYSTEM_PROMPT,
    user: `App intent:\n${JSON.stringify(intent, null, 2)}`,
    stage: 'system_design',
    temperature: 0.2,
  });

  return parseAndValidateDesign(raw, intent);
}

function parseAndValidateDesign(raw, intent) {
  let data;
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    data = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Stage2 JSON parse failed: ${e.message}\nRaw: ${raw.slice(0, 300)}`);
  }

  const repairs = [];

  // Ensure required top-level keys
  if (!Array.isArray(data.entities)) { data.entities = []; repairs.push('added empty entities array'); }
  if (!Array.isArray(data.pages)) { data.pages = []; repairs.push('added empty pages array'); }
  if (!Array.isArray(data.flows)) { data.flows = []; repairs.push('added empty flows array'); }
  if (!data.role_permissions) { data.role_permissions = {}; repairs.push('added empty role_permissions'); }
  if (!Array.isArray(data.premium_gates)) { data.premium_gates = []; repairs.push('added empty premium_gates'); }

  // Ensure User entity exists if auth required
  if (intent.auth_required) {
    const hasUser = data.entities.some(e => e.name === 'User');
    if (!hasUser) {
      data.entities.unshift({
        name: 'User',
        fields: [
          { name: 'id', type: 'uuid', required: true, unique: true },
          { name: 'email', type: 'string', required: true, unique: true },
          { name: 'password_hash', type: 'string', required: true, unique: false },
          { name: 'role', type: 'enum', required: true, unique: false, enum_values: intent.roles },
          { name: 'created_at', type: 'date', required: true, unique: false },
        ],
        relations: [],
      });
      repairs.push('auto-added User entity for auth');
    }
  }

  // Ensure all entities have id + created_at
  data.entities = data.entities.map(entity => {
    const fields = entity.fields || [];
    if (!fields.find(f => f.name === 'id')) {
      fields.unshift({ name: 'id', type: 'uuid', required: true, unique: true });
      repairs.push(`added id field to ${entity.name}`);
    }
    if (!fields.find(f => f.name === 'created_at')) {
      fields.push({ name: 'created_at', type: 'date', required: true, unique: false });
      repairs.push(`added created_at to ${entity.name}`);
    }
    return { ...entity, fields, relations: entity.relations || [] };
  });

  // Ensure all roles have permissions
  for (const role of intent.roles) {
    if (!data.role_permissions[role]) {
      data.role_permissions[role] = {
        can_read: data.entities.map(e => e.name),
        can_write: [],
        can_delete: [],
        can_access_pages: data.pages.map(p => p.route),
      };
      repairs.push(`auto-generated permissions for role: ${role}`);
    }
  }

  if (repairs.length > 0) {
    data._repaired = data._repaired || [];
    data._repaired.push(...repairs);
  }

  return data;
}

module.exports = { designSystem };
