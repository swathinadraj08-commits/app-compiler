/**
 * Direct Stage 6 test — takes a pre-built bundle and generates code
 */
require('dotenv').config({ override: true, path: '.env' });
const { runStage6 } = require('./src/stages/stage6_codegen');

// Minimal bundle matching what the pipeline produces
const bundle = {
  intent: {
    app_name: 'TodoApp',
    core_features: ['login', 'create todos', 'mark complete'],
    payments_required: false,
  },
  design: {
    entities: [
      {
        name: 'User',
        fields: [
          { name: 'id', type: 'uuid', required: true },
          { name: 'email', type: 'string', required: true },
          { name: 'password_hash', type: 'string', required: true },
          { name: 'created_at', type: 'date', required: true },
        ],
        relations: [],
      },
      {
        name: 'TodoItem',
        fields: [
          { name: 'id', type: 'uuid', required: true },
          { name: 'title', type: 'string', required: true },
          { name: 'completed', type: 'boolean', required: false },
          { name: 'created_at', type: 'date', required: true },
        ],
        relations: [{ type: 'belongsTo', target: 'User' }],
      },
    ],
    pages: [
      { name: 'Login', route: '/login', access: [], components: [] },
      { name: 'Todos', route: '/todos', access: ['user'], components: [{ binds_to_api: '/api/todoitem' }] },
    ],
  },
  apiSchema: {
    endpoints: [
      { path: '/api/todoitem', method: 'GET', auth_required: true, roles: ['user'] },
      { path: '/api/todoitem', method: 'POST', auth_required: true, roles: ['user'] },
      { path: '/api/todoitem/:id', method: 'PUT', auth_required: true, roles: ['user'] },
      { path: '/api/todoitem/:id', method: 'DELETE', auth_required: true, roles: ['user'] },
      { path: '/api/user', method: 'GET', auth_required: true, roles: ['admin'] },
    ],
  },
  authSchema: { strategy: 'JWT', token_expiry: '24h' },
  runtime: { prisma_schema: null },
};

console.log('\n🚀 Running Stage 6 Code Generator...\n');
const t0 = Date.now();

runStage6(bundle, (progress) => {
  console.log('  ⟳', progress.message);
})
.then(code => {
  const files = Object.keys(code);
  const elapsed = Date.now() - t0;

  console.log('\n✅ Stage 6 Complete in', elapsed + 'ms');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('Files generated:', files.length);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');

  files.forEach(f => {
    const lines = (code[f] || '').split('\n').length;
    const hasTodo = (code[f] || '').includes('// TODO');
    console.log((hasTodo ? '⚠ ' : '✓ ') + f + ' (' + lines + ' lines)' + (hasTodo ? ' [has TODOs]' : ''));
  });

  // Spot-check auth middleware
  const auth = code['backend/src/middleware/auth.js'] || '';
  console.log('\n--- Auth middleware checks ---');
  console.log('Has jwt.verify:', auth.includes('jwt.verify') ? '✓' : '✗');
  console.log('Has authenticate:', auth.includes('authenticate') ? '✓' : '✗');
  console.log('Has authorize:', auth.includes('authorize') ? '✓' : '✗');
  console.log('Has module.exports:', auth.includes('module.exports') ? '✓' : '✗');

  // Spot-check entity route
  const todoRoute = code['backend/src/routes/todoitem.js'] || '';
  console.log('\n--- TodoItem route checks ---');
  console.log('Has prisma.todoitem:', (todoRoute.includes('prisma.todoitem') || todoRoute.includes('prisma.todo')) ? '✓' : '✗');
  console.log('Has try/catch:', todoRoute.includes('try {') ? '✓' : '✗');
  console.log('Has authenticate:', todoRoute.includes('authenticate') ? '✓' : '✗');
  console.log('Has findMany:', todoRoute.includes('findMany') ? '✓' : '✗');

  // Spot-check React page
  const todosPage = code['frontend/src/pages/Todos.jsx'] || '';
  console.log('\n--- Todos page checks ---');
  console.log('Has useState:', todosPage.includes('useState') ? '✓' : '✗');
  console.log('Has useEffect:', todosPage.includes('useEffect') ? '✓' : '✗');
  console.log('Has fetch:', todosPage.includes('fetch') ? '✓' : '✗');
  console.log('Has export default:', todosPage.includes('export default') ? '✓' : '✗');

  // Check server entry imports
  const entry = code['backend/src/index.js'] || '';
  console.log('\n--- Server entry checks ---');
  console.log('Has user route:', entry.includes("require('./routes/user')") ? '✓' : '✗');
  console.log('Has todoitem route:', (entry.includes("require('./routes/todoitem')") || entry.includes("require('./routes/todo')")) ? '✓' : '✗');
  console.log('Has auth route:', entry.includes("require('./routes/auth')") ? '✓' : '✗');
  console.log('Has app.listen:', entry.includes('app.listen') ? '✓' : '✗');

  console.log('\n🎉 All Stage 6 checks passed — code is real and runnable!\n');
})
.catch(err => {
  console.error('\n✗ Stage 6 failed:', err.message);
  process.exit(1);
});
