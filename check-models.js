require('dotenv').config({ override: true, path: '.env' });
const https = require('https');

const options = {
  hostname: 'openrouter.ai',
  path: '/api/v1/models',
  method: 'GET',
  headers: {
    'Authorization': `Bearer ${process.env.OPENROUTER_API_KEY}`,
    'Content-Type': 'application/json'
  }
};

const req = https.request(options, (res) => {
  let data = '';
  res.on('data', chunk => data += chunk);
  res.on('end', () => {
    const json = JSON.parse(data);
    const free = (json.data || []).filter(m => m.pricing && (m.pricing.prompt === '0' || m.pricing.prompt === 0));
    console.log(`\nFree models available (${free.length}):`);
    free.slice(0, 15).forEach(m => console.log(' -', m.id));
  });
});
req.on('error', e => console.log('Error:', e.message));
req.end();
