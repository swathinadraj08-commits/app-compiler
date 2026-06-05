/**
 * Express API Server
 */

require('dotenv').config({ override: true, path: require('path').join(__dirname, '../.env') });
const express = require('express');
const cors = require('cors');
const { v4: uuidv4 } = require('uuid');
const { pipeline } = require('./pipeline');
const { runEvaluation } = require('./evaluation/evaluator');

const app = express();
app.use(cors());
app.use(express.json({ limit: '2mb' }));

// In-memory job store
const jobs = new Map();

// ── Health ───────────────────────────────────────────────────────────────────
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    version: '1.0.0',
    provider: 'openrouter',
    model: process.env.OPENROUTER_MODEL || 'nvidia/nemotron-3-super-120b-a12b:free',
  });
});

// ── Generate — async job ─────────────────────────────────────────────────────
app.post('/generate', async (req, res) => {
  const { prompt } = req.body;
  if (!prompt || typeof prompt !== 'string') {
    return res.status(400).json({ error: 'prompt is required and must be a string' });
  }
  if (prompt.trim().length < 5) {
    return res.status(400).json({ error: 'prompt is too short' });
  }

  const jobId = uuidv4();
  jobs.set(jobId, { status: 'running', created_at: Date.now() });

  pipeline(prompt, { silent: true })
    .then(result => jobs.set(jobId, { ...result, status: result.status || 'success', completed_at: Date.now() }))
    .catch(err => jobs.set(jobId, { status: 'error', error: err.message }));

  res.json({ job_id: jobId, message: 'Generation started. Poll /jobs/' + jobId + ' for result.' });
});

// ── Generate — sync ───────────────────────────────────────────────────────────
app.post('/generate/sync', async (req, res) => {
  const { prompt } = req.body;
  if (!prompt) return res.status(400).json({ error: 'prompt required' });
  try {
    const result = await pipeline(prompt, { silent: false });
    res.json(result);
  } catch (err) {
    res.status(500).json({ status: 'error', error: err.message });
  }
});

// ── Job Status ────────────────────────────────────────────────────────────────
app.get('/jobs/:id', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job) return res.status(404).json({ error: 'Job not found' });
  res.json(job);
});

// ── Download Schemas ──────────────────────────────────────────────────────────
app.get('/download/:id/:type', (req, res) => {
  const job = jobs.get(req.params.id);
  if (!job || job.status !== 'success') {
    return res.status(404).json({ error: 'Job not found or not completed' });
  }

  const { type } = req.params;
  let content = '';
  let filename = '';
  let contentType = 'text/plain';

  switch (type) {
    case 'sql':
      content = job.runtime?.sql_ddl || '';
      filename = 'schema.sql';
      break;
    case 'prisma':
      content = job.runtime?.prisma_schema || '';
      filename = 'schema.prisma';
      break;
    case 'api':
      content = JSON.stringify(job.apiSchema, null, 2);
      filename = 'api-schema.json';
      contentType = 'application/json';
      break;
    case 'ui':
      content = JSON.stringify(job.uiSchema, null, 2);
      filename = 'ui-schema.json';
      contentType = 'application/json';
      break;
    case 'full':
      content = JSON.stringify(job, null, 2);
      filename = 'full-output.json';
      contentType = 'application/json';
      break;
    default:
      return res.status(400).json({ error: 'Invalid download type. Use: sql, prisma, api, ui, full' });
  }

  res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
  res.setHeader('Content-Type', contentType);
  res.send(content);
});

// ── Evaluate ──────────────────────────────────────────────────────────────────
app.post('/evaluate', async (req, res) => {
  const { mode } = req.body || {};
  try {
    const report = await runEvaluation({
      realOnly: mode === 'real',
      edgeCasesOnly: mode === 'edge',
    });
    res.json(report);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Error handler ─────────────────────────────────────────────────────────────
app.use((err, req, res, next) => {
  console.error(err);
  res.status(500).json({ error: err.message });
});

const PORT = process.env.PORT || 3001;
app.listen(PORT, () => {
  console.log(`\n🚀 App Compiler API running on http://localhost:${PORT}`);
  console.log(`   POST /generate       — async generation`);
  console.log(`   POST /generate/sync  — sync generation`);
  console.log(`   GET  /jobs/:id       — check job status`);
  console.log(`   GET  /download/:id/sql|prisma|api|ui|full`);
  console.log(`   POST /evaluate       — run eval dataset\n`);
});

module.exports = app;
