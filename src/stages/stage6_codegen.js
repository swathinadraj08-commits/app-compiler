/**
 * Stage 6: Full Code Generator
 * Generates REAL, RUNNABLE code using micro-prompts (one LLM call per unit).
 */

const { callLLM } = require('../llm');

async function runStage6(bundle, onProgress) {
  onProgress = onProgress || function() {};
  const code = {};

  const emit = (msg) => onProgress({ stage: 6, status: 'running', message: msg });

  // ── Auth system ────────────────────────────────────────────────────────────
  emit('Generating auth middleware...');
  code['backend/src/middleware/auth.js'] = await generateAuthMiddleware(bundle);

  emit('Generating auth routes...');
  code['backend/src/routes/auth.js'] = await generateAuthRoutes(bundle);

  // ── Entity routes (sequential to avoid rate limits) ──────────────────────
  const entities = bundle.design ? bundle.design.entities || [] : [];
  for (const entity of entities) {
    emit('Generating route: ' + entity.name);
    const endpoints = (bundle.apiSchema ? bundle.apiSchema.endpoints || [] : [])
      .filter(ep => ep.path && ep.path.toLowerCase().includes(entity.name.toLowerCase()));
    const routeCode = await generateEntityRoute(entity, endpoints);
    code['backend/src/routes/' + entity.name.toLowerCase() + '.js'] = routeCode;
  }

  // ── React pages (sequential) ───────────────────────────────────────────────
  const pages = bundle.design ? bundle.design.pages || [] : [];
  for (const page of pages) {
    emit('Generating page: ' + page.name);
    const pageCode = await generateReactPage(page, bundle);
    const safeName = page.name.replace(/\s+/g, '').replace(/\//g, '');
    code['frontend/src/pages/' + safeName + '.jsx'] = pageCode;
  }

  // ── Rule-based deterministic files ────────────────────────────────────────
  emit('Generating server entry...');
  code['backend/src/index.js'] = generateServerEntry(bundle);
  code['backend/src/db.js'] = generatePrismaClient();
  code['backend/package.json'] = generateBackendPackageJson(bundle);
  code['backend/prisma/schema.prisma'] = (bundle.runtime && bundle.runtime.prisma_schema) ? bundle.runtime.prisma_schema : generateFallbackPrisma(bundle);
  code['backend/.env.example'] = generateEnvExample(bundle);
  code['frontend/src/App.jsx'] = generateAppRouter(bundle);
  code['frontend/src/index.css'] = generateIndexCss();
  code['frontend/index.html'] = generateIndexHtml((bundle.intent && bundle.intent.app_name) ? bundle.intent.app_name : 'App');
  code['frontend/vite.config.js'] = generateViteConfig();
  code['frontend/package.json'] = generateFrontendPackageJson(bundle);
  code['docker-compose.yml'] = generateDockerCompose(bundle);
  code['README.md'] = generateReadme(bundle);

  onProgress({ stage: 6, status: 'done', message: 'Code generation complete', filesCount: Object.keys(code).length });
  return code;
}

// ── Auth Middleware (LLM) ─────────────────────────────────────────────────────

async function generateAuthMiddleware(bundle) {
  try {
    const raw = await callLLMWithTimeout({
      system: 'You are a Node.js backend engineer. Return only valid JavaScript code. No markdown, no backticks, no explanation.',
      user: [
        'Generate a complete Express auth middleware file with these exports:',
        '- authenticate: extracts Bearer token from Authorization header, verifies with jwt.verify(token, process.env.JWT_SECRET), sets req.user, calls next() or returns 401',
        '- authorize(...roles): returns middleware checking req.user.role is in roles array, returns 403 if not allowed',
        'Use: const jwt = require("jsonwebtoken");',
        'Wrap everything in try/catch.',
        'End with: module.exports = { authenticate, authorize };',
      ].join('\n'),
      stage: 'codegen_auth_middleware',
      temperature: 0.1,
    });
    return cleanCode(raw);
  } catch {
    return templateAuthMiddleware();
  }
}

// ── Auth Routes (LLM) ─────────────────────────────────────────────────────────

async function generateAuthRoutes(bundle) {
  try {
    const raw = await callLLMWithTimeout({
      system: 'You are a Node.js backend engineer. Return only valid JavaScript code. No markdown, no backticks, no explanation.',
      user: [
        'Generate a complete Express auth router with:',
        '- POST /register: validate email+password, bcrypt.hash password, prisma.user.create, return { token, user }',
        '- POST /login: prisma.user.findUnique by email, bcrypt.compare, jwt.sign with JWT_SECRET, return { token }',
        '- GET /me: authenticate middleware, return req.user',
        'Imports: const { Router } = require("express"); const bcrypt = require("bcryptjs"); const jwt = require("jsonwebtoken"); const prisma = require("../db"); const { authenticate } = require("../middleware/auth");',
        'All routes in try/catch. End with: module.exports = router;',
      ].join('\n'),
      stage: 'codegen_auth_routes',
      temperature: 0.1,
    });
    return cleanCode(raw);
  } catch {
    return templateAuthRoutes();
  }
}

// ── Entity Route (LLM) ────────────────────────────────────────────────────────

async function generateEntityRoute(entity, endpoints) {
  const entityLower = entity.name.toLowerCase();
  const fields = (entity.fields || []).filter(f => f.name !== 'id' && f.name !== 'created_at').map(f => f.name);
  try {
    const raw = await callLLMWithTimeout({
      system: 'You are a Node.js backend engineer. Return only valid JavaScript code. No markdown, no backticks, no explanation.',
      user: [
        'Generate a complete Express CRUD router for the ' + entity.name + ' entity.',
        'Required fields: ' + fields.join(', '),
        'Implement: GET / (findMany), GET /:id (findUnique), POST / (create), PUT /:id (update), DELETE /:id (delete)',
        'Imports: const { Router } = require("express"); const router = Router(); const prisma = require("../db"); const { authenticate, authorize } = require("../middleware/auth");',
        'Use prisma.' + entityLower + '.findMany/findUnique/create/update/delete',
        'Apply authenticate to all routes. Apply authorize("admin") to POST, PUT, DELETE.',
        'Validate required fields in POST/PUT, return 400 if missing.',
        'All routes in try/catch returning res.status(500).json({ error: err.message }).',
        'End with: module.exports = router;',
      ].join('\n'),
      stage: 'codegen_route_' + entity.name,
      temperature: 0.1,
    });
    return cleanCode(raw);
  } catch {
    return templateEntityRoute(entity, entityLower, fields);
  }
}

// ── React Page (LLM) ──────────────────────────────────────────────────────────

async function generateReactPage(page, bundle) {
  const safeName = page.name.replace(/\s+/g, '').replace(/\//g, '');
  const isLogin = page.route === '/login' || safeName.toLowerCase().includes('login');
  try {
    const raw = await callLLMWithTimeout({
      system: 'You are a React frontend engineer. Return only valid JSX/JavaScript. No markdown, no backticks, no explanation.',
      user: [
        'Generate a complete React functional component for the ' + safeName + ' page.',
        'Route: ' + page.route + ' | Roles: ' + JSON.stringify(page.access || []),
        isLogin ? 'This is a login page. Include a form with email/password fields.' : '',
        'Use hooks: import { useState, useEffect } from "react";',
        'import { useNavigate } from "react-router-dom";',
        'Fetch data in useEffect with Authorization: Bearer ${localStorage.getItem("token")} header.',
        'Show loading state. Show error message in red if fetch fails.',
        'Form submissions use handleSubmit with e.preventDefault().',
        isLogin ? 'On successful login, save token to localStorage and navigate("/dashboard") or first page.' : '',
        'Export as: export default function ' + safeName + '()',
      ].filter(Boolean).join('\n'),
      stage: 'codegen_page_' + safeName,
      temperature: 0.2,
    });
    return cleanCode(raw);
  } catch {
    return templateReactPage(safeName, page, isLogin);
  }
}

// ── Rule-Based Generators ─────────────────────────────────────────────────────

function generateServerEntry(bundle) {
  const entities = bundle.design ? (bundle.design.entities || []).map(e => e.name.toLowerCase()) : [];
  const routeLines = entities.map(name => "app.use('/api/" + name + "', require('./routes/" + name + "'));").join('\n');

  return "require('dotenv').config();\n" +
    "const express = require('express');\n" +
    "const cors = require('cors');\n" +
    "const app = express();\n\n" +
    "app.use(cors());\n" +
    "app.use(express.json());\n\n" +
    "app.use('/auth', require('./routes/auth'));\n" +
    routeLines + "\n\n" +
    "const PORT = process.env.PORT || 3000;\n" +
    "app.listen(PORT, () => console.log(`Server running on port ${PORT}`));\n";
}

function generatePrismaClient() {
  return "const { PrismaClient } = require('@prisma/client');\n" +
    "const prisma = new PrismaClient();\n" +
    "module.exports = prisma;\n";
}

function generateFallbackPrisma(bundle) {
  const entities = bundle.design ? (bundle.design.entities || []) : [];
  const typeMap = { string: 'String', number: 'Int', boolean: 'Boolean', date: 'DateTime', text: 'String', uuid: 'String', enum: 'String', json: 'Json' };

  let schema = "generator client {\n  provider = \"prisma-client-js\"\n}\n\n";
  schema += "datasource db {\n  provider = \"postgresql\"\n  url      = env(\"DATABASE_URL\")\n}\n\n";

  entities.forEach(entity => {
    schema += "model " + entity.name + " {\n";
    (entity.fields || []).forEach(f => {
      const t = typeMap[f.type] || 'String';
      let def = "  " + f.name + "  " + t;
      if (f.name === 'id') def += " @id @default(uuid())";
      else if (f.name === 'created_at') def += " @default(now())";
      else if (!f.required) def += "?";
      schema += def + "\n";
    });
    schema += "}\n\n";
  });
  return schema;
}

function generateBackendPackageJson(bundle) {
  const name = bundle.intent ? (bundle.intent.app_name || 'app').replace(/\s+/g, '-').toLowerCase() : 'app';
  return JSON.stringify({
    name: name + '-backend',
    version: '1.0.0',
    main: 'src/index.js',
    scripts: { start: 'node src/index.js', dev: 'nodemon src/index.js', migrate: 'npx prisma migrate dev' },
    dependencies: {
      express: '^4.18.2',
      '@prisma/client': '^5.9.1',
      jsonwebtoken: '^9.0.2',
      bcryptjs: '^2.4.3',
      cors: '^2.8.5',
      dotenv: '^16.4.1',
    },
    devDependencies: { prisma: '^5.9.1', nodemon: '^3.0.3' },
  }, null, 2);
}

function generateAppRouter(bundle) {
  const pages = bundle.design ? (bundle.design.pages || []) : [];
  const imports = pages.map(p => {
    const n = p.name.replace(/\s+/g, '').replace(/\//g, '');
    return "import " + n + " from './pages/" + n + "';";
  }).join('\n');

  const routes = pages.map(p => {
    const n = p.name.replace(/\s+/g, '').replace(/\//g, '');
    const needsAuth = (p.access || []).length > 0 && !p.route.includes('login');
    if (needsAuth) {
      return "        <Route path=\"" + p.route + "\" element={<ProtectedRoute><" + n + " /></ProtectedRoute>} />";
    }
    return "        <Route path=\"" + p.route + "\" element={<" + n + " />} />";
  }).join('\n');

  return "import { BrowserRouter, Routes, Route, Navigate } from 'react-router-dom';\n" +
    imports + "\n\n" +
    "const ProtectedRoute = ({ children }) => {\n" +
    "  return localStorage.getItem('token') ? children : <Navigate to=\"/login\" />;\n" +
    "};\n\n" +
    "export default function App() {\n" +
    "  return (\n" +
    "    <BrowserRouter>\n" +
    "      <Routes>\n" +
    routes + "\n" +
    "      </Routes>\n" +
    "    </BrowserRouter>\n" +
    "  );\n" +
    "}\n";
}

function generateFrontendPackageJson(bundle) {
  const name = bundle.intent ? (bundle.intent.app_name || 'app').replace(/\s+/g, '-').toLowerCase() : 'app';
  return JSON.stringify({
    name: name + '-frontend',
    version: '1.0.0',
    type: 'module',
    scripts: { dev: 'vite', build: 'vite build', preview: 'vite preview' },
    dependencies: { react: '^18.2.0', 'react-dom': '^18.2.0', 'react-router-dom': '^6.21.3' },
    devDependencies: { '@vitejs/plugin-react': '^4.2.1', vite: '^5.0.12' },
  }, null, 2);
}

function generateIndexCss() {
  return "* { box-sizing: border-box; margin: 0; padding: 0; }\n" +
    "body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #f9fafb; color: #111827; }\n" +
    "input, button { font-family: inherit; }\n" +
    "button { cursor: pointer; }\n";
}

function generateIndexHtml(appName) {
  return "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n" +
    "  <meta charset=\"UTF-8\" />\n" +
    "  <meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\" />\n" +
    "  <title>" + appName + "</title>\n" +
    "</head>\n<body>\n" +
    "  <div id=\"root\"></div>\n" +
    "  <script type=\"module\" src=\"/src/main.jsx\"></script>\n" +
    "</body>\n</html>\n";
}

function generateViteConfig() {
  return "import { defineConfig } from 'vite';\n" +
    "import react from '@vitejs/plugin-react';\n\n" +
    "export default defineConfig({\n" +
    "  plugins: [react()],\n" +
    "  server: {\n" +
    "    proxy: {\n" +
    "      '/api': 'http://localhost:3000',\n" +
    "      '/auth': 'http://localhost:3000',\n" +
    "    }\n" +
    "  }\n" +
    "});\n";
}

function generateDockerCompose(bundle) {
  const dbName = bundle.intent ? (bundle.intent.app_name || 'app').replace(/\s+/g, '_').toLowerCase() : 'app';
  return "version: '3.8'\nservices:\n" +
    "  db:\n    image: postgres:15\n" +
    "    environment:\n      POSTGRES_DB: " + dbName + "\n      POSTGRES_USER: postgres\n      POSTGRES_PASSWORD: postgres\n" +
    "    volumes:\n      - pgdata:/var/lib/postgresql/data\n    ports:\n      - \"5432:5432\"\n\n" +
    "  backend:\n    build: ./backend\n    ports:\n      - \"3000:3000\"\n" +
    "    environment:\n      DATABASE_URL: postgresql://postgres:postgres@db:5432/" + dbName + "\n      JWT_SECRET: change-me\n      PORT: 3000\n" +
    "    depends_on:\n      - db\n\nvolumes:\n  pgdata:\n";
}

function generateEnvExample(bundle) {
  const dbName = bundle.intent ? (bundle.intent.app_name || 'app').replace(/\s+/g, '_').toLowerCase() : 'app';
  let env = "DATABASE_URL=postgresql://postgres:postgres@localhost:5432/" + dbName + "\n" +
    "JWT_SECRET=your-secret-key-here\nPORT=3000\n";
  if (bundle.intent && bundle.intent.payments_required) {
    env += "\nSTRIPE_SECRET_KEY=sk_test_...\nSTRIPE_PUBLISHABLE_KEY=pk_test_...\n";
  }
  return env;
}

function generateReadme(bundle) {
  const name = bundle.intent ? (bundle.intent.app_name || 'App') : 'App';
  const features = bundle.intent ? (bundle.intent.core_features || []) : [];
  return "# " + name + "\n\nGenerated by AppCompiler\n\n" +
    "## Features\n" + features.map(f => "- " + f).join('\n') + "\n\n" +
    "## Quick Start\n\n```bash\n# 1. Setup backend\ncd backend\nnpm install\ncp .env.example .env\n# Edit .env with your database URL\nnpm run migrate\nnpm run dev\n\n" +
    "# 2. Setup frontend (new terminal)\ncd frontend\nnpm install\nnpm run dev\n```\n\n" +
    "## Using Docker\n\n```bash\ndocker-compose up -d\ncd backend && npm run migrate\n```\n\n" +
    "Backend: http://localhost:3000\nFrontend: http://localhost:5173\n\n" +
    "Auth header: `Authorization: Bearer <token>`\n";
}

function cleanCode(raw) {
  return raw
    .replace(/^```(?:javascript|jsx|js|typescript|ts)?\s*/i, '')
    .replace(/^```\s*/i, '')
    .replace(/```\s*$/i, '')
    .trim();
}

// ── LLM with timeout (45s max per call) ──────────────────────────────────────

async function callLLMWithTimeout(params, timeoutMs = 45000) {
  // Override maxRetries to 1 for stage6 to avoid 3x slowdown
  const result = await Promise.race([
    callLLM({ ...params, maxRetries: 1 }),
    new Promise((_, reject) =>
      setTimeout(() => reject(new Error('LLM_TIMEOUT')), timeoutMs)
    ),
  ]);
  return result;
}

// ── Template Fallbacks (deterministic, zero latency) ─────────────────────────

function templateAuthMiddleware() {
  return `const jwt = require('jsonwebtoken');

const authenticate = (req, res, next) => {
  const token = req.headers.authorization?.split(' ')[1];
  if (!token) return res.status(401).json({ error: 'No token provided' });
  try {
    req.user = jwt.verify(token, process.env.JWT_SECRET);
    next();
  } catch (err) {
    res.status(401).json({ error: 'Invalid token' });
  }
};

const authorize = (...roles) => (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Not authenticated' });
  if (roles.length && !roles.includes(req.user.role)) {
    return res.status(403).json({ error: 'Insufficient permissions' });
  }
  next();
};

module.exports = { authenticate, authorize };
`;
}

function templateAuthRoutes() {
  return `const { Router } = require('express');
const router = Router();
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const prisma = require('../db');
const { authenticate } = require('../middleware/auth');

// POST /register
router.post('/register', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const existing = await prisma.user.findUnique({ where: { email } });
    if (existing) return res.status(409).json({ error: 'Email already registered' });
    const password_hash = await bcrypt.hash(password, 10);
    const user = await prisma.user.create({ data: { email, password_hash } });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role || 'user' }, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.status(201).json({ token, user: { id: user.id, email: user.email } });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /login
router.post('/login', async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) return res.status(400).json({ error: 'Email and password required' });
    const user = await prisma.user.findUnique({ where: { email } });
    if (!user) return res.status(401).json({ error: 'Invalid credentials' });
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role || 'user' }, process.env.JWT_SECRET, { expiresIn: '24h' });
    res.json({ token });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// GET /me
router.get('/me', authenticate, (req, res) => {
  res.json(req.user);
});

module.exports = router;
`;
}

function templateEntityRoute(entity, entityLower, fields) {
  const requiredCheck = fields.length > 0
    ? `    if (${fields.map(f => `!${f}`).join(' || ')}) return res.status(400).json({ error: 'Missing required fields: ${fields.join(', ')}' });`
    : '';
  const createData = fields.map(f => `${f}`).join(', ');

  return `const { Router } = require('express');
const router = Router();
const prisma = require('../db');
const { authenticate, authorize } = require('../middleware/auth');

// GET all
router.get('/', authenticate, async (req, res) => {
  try {
    const items = await prisma.${entityLower}.findMany({ orderBy: { created_at: 'desc' } });
    res.json(items);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// GET by id
router.get('/:id', authenticate, async (req, res) => {
  try {
    const item = await prisma.${entityLower}.findUnique({ where: { id: req.params.id } });
    if (!item) return res.status(404).json({ error: '${entity.name} not found' });
    res.json(item);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// POST create
router.post('/', authenticate, authorize('admin'), async (req, res) => {
  try {
    const { ${createData} } = req.body;
${requiredCheck}
    const item = await prisma.${entityLower}.create({ data: { ${createData} } });
    res.status(201).json(item);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// PUT update
router.put('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    const item = await prisma.${entityLower}.update({ where: { id: req.params.id }, data: req.body });
    res.json(item);
  } catch (err) { res.status(500).json({ error: err.message }); }
});

// DELETE
router.delete('/:id', authenticate, authorize('admin'), async (req, res) => {
  try {
    await prisma.${entityLower}.delete({ where: { id: req.params.id } });
    res.json({ success: true });
  } catch (err) { res.status(500).json({ error: err.message }); }
});

module.exports = router;
`;
}

function templateReactPage(safeName, page, isLogin) {
  if (isLogin) {
    return `import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ${safeName}() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Login failed');
      localStorage.setItem('token', data.token);
      navigate('/dashboard');
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ maxWidth: 400, margin: '100px auto', padding: 24 }}>
      <h1 style={{ marginBottom: 24 }}>Login</h1>
      <form onSubmit={handleSubmit}>
        <div style={{ marginBottom: 16 }}>
          <label>Email</label>
          <input type="email" value={email} onChange={e => setEmail(e.target.value)}
            required style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }} />
        </div>
        <div style={{ marginBottom: 16 }}>
          <label>Password</label>
          <input type="password" value={password} onChange={e => setPassword(e.target.value)}
            required style={{ display: 'block', width: '100%', padding: 8, marginTop: 4 }} />
        </div>
        {error && <p style={{ color: 'red', marginBottom: 12 }}>{error}</p>}
        <button type="submit" disabled={loading}
          style={{ width: '100%', padding: 10, background: '#7c3aed', color: 'white', border: 'none', borderRadius: 6 }}>
          {loading ? 'Logging in...' : 'Login'}
        </button>
      </form>
    </div>
  );
}
`;
  }

  return `import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';

export default function ${safeName}() {
  const [data, setData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const navigate = useNavigate();

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: \`Bearer \${localStorage.getItem('token')}\`,
  };

  useEffect(() => {
    fetch('${page.components && page.components[0] && page.components[0].binds_to_api ? page.components[0].binds_to_api : '/api/data'}', { headers: authHeaders })
      .then(r => { if (!r.ok) throw new Error('Failed to fetch'); return r.json(); })
      .then(setData)
      .catch(err => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <div style={{ padding: 24 }}>Loading...</div>;
  if (error) return <div style={{ padding: 24, color: 'red' }}>Error: {error}</div>;

  return (
    <div style={{ padding: 24 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 24 }}>
        <h1>${safeName}</h1>
        <button onClick={() => { localStorage.removeItem('token'); navigate('/login'); }}
          style={{ padding: '8px 16px', background: '#ef4444', color: 'white', border: 'none', borderRadius: 6 }}>
          Logout
        </button>
      </div>
      <div style={{ display: 'grid', gap: 12 }}>
        {Array.isArray(data) && data.map((item, i) => (
          <div key={item.id || i} style={{ padding: 16, border: '1px solid #e5e7eb', borderRadius: 8 }}>
            {Object.entries(item).map(([k, v]) => (
              <div key={k}><strong>{k}:</strong> {String(v)}</div>
            ))}
          </div>
        ))}
        {(!data || data.length === 0) && <p style={{ color: '#6b7280' }}>No items found.</p>}
      </div>
    </div>
  );
}
`;
}

module.exports = { runStage6 };
