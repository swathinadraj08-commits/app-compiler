/**
 * Evaluation Framework
 * Runs the full pipeline against the dataset and tracks metrics.
 */

const { pipeline } = require('../pipeline');
const { REAL_PROMPTS, EDGE_CASES } = require('./dataset');
const fs = require('fs');
const path = require('path');

async function runEvaluation(options = {}) {
  const prompts = options.edgeCasesOnly
    ? EDGE_CASES
    : options.realOnly
    ? REAL_PROMPTS
    : [...REAL_PROMPTS, ...EDGE_CASES];

  const results = [];
  const startTime = Date.now();

  console.log(`\n🧪 Starting evaluation — ${prompts.length} prompts\n`);

  for (const item of prompts) {
    const itemStart = Date.now();
    console.log(`  Running [${item.id}] ${item.category}: "${item.prompt.slice(0, 60)}..."`);

    const result = {
      id: item.id,
      category: item.category,
      prompt: item.prompt,
      success: false,
      retries: 0,
      latency_ms: 0,
      cost_usd: 0,
      errors: [],
      warnings: 0,
      repairs: 0,
      entities_count: 0,
      endpoints_count: 0,
      pages_count: 0,
      executable: false,
    };

    try {
      const output = await pipeline(item.prompt, { evalMode: true });

      result.success = output.validation?.valid !== false;
      result.errors = (output.validation?.issues || []).filter(i => i.severity === 'error').map(i => i.msg);
      result.warnings = (output.validation?.issues || []).filter(i => i.severity === 'warning').length;
      result.repairs = (output.validation?.repairs || []).length;
      result.entities_count = (output.design?.entities || []).length;
      result.endpoints_count = (output.apiSchema?.endpoints || []).length;
      result.pages_count = (output.uiSchema?.pages || []).length;
      result.executable = output.runtime?.execution_report?.executable || false;
      result.cost_usd = output.meta?.total_cost_usd || 0;
    } catch (err) {
      result.success = false;
      result.errors = [err.message];
    }

    result.latency_ms = Date.now() - itemStart;
    results.push(result);
    console.log(`    ✓ done in ${result.latency_ms}ms | success=${result.success} | repairs=${result.repairs}`);
  }

  const totalMs = Date.now() - startTime;
  const metrics = computeMetrics(results, totalMs);

  // Save report
  const reportPath = path.join(__dirname, '../../evaluation_report.json');
  fs.writeFileSync(reportPath, JSON.stringify({ metrics, results }, null, 2));
  console.log(`\n📊 Report saved to ${reportPath}`);
  printSummary(metrics);

  return { metrics, results };
}

function computeMetrics(results, totalMs) {
  const total = results.length;
  const succeeded = results.filter(r => r.success).length;
  const executable = results.filter(r => r.executable).length;
  const avgLatency = results.reduce((s, r) => s + r.latency_ms, 0) / total;
  const avgCost = results.reduce((s, r) => s + r.cost_usd, 0) / total;
  const totalCost = results.reduce((s, r) => s + r.cost_usd, 0);
  const avgRepairs = results.reduce((s, r) => s + r.repairs, 0) / total;

  const byCategory = {};
  for (const r of results) {
    if (!byCategory[r.category]) byCategory[r.category] = { total: 0, success: 0 };
    byCategory[r.category].total++;
    if (r.success) byCategory[r.category].success++;
  }

  return {
    total_prompts: total,
    success_rate: `${((succeeded / total) * 100).toFixed(1)}%`,
    executable_rate: `${((executable / total) * 100).toFixed(1)}%`,
    avg_latency_ms: Math.round(avgLatency),
    avg_cost_usd: parseFloat(avgCost.toFixed(4)),
    total_cost_usd: parseFloat(totalCost.toFixed(4)),
    avg_repairs_per_request: parseFloat(avgRepairs.toFixed(2)),
    total_runtime_ms: totalMs,
    by_category: byCategory,
    failure_types: categorizeFailures(results),
  };
}

function categorizeFailures(results) {
  const failures = results.filter(r => !r.success);
  const types = {};
  for (const f of failures) {
    for (const err of f.errors) {
      const type = classifyError(err);
      types[type] = (types[type] || 0) + 1;
    }
  }
  return types;
}

function classifyError(msg) {
  if (msg.includes('JSON')) return 'json_parse_error';
  if (msg.includes('LLM')) return 'llm_failure';
  if (msg.includes('missing')) return 'missing_field';
  if (msg.includes('role')) return 'role_mismatch';
  return 'other';
}

function printSummary(metrics) {
  console.log('\n━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log('  EVALUATION RESULTS');
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━');
  console.log(`  Success Rate:      ${metrics.success_rate}`);
  console.log(`  Executable Rate:   ${metrics.executable_rate}`);
  console.log(`  Avg Latency:       ${metrics.avg_latency_ms}ms`);
  console.log(`  Avg Cost/Request:  $${metrics.avg_cost_usd}`);
  console.log(`  Total Cost:        $${metrics.total_cost_usd}`);
  console.log(`  Avg Repairs:       ${metrics.avg_repairs_per_request}`);
  console.log('━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━\n');
}

module.exports = { runEvaluation };
