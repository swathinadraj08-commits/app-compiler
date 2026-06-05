/**
 * Stage 5: Refinement Layer
 * Optional LLM pass. Skipped if no warnings or if LLM is slow.
 * Never blocks the pipeline.
 */

const { callLLM } = require('../llm');

async function refineBundle(bundle, validationResult) {
  const warnings = (validationResult.issues || []).filter(i => i.severity === 'warning');

  // Skip if no warnings — most common case
  if (warnings.length === 0) {
    return { ...bundle, refinement_notes: ['No refinement needed'] };
  }

  // Try LLM with strict 30s hard timeout using AbortController pattern
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; }, 30000);

  try {
    const llmPromise = callLLM({
      system: 'You are reviewing an app schema. Fix only the listed warnings. Return the full bundle as valid JSON with same structure plus a refinement_notes array.',
      user: `Warnings to fix: ${JSON.stringify(warnings.slice(0, 3))}\nBundle: ${JSON.stringify(bundle).slice(0, 3000)}`,
      stage: 'refinement',
      temperature: 0.1,
      maxRetries: 1,
      timeoutMs: 25000,
    });

    // Race between LLM and 30s timeout
    const raw = await Promise.race([
      llmPromise,
      new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), 30000)),
    ]);

    clearTimeout(timer);
    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    const refined = JSON.parse(cleaned);
    return { ...bundle, ...refined, refinement_notes: refined.refinement_notes || ['Refinement applied'] };

  } catch {
    clearTimeout(timer);
    return { ...bundle, refinement_notes: ['Refinement skipped (timeout or parse error)'] };
  }
}

module.exports = { refineBundle };
