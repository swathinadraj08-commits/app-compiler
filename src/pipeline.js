/**
 * Main Pipeline Orchestrator — 5 Stages
 * Stage 1: Intent Extraction
 * Stage 2: System Design
 * Stage 3: Schema Generation (DB + API + UI + Auth, parallel)
 * Stage 4: Validation + Repair
 * Stage 5: Refinement
 * + Runtime Simulation
 */

const { extractIntent } = require('./stages/stage1_intent');
const { designSystem } = require('./stages/stage2_design');
const { generateDBSchema, generateAPISchema, generateUISchema, generateAuthSchema } = require('./stages/stage3_schema');
const { validateAndRepair, llmRepair } = require('./stages/stage4_validate');
const { refineBundle } = require('./stages/stage5_refine');
const { simulateRuntime } = require('./runtime/simulator');
const { getCallLog, getTotalCost } = require('./llm');

async function pipeline(userPrompt, options = {}) {
  const t0 = Date.now();
  const log = [];
  const onProgress = options.onProgress || (() => {});
  let stageIndex = 0;

  const emit = (stage, status, data = {}) => {
    const entry = { stage, status, ts: Date.now() - t0, stageIndex, ...data };
    log.push(entry);
    onProgress(stage, status, { ...entry, totalStages: 6 });
    if (!options.silent) {
      const icon = status === 'done' ? '✓' : status === 'error' ? '✗' : '…';
      console.log(`  ${icon} [${stage}] ${status} (${entry.ts}ms)`);
    }
    if (status === 'done') stageIndex++;
    return entry;
  };

  try {
    // ── Stage 1: Intent Extraction ─────────────────────────────────────────
    emit('stage1_intent', 'running');
    const intent = await extractIntent(userPrompt);
    emit('stage1_intent', 'done', { entities: intent.entities?.length, roles: intent.roles?.length });

    if ((intent.ambiguities?.length || 0) > 5 && !intent.core_features?.length) {
      return buildResponse({ intent, status: 'needs_clarification', questions: intent.ambiguities, log });
    }

    // ── Stage 2: System Design ─────────────────────────────────────────────
    emit('stage2_design', 'running');
    const design = await designSystem(intent);
    emit('stage2_design', 'done', { pages: design.pages?.length, entities: design.entities?.length });

    // ── Stage 3: Schema Generation (parallel batches) ──────────────────────
    emit('stage3_schemas', 'running');
    const [dbSchema, apiSchema] = await Promise.all([
      generateDBSchema(design),
      generateAPISchema(intent, design),
    ]);
    const [uiSchema, authSchema] = await Promise.all([
      generateUISchema(intent, design, apiSchema),
      generateAuthSchema(intent, design),
    ]);
    emit('stage3_schemas', 'done', {
      tables: dbSchema.tables?.length,
      endpoints: apiSchema.endpoints?.length,
      pages: uiSchema.pages?.length,
    });

    // ── Stage 4: Validation + Repair ───────────────────────────────────────
    emit('stage4_validate', 'running');
    let bundle = { intent, design, dbSchema, apiSchema, uiSchema, authSchema };
    let validationResult = await validateAndRepair(bundle);

    if (!validationResult.valid) {
      emit('stage4_llm_repair', 'running');
      bundle = await llmRepair(validationResult.bundle, validationResult.issues);
      validationResult = await validateAndRepair(bundle);
      emit('stage4_llm_repair', 'done', { still_invalid: !validationResult.valid });
    }
    emit('stage4_validate', 'done', {
      valid: validationResult.valid,
      issues: validationResult.issues?.length,
      repairs: validationResult.repairs?.length,
    });

    // ── Stage 5: Refinement ────────────────────────────────────────────────
    emit('stage5_refine', 'running');
    const refined = await refineBundle(validationResult.bundle, validationResult);
    emit('stage5_refine', 'done');

    // ── Runtime Simulation ─────────────────────────────────────────────────
    emit('runtime', 'running');
    const runtime = simulateRuntime(refined);
    emit('runtime', 'done', { executable: runtime.execution_report?.executable });

    // ── Final output ───────────────────────────────────────────────────────
    const totalCost = getTotalCost();
    const latencyMs = Date.now() - t0;

    return buildResponse({
      ...refined,
      validation: validationResult,
      runtime,
      status: 'success',
      log,
      meta: {
        latency_ms: latencyMs,
        total_cost_usd: parseFloat(totalCost.toFixed(5)),
        llm_calls: getCallLog().length,
        stages_completed: 5,
        repairs_applied: validationResult.repairs?.length || 0,
      },
    });

  } catch (err) {
    emit('pipeline', 'error', { error: err.message });
    return buildResponse({ status: 'error', error: err.message, log });
  }
}

function buildResponse(data) {
  return {
    status: data.status || 'success',
    intent: data.intent || null,
    design: data.design || null,
    dbSchema: data.dbSchema || null,
    apiSchema: data.apiSchema || null,
    uiSchema: data.uiSchema || null,
    authSchema: data.authSchema || null,
    validation: data.validation || null,
    runtime: data.runtime || null,
    refinement_notes: data.refinement_notes || [],
    questions: data.questions || [],
    error: data.error || null,
    meta: data.meta || null,
    pipeline_log: data.log || [],
  };
}

module.exports = { pipeline };
