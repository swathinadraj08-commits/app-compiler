require('dotenv').config({ override: true, path: '.env' });
const { pipeline } = require('./src/pipeline');

console.log('\n🚀 AppCompiler — Full Pipeline Test');
console.log('Prompt: "Build a simple CRM with login and contacts"\n');

pipeline('Build a simple CRM with login and contacts', { silent: false })
  .then(result => {
    console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('RESULT SUMMARY');
    console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
    console.log('Status:      ', result.status);
    console.log('Error:       ', result.error || 'none');
    console.log('Entities:    ', (result.design?.entities || []).map(e => e.name).join(', '));
    console.log('Pages:       ', (result.design?.pages || []).map(p => p.route).join(', '));
    console.log('Endpoints:   ', result.apiSchema?.endpoints?.length || 0);
    console.log('DB Tables:   ', result.dbSchema?.tables?.length || 0);
    console.log('Executable:  ', result.runtime?.execution_report?.executable);
    console.log('Repairs:     ', result.validation?.repairs?.length || 0);
    console.log('Files gen:   ', result.meta?.files_generated || 0);
    console.log('Cost:        ', '$' + (result.meta?.total_cost_usd || 0));
    console.log('Latency:     ', result.meta?.latency_ms + 'ms');

    if (result.code) {
      console.log('\nGenerated files:');
      Object.keys(result.code).forEach(f => {
        const lines = (result.code[f] || '').split('\n').length;
        console.log('  ✓', f, '(' + lines + ' lines)');
      });
    }

    console.log('\n✅ Pipeline complete!\n');
  })
  .catch(err => {
    console.error('\n✗ Pipeline failed:', err.message);
    process.exit(1);
  });
