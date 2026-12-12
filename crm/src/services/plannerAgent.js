/* ==========================================================================
   autoRI-studio CRM - Planner Agent (AI Agents system, Phase 1)

   Turns a raw client-characterization text into a structured, build-oriented
   Spec + a list of action items the owner must supply before building can
   start. The Spec it produces is the single source of truth every downstream
   agent (Builder, QA, Doc, Healer) reads from.
   See docs/ai-agents-architecture.md.

   Runs against Claude (Sonnet 5) via a dedicated n8n webhook - Anthropic
   can't be called directly from the browser (CORS), and n8n (already
   self-hosted on the same server as everything else) has no platform-imposed
   execution timeout the way a serverless function would, so it's the host
   for this call rather than a Supabase Edge Function.
   ========================================================================== */
import { db } from './db';

// Records which model produced a given Spec, stored on the row for traceability.
export const PLANNER_MODEL_LABEL = 'claude-sonnet-5 (via n8n)';

const PLANNER_WEBHOOK_URL = 'https://autori-n8n.autori-studio.com/webhook/planner-agent-generate';
const PLANNER_WEBHOOK_SECRET = '314e45e011d3f06a0e38853bd7dff42a10cefbfe276964e2692dac31110648df';

/**
 * Generates a structured automation Spec from a raw characterization.
 * @param {string} rawText - the raw conversation summary / characterization
 * @param {{id?: string, name?: string, company?: string, phone?: string, email?: string}} clientData
 * @returns {Promise<{summary: string, automations: Array, action_items: Array, open_questions: Array}>}
 */
export async function generateAutomationSpec(rawText, clientData = {}) {
    if (!rawText || !rawText.trim()) {
        throw new Error('אין טקסט אפיון לנתח. הדבק סיכום שיחה או אפיון גולמי.');
    }

    // Give the Planner visibility into this lead's own spec history (prior
    // proposals, prior open questions) so it doesn't re-propose something
    // already rejected. Best-effort - a failure here shouldn't block generation.
    let priorSpecs = [];
    if (clientData.id) {
        try {
            const existing = await db.getAutomationSpecs(clientData.id);
            priorSpecs = existing.map(s => ({ status: s.status, spec: s.spec }));
        } catch (e) {
            console.error('Failed to load prior specs for Planner context:', e);
        }
    }

    let response;
    try {
        response = await fetch(PLANNER_WEBHOOK_URL, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Automation-Secret': PLANNER_WEBHOOK_SECRET
            },
            body: JSON.stringify({
                rawText,
                clientData: {
                    name: clientData.name || '',
                    company: clientData.company || '',
                    phone: clientData.phone || '',
                    email: clientData.email || ''
                },
                priorSpecs
            })
        });
    } catch (e) {
        throw new Error('לא ניתן להתחבר לסוכן התכנון. בדוק את החיבור לשרת ונסה שנית.');
    }

    let data;
    try {
        data = await response.json();
    } catch (e) {
        throw new Error(`שגיאה בפנייה לסוכן התכנון: ${response.status} ${response.statusText}`);
    }

    if (data.error) {
        throw new Error(typeof data.error === 'string' ? data.error : 'שגיאה בסוכן התכנון. נסה שנית.');
    }

    // Normalize into a predictable shape so the UI never has to defend against
    // missing arrays.
    return {
        summary: typeof data.summary === 'string' ? data.summary : '',
        automations: Array.isArray(data.automations) ? data.automations : [],
        action_items: Array.isArray(data.action_items) ? data.action_items : [],
        open_questions: Array.isArray(data.open_questions) ? data.open_questions : []
    };
}
