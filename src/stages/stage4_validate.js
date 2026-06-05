/**
 * Stage 4: Validation + Repair Engine
 * This is the CORE of the compiler.
 * Detects and repairs cross-layer inconsistencies:
 *   - API fields must match DB columns
 *   - UI fields must map to API endpoints
 *   - Role permissions must match auth guards
 *   - Premium gates must reference real pages/endpoints
 *   - No orphaned relations
 */

const { callLLM } = require('../llm');

// ── Main Validator ───────────────────────────────────────────────────────────

async function validateAndRepair(bundle) {
  const { intent, design, dbSchema, apiSchema, uiSchema, authSchema } = bundle;
  const issues = [];
  const repairs = [];

  // ── 1. DB ↔ Design entity alignment ────────────────────────────────────────
  const dbTableNames = new Set((dbSchema.tables || []).map(t => t.name));
  for (const entity of design.entities || []) {
    const expectedTable = toSnakePlural(entity.name);
    if (!dbTableNames.has(expectedTable)) {
      issues.push({ layer: 'db', severity: 'error', msg: `Missing table for entity: ${entity.name} (expected: ${expectedTable})` });
      // Repair: synthesize the table
      dbSchema.tables.push(synthesizeTable(entity));
      repairs.push(`synthesized DB table '${expectedTable}' for entity '${entity.name}'`);
    }
  }

  // ── 2. API ↔ DB field alignment ─────────────────────────────────────────────
  const dbColumnIndex = buildDBColumnIndex(dbSchema);
  for (const endpoint of apiSchema.endpoints || []) {
    if (endpoint.request_body) {
      for (const field of Object.keys(endpoint.request_body)) {
        const clean = field.replace(/[_]?id$/, '').toLowerCase();
        // check if field maps to any DB table column
        const exists = Object.values(dbColumnIndex).some(cols => cols.has(field) || cols.has(clean));
        if (!exists && !['password', 'token', 'confirm_password'].includes(field)) {
          issues.push({ layer: 'api→db', severity: 'warning', msg: `API field '${field}' in ${endpoint.method} ${endpoint.path} has no matching DB column` });
          // soft repair: document the issue
          endpoint._unknown_fields = endpoint._unknown_fields || [];
          endpoint._unknown_fields.push(field);
          repairs.push(`flagged unknown API field '${field}' in ${endpoint.path}`);
        }
      }
    }
  }

  // ── 3. UI ↔ API binding alignment ───────────────────────────────────────────
  const apiEndpointPaths = new Set([
    ...(apiSchema.endpoints || []).map(e => e.path),
    ...(apiSchema.auth_endpoints || []).map(e => e.path),
  ]);

  for (const page of uiSchema.pages || []) {
    for (const component of page.components || []) {
      if (component.binds_to_api && !apiEndpointPaths.has(component.binds_to_api)) {
        issues.push({
          layer: 'ui→api', severity: 'warning',
          msg: `Component '${component.id}' on page '${page.name}' binds to non-existent API: ${component.binds_to_api}`,
        });
        // Repair: find closest matching endpoint
        const closest = findClosestEndpoint([...apiEndpointPaths], component.binds_to_api);
        if (closest) {
          component.binds_to_api = closest;
          repairs.push(`re-bound component '${component.id}' to closest API '${closest}'`);
        }
      }
    }
  }

  // ── 4. Role consistency ──────────────────────────────────────────────────────
  const definedRoles = new Set(intent.roles || []);
  for (const guard of authSchema.guards || []) {
    if (guard.required_role && !definedRoles.has(guard.required_role)) {
      issues.push({ layer: 'auth', severity: 'error', msg: `Guard references undefined role: ${guard.required_role}` });
      // Repair: remove invalid guard
      const idx = authSchema.guards.indexOf(guard);
      authSchema.guards.splice(idx, 1);
      repairs.push(`removed guard with undefined role '${guard.required_role}'`);
    }
  }

  // ── 5. Premium gates alignment ───────────────────────────────────────────────
  if (intent.payments_required) {
    const allRoutes = new Set((uiSchema.pages || []).map(p => p.route));
    const allEndpoints = new Set((apiSchema.endpoints || []).map(e => e.path));
    for (const gate of design.premium_gates || []) {
      const target = gate.gate_target;
      const valid = allRoutes.has(target) || allEndpoints.has(target) || target?.startsWith('/');
      if (!valid) {
        issues.push({ layer: 'premium', severity: 'warning', msg: `Premium gate target '${target}' not found in pages or endpoints` });
        repairs.push(`flagged unresolved premium gate for: ${target}`);
      }
    }
  }

  // ── 6. Navigation ↔ Pages alignment ─────────────────────────────────────────
  const pageRoutes = new Set((uiSchema.pages || []).map(p => p.route));
  const navItems = uiSchema.navigation || [];
  const orphanedNav = navItems.filter(n => !pageRoutes.has(n.route));
  if (orphanedNav.length > 0) {
    for (const n of orphanedNav) {
      issues.push({ layer: 'ui', severity: 'warning', msg: `Nav item '${n.label}' points to unknown route: ${n.route}` });
    }
    uiSchema.navigation = navItems.filter(n => pageRoutes.has(n.route));
    repairs.push(`removed ${orphanedNav.length} orphaned nav items`);
  }

  // ── 7. Missing auth endpoints when auth required ─────────────────────────────
  if (intent.auth_required) {
    const authPaths = new Set((apiSchema.auth_endpoints || []).map(e => e.path));
    const required = ['/auth/login', '/auth/register', '/auth/me'];
    for (const path of required) {
      if (!authPaths.has(path)) {
        issues.push({ layer: 'api', severity: 'error', msg: `Missing required auth endpoint: ${path}` });
        apiSchema.auth_endpoints = apiSchema.auth_endpoints || [];
        apiSchema.auth_endpoints.push({ path, method: path === '/auth/me' ? 'GET' : 'POST' });
        repairs.push(`auto-added missing auth endpoint: ${path}`);
      }
    }
  }

  return {
    valid: issues.filter(i => i.severity === 'error').length === 0,
    issues,
    repairs,
    bundle,
  };
}

