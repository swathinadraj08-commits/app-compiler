/**
 * Stage 3: Schema Generator
 * Produces four sub-schemas from the system design:
 *   - DB schema (tables, columns, indexes, foreign keys)
 *   - API schema (endpoints, methods, request/response shapes)
 *   - UI schema (pages, components, fields, layout)
 *   - Auth schema (JWT config, guards, role rules)
 */

const { callLLM } = require('../llm');

// ── DB Schema ────────────────────────────────────────────────────────────────

const DB_SYSTEM_PROMPT = `You are a database architect. Generate a complete SQL-compatible DB schema from the app design.
Return ONLY valid JSON (no markdown):
{
  "tables": [
    {
      "name": "string (snake_case, plural)",
      "columns": [
        {
          "name": "string",
          "sql_type": "UUID|VARCHAR(255)|TEXT|INTEGER|BOOLEAN|TIMESTAMP|DECIMAL(10,2)|JSONB",
          "nullable": false,
          "default": null,
          "primary_key": false,
          "unique": false,
          "foreign_key": null
        }
      ],
      "indexes": [{ "columns": ["col"], "unique": false }]
    }
  ],
  "foreign_keys": [
    { "from_table": "string", "from_col": "string", "to_table": "string", "to_col": "string", "on_delete": "CASCADE|SET NULL|RESTRICT" }
  ]
}
Rules:
- Every table must have an 'id' UUID primary key and 'created_at' TIMESTAMP NOT NULL
- Map entity field types to SQL types accurately
- Add foreign keys for all relations
- snake_case table and column names
- Add email index on users table`;

async function generateDBSchema(design) {
  const raw = await callLLM({
    system: DB_SYSTEM_PROMPT,
    user: `App design:\n${JSON.stringify(design, null, 2)}`,
    stage: 'db_schema',
    temperature: 0.1,
  });
  return parseSchema(raw, 'db', ['tables']);
}

// ── API Schema ───────────────────────────────────────────────────────────────

const API_SYSTEM_PROMPT = `You are an API architect. Generate a complete REST API schema from the app design.
Return ONLY valid JSON (no markdown):
{
  "base_path": "/api/v1",
  "endpoints": [
    {
      "path": "/resource",
      "method": "GET|POST|PUT|PATCH|DELETE",
      "summary": "string",
      "auth_required": true|false,
      "roles": ["roles that can call this"],
      "request_body": { "field": "type" },
      "query_params": [{ "name": "string", "type": "string", "required": false }],
      "response": { "field": "type" },
      "premium_required": false,
      "validation": [{ "field": "string", "rule": "required|email|min:n|max:n|enum:a,b" }]
    }
  ],
  "auth_endpoints": [
    { "path": "/auth/login", "method": "POST" },
    { "path": "/auth/register", "method": "POST" },
    { "path": "/auth/logout", "method": "POST" },
    { "path": "/auth/me", "method": "GET" }
  ]
}
Rules:
- Generate CRUD endpoints for every entity
- Auth endpoints must always be included if auth_required
- Role-restrict endpoints per the design's role_permissions
- premium_required=true for any endpoint serving premium features
- Validation rules must cover all required fields`;

async function generateAPISchema(intent, design) {
  const raw = await callLLM({
    system: API_SYSTEM_PROMPT,
    user: `Intent:\n${JSON.stringify(intent, null, 2)}\n\nDesign:\n${JSON.stringify(design, null, 2)}`,
    stage: 'api_schema',
    temperature: 0.1,
  });
  return parseSchema(raw, 'api', ['endpoints', 'auth_endpoints']);
}

// ── UI Schema ────────────────────────────────────────────────────────────────

const UI_SYSTEM_PROMPT = `You are a frontend architect. Generate a UI schema from the app design.
Return ONLY valid JSON (no markdown):
{
  "theme": { "primary_color": "#hex", "style": "modern|minimal|corporate" },
  "layout": "sidebar|topnav|dashboard",
  "pages": [
    {
      "name": "string",
      "route": "/path",
      "title": "string",
      "access": ["roles"],
      "layout": "full|split|centered",
      "components": [
        {
          "type": "DataTable|Form|Chart|KPICard|Modal|Sidebar|Header|LoginForm|RegisterForm",
          "id": "string (kebab-case unique)",
          "props": {},
          "binds_to_api": "/api/v1/endpoint",
          "fields": [
            { "name": "string", "label": "string", "type": "text|email|password|number|select|date|textarea|checkbox", "required": false, "options": [] }
          ]
        }
      ]
    }
  ],
  "navigation": [
    { "label": "string", "route": "/path", "icon": "string", "roles": ["roles"] }
  ]
}
Rules:
- Every page from the design must appear here
- Components must bind to real API endpoints from the API schema
- Navigation items must match pages
- Forms must include all required fields for their entity
- Role-restricted pages must have access set correctly`;

async function generateUISchema(intent, design, apiSchema) {
  const raw = await callLLM({
    system: UI_SYSTEM_PROMPT,
    user: `Intent:\n${JSON.stringify(intent, null, 2)}\n\nDesign:\n${JSON.stringify(design, null, 2)}\n\nAPI Schema:\n${JSON.stringify(apiSchema, null, 2)}`,
    stage: 'ui_schema',
    temperature: 0.2,
  });
  return parseSchema(raw, 'ui', ['pages', 'navigation']);
}

// ── Auth Schema ──────────────────────────────────────────────────────────────

const AUTH_SYSTEM_PROMPT = `You are a security architect. Generate a complete auth and authorization schema.
Return ONLY valid JSON (no markdown):
{
  "strategy": "JWT",
  "token_expiry": "24h",
  "refresh_tokens": true,
  "password_policy": { "min_length": 8, "require_uppercase": true, "require_number": true },
  "roles": ["list of roles"],
  "role_hierarchy": { "admin": ["user"], "user": [] },
  "guards": [
    { "route_pattern": "/api/v1/admin/*", "required_role": "admin" }
  ],
  "oauth_providers": [],
  "rate_limiting": { "login_attempts": 5, "window_minutes": 15 }
}`;

async function generateAuthSchema(intent, design) {
  if (!intent.auth_required) {
    return { strategy: 'none', roles: [], guards: [] };
  }
  const raw = await callLLM({
    system: AUTH_SYSTEM_PROMPT,
    user: `Intent:\n${JSON.stringify(intent, null, 2)}\n\nRole permissions:\n${JSON.stringify(design.role_permissions, null, 2)}`,
    stage: 'auth_schema',
    temperature: 0.1,
  });
  return parseSchema(raw, 'auth', ['roles', 'guards']);
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function parseSchema(raw, name, requiredKeys) {
  let data;
  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    data = JSON.parse(cleaned);
  } catch (e) {
    throw new Error(`Stage3[${name}] JSON parse failed: ${e.message}\nRaw: ${raw.slice(0, 300)}`);
  }

  const repairs = [];
  for (const key of requiredKeys) {
    if (!data[key]) {
      data[key] = [];
      repairs.push(`auto-added empty ${key}`);
    }
  }
  if (repairs.length) data._repaired = repairs;
  return data;
}

module.exports = { generateDBSchema, generateAPISchema, generateUISchema, generateAuthSchema };
