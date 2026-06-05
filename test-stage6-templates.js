/**
 * Test Stage 6 using TEMPLATE FALLBACKS ONLY (zero LLM calls)
 * This validates all file generation logic deterministically
 */
require('dotenv').config({ override: true, path: '.env' });

// Monkey-patch callLLM to always throw (forces template fallbacks)
const llmModule = require('./src/llm');
const original = llmModule.callLLM;
llmModule.callLLM = async () => { throw new Error('LLM_TIMEOUT'); };

const { runStage6 } = require('./src/stages/stage6_codegen');

const bundle = {
  intent: { app_name: 'CRM', core_features: ['login', 'contacts', 'dashboard', 'role-based access'], payments_required: false },
  design: {
    entities: [
      { name: 'User', fields: [
        { name: 'id', type: 'uuid', required: true },
        { name: 'email', type: 'string', required: true },
        { name: 'password_hash', type: 'string', required: true },
        { name: 'role', type: 'enum', required: true },
        { name: 'created_at', type: 'date', required: true },
      ], relations: [] },
      { name: 'Contact', fields: [
        { name: 'id', type: 'uuid', required: true },
        { name: 'name', type: 'string', required: true },
        { name: 'email', type: 'string', required: true },
        { name: 'phone', type: 'string', required: false },
        { name: 'created_at', type: 'date', required: true },
      ], relations: [{ type: 'belongsTo', target: 'User' }] },
    ],
    pages: [
      { name: 'Login', route: '/login', access: [], components: [] },
      { name: 'Dashboard', route: '/dashboard', access: ['user', 'admin'], components: [{ binds_to_api: '/api/contact' }] },
      { name: 'Contacts', route: '/contacts', access: ['user', 'admin'], components: [{ binds_to_api: '/api/contact' }] },
    ],
  },
  apiSchema: {
    endpoints: [
      { path: '/api/contact', method: 'GET', auth_required: true, roles: ['user', 'admin'] },
      { path: '/api/contact', method: 'POST', auth_required: true, roles: ['admin'] },
      { path: '/api/contact/:id', method: 'PUT', auth_required: true, roles: ['admin'] },
      { path: '/api/contact/:id', method: 'DELETE', auth_required: true, roles: ['admin'] },
      { path: '/api/user', method: 'GET', auth_required: true, roles: ['admin'] },
    ],
  },
  authSchema: { strategy: 'JWT', token_expiry: '24h' },
  runtime: { prisma_schema: null },
};

console.log('\n🚀 Testing Stage 6 with template fallbacks (no LLM)...\n');
const t0 = Date.now();

runStage6(bundle, (p) => console.log('  ⟳', p.message))
.then(code => {
  const elapsed = Date.now() - t0;
  const files = Object.keys(code);

  console.log('\n✅ Stage 6 complete in', elapsed + 'ms');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  // List all files
  files.forEach(f => {
    const content = code[f] || '';
    const lines = content.split('\n').length;
    const hasTodo = content.includes('// TODO');
    const isEmpty = content.trim().length < 10;
    const icon = isEmpty ? '✗' : hasTodo ? '⚠' : '✓';
    console.log(icon, f.padEnd(50), lines + ' lines' + (hasTodo ? ' [HAS TODOs]' : '') + (isEmpty ? ' [EMPTY]' : ''));
  });

  // Validation checks
  console.log('\n━━━━━━━━ VALIDATION CHECKS ━━━━━━━━━━━━━━━━━━');
  const checks = [];

  // Check 1: All entity routes exist
  bundle.design.entities.forEach(e => {
    const key = 'backend/src/routes/' + e.name.toLowerCase() + '.js';
    checks.push({ name: 'Route: ' + e.name, pass: !!code[key] && code[key].length > 50 });
  });

  // Check 2: All pages exist
  bundle.design.pages.forEach(p => {
    const safeName = p.name.replace(/\s+/g, '').replace(/\//g, '');
    const key = 'frontend/src/pages/' + safeName + '.jsx';
    checks.push({ name: 'Page: ' + p.name, pass: !!code[key] && code[key].length > 50 });
  });

  // Check 3: Auth files
  checks.push({ name: 'Auth middleware', pass: (code['backend/src/middleware/auth.js'] || '').includes('jwt.verify') });
  checks.push({ name: 'Auth routes', pass: (code['backend/src/routes/auth.js'] || '').includes('bcrypt') });

  // Check 4: Server entry has all entity imports
  const entry = code['backend/src/index.js'] || '';
  bundle.design.entities.forEach(e => {
    checks.push({ name: 'Server imports ' + e.name, pass: entry.includes(e.name.toLowerCase()) });
  });
  checks.push({ name: 'Server has app.listen', pass: entry.includes('app.listen') });

  // Check 5: App.jsx has all routes
  const appJsx = code['frontend/src/App.jsx'] || '';
  bundle.design.pages.forEach(p => {
    checks.push({ name: 'App.jsx route ' + p.route, pass: appJsx.includes(p.route) });
  });

  // Check 6: No TODOs in any file
  files.forEach(f => {
    if ((code[f] || '').includes('// TODO')) {
      checks.push({ name: 'No TODOs in ' + f.split('/').pop(), pass: false });
    }
  });

  // Check 7: Essential config files
  checks.push({ name: 'docker-compose.yml', pass: (code['docker-compose.yml'] || '').includes('postgres') });
  checks.push({ name: 'README.md', pass: (code['README.md'] || '').includes('npm') });
  checks.push({ name: 'backend/package.json', pass: (code['backend/package.json'] || '').includes('express') });
  checks.push({ name: 'frontend/package.json', pass: (code['frontend/package.json'] || '').includes('react') });
  checks.push({ name: 'vite.config.js', pass: (code['frontend/vite.config.js'] || '').includes('proxy') });

  let passed = 0, failed = 0;
  checks.forEach(c => {
    console.log((c.pass ? '✓' : '✗') + ' ' + c.name);
    c.pass ? passed++ : failed++;
  });

  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Results:', passed + '/' + (passed + failed), 'checks passed');
  console.log('Files:', files.length, 'total');
  console.log('Time:', elapsed + 'ms');

  if (failed === 0) {
    console.log('\n🎉 ALL CHECKS PASSED — App is complete and runnable!\n');
    console.log('Generated app structure:');
    console.log('  cd backend && npm install && npx prisma migrate dev && npm start');
    console.log('  cd frontend && npm install && npm run dev');
  } else {
    console.log('\n⚠', failed, 'checks failed — see above\n');
    process.exit(1);
  }
})
.catch(err => {
  console.error('\n✗ Stage 6 failed:', err.message);
  process.exit(1);
});