// ── LLM-Assisted Repair for Complex Issues ───────────────────────────────────

async function llmRepair(bundle, issues) {
  if (issues.filter(i => i.severity === 'error').length === 0) return bundle;

  const REPAIR_PROMPT = `You are a schema repair engine. Given a validation report and app schema bundle, fix ALL error-severity issues.
Return ONLY the repaired bundle as valid JSON (no markdown). Keep the same top-level structure:
{ "intent", "design", "dbSchema", "apiSchema", "uiSchema", "authSchema" }`;

  const raw = await Promise.race([
    callLLM({
      system: REPAIR_PROMPT,
      user: `Issues:\n${JSON.stringify(issues.filter(i => i.severity === 'error'), null, 2)}\n\nBundle:\n${JSON.stringify(bundle, null, 2)}`,
      stage: 'llm_repair',
      temperature: 0.1,
      maxRetries: 1,
      timeoutMs: 25000,
    }),
    new Promise((_, reject) => setTimeout(() => reject(new Error('REPAIR_TIMEOUT')), 30000)),
  ]);

  try {
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    return JSON.parse(cleaned);
  } catch {
    return bundle; // fallback: return original if LLM repair also fails
  }
}

// ── Helpers ──────────────────────────────────────────────────────────────────

function toSnakePlural(name) {
  // PascalCase → snake_case → plural
  return name
    .replace(/([A-Z])/g, (m, c, i) => (i > 0 ? '_' : '') + c.toLowerCase())
    .replace(/y$/, 'ie') + 's';
}

function buildDBColumnIndex(dbSchema) {
  const index = {};
  for (const table of dbSchema.tables || []) {
    index[table.name] = new Set((table.columns || []).map(c => c.name));
  }
  return index;
}

function synthesizeTable(entity) {
  const typeMap = { string: 'VARCHAR(255)', number: 'INTEGER', boolean: 'BOOLEAN', date: 'TIMESTAMP', text: 'TEXT', uuid: 'UUID', enum: 'VARCHAR(100)', json: 'JSONB' };
  return {
    name: toSnakePlural(entity.name),
    columns: (entity.fields || []).map(f => ({
      name: f.name,
      sql_type: typeMap[f.type] || 'VARCHAR(255)',
      nullable: !f.required,
      primary_key: f.name === 'id',
      unique: f.unique || false,
      default: f.name === 'created_at' ? 'NOW()' : null,
      foreign_key: null,
    })),
    indexes: entity.fields?.filter(f => f.unique).map(f => ({ columns: [f.name], unique: true })) || [],
    _synthesized: true,
  };
}

function findClosestEndpoint(paths, target) {
  // Simple: find path with most matching segments
  const targetParts = target.split('/').filter(Boolean);
  let best = null, bestScore = 0;
  for (const p of paths) {
    const parts = p.split('/').filter(Boolean);
    const score = parts.filter((seg, i) => seg === targetParts[i]).length;
    if (score > bestScore) { bestScore = score; best = p; }
  }
  return best;
}

module.exports = { validateAndRepair, llmRepair };
