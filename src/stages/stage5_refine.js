/**
 * Stage 5: Refinement Layer
 * Final pass — resolves remaining inconsistencies.
 * Has a 45s timeout; skips gracefully if LLM is too slow.
 */

const { callLLM } = require('../llm');

const REFINE_PROMPT = `You are a senior architect doing a final review of a generated app schema bundle.
Your job is to resolve any remaining logical inconsistencies and fill obvious gaps.

Return ONLY valid JSON (no markdown) with this structure:
{ "intent": {}, "design": {}, "dbSchema": {}, "apiSchema": {}, "uiSchema": {}, "authSchema": {}, "refinement_notes": ["list of changes made"] }

Rules:
- Do NOT change the overall architecture
- Do NOT add features not in the intent
- Only fill gaps and fix inconsistencies
- Keep all existing _repaired arrays intact`;

async function refineBundle(bundle, validationResult) {
  const warnings = (validationResult.issues || []).filter(i => i.severity === 'warning');

  // Skip LLM if no warnings
  if (warnings.length === 0) {
    return { ...bundle, refinement_notes: ['No refinement needed — all checks passed'] };
  }

  try {
    // 45 second timeout — skip refinement if model is too slow
    const raw = await Promise.race([
      callLLM({
        system: REFINE_PROMPT,
        user: `Validation warnings:\n${JSON.stringify(warnings, null, 2)}\n\nCurrent bundle:\n${JSON.stringify(bundle, null, 2)}`,
        stage: 'refinement',
        temperature: 0.2,
        maxRetries: 1,
      }),
      new Promise((_, reject) => setTimeout(() => reject(new Error('REFINE_TIMEOUT')), 45000)),
    ]);

    const cleaned = raw.replace(/^```json\s*/i, '').replace(/^```\s*/i, '').replace(/```$/i, '').trim();
    const refined = JSON.parse(cleaned);
    return { ...bundle, ...refined, refinement_notes: refined.refinement_notes || [] };

  } catch (e) {
    // Gracefully skip on timeout or parse failure
    return {
      ...bundle,
      refinement_notes: [`Refinement skipped: ${e.message}`],
    };
  }
}

module.exports = { refineBundle };
