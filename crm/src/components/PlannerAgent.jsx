/* ==========================================================================
   autoRI-studio CRM - Planner Agent Page (AI Agents system, Phase 1)

   Owner surface for the Planner: pick a client, paste a raw characterization,
   let the agent produce a structured build Spec + the action items the owner
   must supply, then review and approve. Approved Specs become the source of
   truth downstream agents (Builder/QA/Doc) will build from.
   See docs/ai-agents-architecture.md.
   ========================================================================== */
import React, { useState, useEffect } from 'react';
import {
    Brain, Sparkles, Loader, ChevronDown, ChevronUp, Check, X,
    AlertTriangle, CheckCircle2, Trash2, Cpu, ListChecks, HelpCircle, Save
} from 'lucide-react';
import { db } from '../services/db';
import { generateAutomationSpec, PLANNER_MODEL_LABEL } from '../services/plannerAgent';

const BUILD_TYPE_LABELS = {
    n8n_native: { label: 'n8n סטנדרטי', color: '#10b981' },
    n8n_with_code: { label: 'n8n + קוד', color: '#f59e0b' },
    custom_service: { label: 'שירות מותאם', color: '#ef4444' }
};

const COMPLEXITY_LABELS = {
    basic: { label: 'בסיסי', color: '#10b981' },
    medium: { label: 'בינוני', color: '#f59e0b' },
    advanced: { label: 'מתקדם', color: '#ef4444' }
};

const CATEGORY_LABELS = {
    account: 'פתיחת חשבון',
    api_key: 'מפתח / טוקן',
    access: 'גישה / הרשאה',
    info: 'מידע מהלקוח',
    other: 'אחר'
};

const STATUS_BADGE = {
    draft: { label: 'טיוטה', bg: 'rgba(255,255,255,0.06)', color: 'var(--text-secondary)' },
    awaiting_approval: { label: 'ממתין לאישור', bg: 'rgba(245, 158, 11, 0.12)', color: '#f59e0b' },
    approved: { label: 'אושר', bg: 'rgba(16, 185, 129, 0.12)', color: '#10b981' },
    rejected: { label: 'נדחה', bg: 'rgba(239, 68, 68, 0.12)', color: '#ef4444' }
};

export default function PlannerAgent() {
    const [leads, setLeads] = useState([]);
    const [specs, setSpecs] = useState([]);
    const [loading, setLoading] = useState(true);

    // New-plan form
    const [selectedLeadId, setSelectedLeadId] = useState('');
    const [rawText, setRawText] = useState('');
    const [generating, setGenerating] = useState(false);
    const [error, setError] = useState(null);
    // The freshly-generated spec held in memory before it's saved.
    const [draft, setDraft] = useState(null);
    const [draftTitle, setDraftTitle] = useState('');
    const [saving, setSaving] = useState(false);

    const [expandedId, setExpandedId] = useState(null);

    const loadData = async () => {
        try {
            const [leadsData, specsData] = await Promise.all([db.getLeads(), db.getAutomationSpecs()]);
            setLeads(leadsData);
            setSpecs(specsData);
        } catch (err) {
            console.error('Error loading planner data:', err);
            setError(err.message || 'שגיאה בטעינת הנתונים');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const selectedLead = leads.find(l => l.id === selectedLeadId) || null;

    const handleGenerate = async () => {
        setError(null);
        setDraft(null);
        if (!rawText.trim()) {
            setError('הדבק סיכום שיחה או אפיון גולמי לפני יצירת התוכנית.');
            return;
        }
        setGenerating(true);
        try {
            const result = await generateAutomationSpec(rawText, selectedLead || {});
            setDraft(result);
            // Sensible default title so the owner rarely has to type one.
            const clientName = selectedLead?.company || selectedLead?.name || 'לקוח';
            setDraftTitle(`אפיון - ${clientName} (${new Date().toLocaleDateString('he-IL')})`);
        } catch (err) {
            console.error('Planner generation failed:', err);
            setError(err.message || 'יצירת התוכנית נכשלה.');
        } finally {
            setGenerating(false);
        }
    };

    const handleSave = async () => {
        if (!draft) return;
        setSaving(true);
        setError(null);
        try {
            // Attach a stable id + done flag to each action item so the owner can
            // tick them off as they open accounts / gather keys.
            const actionItems = (draft.action_items || []).map((it, i) => ({
                id: i,
                task: it.task || '',
                category: it.category || 'other',
                done: false
            }));
            await db.createAutomationSpec({
                lead_id: selectedLeadId || null,
                title: draftTitle.trim() || 'אפיון ללא שם',
                source_text: rawText,
                spec: {
                    summary: draft.summary,
                    automations: draft.automations,
                    open_questions: draft.open_questions
                },
                action_items: actionItems,
                model_used: PLANNER_MODEL_LABEL
            });
            // Reset the form and refresh the saved list.
            setDraft(null);
            setRawText('');
            setDraftTitle('');
            setSelectedLeadId('');
            await loadData();
        } catch (err) {
            console.error('Error saving spec:', err);
            setError(err.message || 'שמירת התוכנית נכשלה.');
        } finally {
            setSaving(false);
        }
    };

    const handleStatusChange = async (spec, status) => {
        try {
            const updated = await db.updateAutomationSpec(spec.id, { status });
            setSpecs(prev => prev.map(s => s.id === spec.id ? updated : s));
        } catch (err) {
            console.error('Error updating spec status:', err);
        }
    };

    const handleToggleActionItem = async (spec, itemId) => {
        const items = (spec.action_items || []).map(it =>
            it.id === itemId ? { ...it, done: !it.done } : it
        );
        try {
            const updated = await db.updateAutomationSpec(spec.id, { action_items: items });
            setSpecs(prev => prev.map(s => s.id === spec.id ? updated : s));
        } catch (err) {
            console.error('Error toggling action item:', err);
        }
    };

    const handleDelete = async (spec) => {
        if (!window.confirm('למחוק את תוכנית האפיון הזו?')) return;
        try {
            await db.deleteAutomationSpec(spec.id);
            setSpecs(prev => prev.filter(s => s.id !== spec.id));
        } catch (err) {
            console.error('Error deleting spec:', err);
        }
    };

    const leadNameById = (id) => {
        const l = leads.find(x => x.id === id);
        return l ? (l.company || l.name) : 'ללא לקוח משויך';
    };

    return (
        <div className="roadmap-container fade-in" style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', direction: 'rtl', textAlign: 'right' }}>
            {/* Header */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '8px', borderBottom: '1px solid var(--border-color)', paddingBottom: '16px' }}>
                <Brain size={32} className="text-violet" style={{ color: '#8b5cf6' }} />
                <div>
                    <h1 style={{ fontSize: '24px', fontWeight: '800', color: 'var(--text-light)', margin: 0 }}>סוכן תכנון אוטומציות (AI)</h1>
                    <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                        הדבק אפיון גולמי → הסוכן מפיק תוכנית בנייה טכנית מובנית + רשימת המשימות שאתה צריך לספק, לאישורך.
                    </p>
                </div>
            </div>

            {/* New plan form */}
            <div className="glass-card" style={{ padding: '20px', borderRadius: '12px', marginTop: '20px', marginBottom: '24px' }}>
                <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-light)', margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <Sparkles size={16} style={{ color: '#8b5cf6' }} /> תוכנית חדשה
                </h3>

                <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                    <div>
                        <label className="form-label" style={{ fontSize: '12px' }}>לקוח משויך (אופציונלי)</label>
                        <select
                            className="form-control"
                            value={selectedLeadId}
                            onChange={(e) => setSelectedLeadId(e.target.value)}
                            style={{ padding: '8px 12px' }}
                        >
                            <option value="">— ללא לקוח / כללי —</option>
                            {leads.map(l => (
                                <option key={l.id} value={l.id}>{l.company || l.name}{l.company && l.name ? ` (${l.name})` : ''}</option>
                            ))}
                        </select>
                    </div>

                    <div>
                        <label className="form-label" style={{ fontSize: '12px' }}>אפיון גולמי / סיכום שיחה</label>
                        <textarea
                            className="form-control"
                            value={rawText}
                            onChange={(e) => setRawText(e.target.value)}
                            placeholder="הדבק כאן את מה שסיכמת עם הלקוח — במילים שלך, לא צריך פורמט. למשל: 'הלקוח מנהל משרד תיווך, רוצה שכל ליד מפייסבוק ייכנס אוטומטית לאקסל וישלח לו התראה בוואטסאפ...'"
                            style={{ width: '100%', minHeight: '140px', padding: '10px 12px', fontSize: '13px', fontFamily: 'inherit', resize: 'vertical', lineHeight: '1.6' }}
                        />
                    </div>

                    {error && (
                        <div style={{ fontSize: '13px', color: '#ef4444', display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <AlertTriangle size={14} /> {error}
                        </div>
                    )}

                    <div>
                        <button
                            className="btn btn-primary"
                            onClick={handleGenerate}
                            disabled={generating}
                            style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 18px', fontWeight: '700' }}
                        >
                            {generating ? <><Loader size={15} className="spin" /> הסוכן מתכנן...</> : <><Brain size={15} /> הפעל את סוכן התכנון</>}
                        </button>
                    </div>
                </div>
            </div>

            {/* Generated draft preview */}
            {draft && (
                <div className="glass-card" style={{ padding: '20px', borderRadius: '12px', marginBottom: '24px', border: '1px solid rgba(139, 92, 246, 0.3)' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', marginBottom: '16px' }}>
                        <h3 style={{ fontSize: '16px', fontWeight: '700', color: '#c084fc', margin: 0, display: 'flex', alignItems: 'center', gap: '8px' }}>
                            <CheckCircle2 size={18} /> התוכנית שהסוכן הפיק — לסקירה ושמירה
                        </h3>
                    </div>

                    <SpecBody spec={{ summary: draft.summary, automations: draft.automations, open_questions: draft.open_questions }} actionItems={draft.action_items} readOnlyItems />

                    <div style={{ marginTop: '20px', paddingTop: '16px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        <div>
                            <label className="form-label" style={{ fontSize: '12px' }}>כותרת לתוכנית</label>
                            <input
                                type="text"
                                className="form-control"
                                value={draftTitle}
                                onChange={(e) => setDraftTitle(e.target.value)}
                                style={{ padding: '8px 12px' }}
                            />
                        </div>
                        <div style={{ display: 'flex', gap: '10px' }}>
                            <button className="btn btn-primary" onClick={handleSave} disabled={saving} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '9px 16px' }}>
                                {saving ? <><Loader size={14} className="spin" /> שומר...</> : <><Save size={14} /> שמור תוכנית לאישור</>}
                            </button>
                            <button className="btn btn-secondary" onClick={() => setDraft(null)} disabled={saving} style={{ padding: '9px 16px' }}>
                                בטל
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* Saved specs list */}
            <div>
                <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-light)', margin: '0 0 14px 0', display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <ListChecks size={16} style={{ color: '#8b5cf6' }} /> תוכניות שמורות
                </h3>

                {loading ? (
                    <div style={{ textAlign: 'center', padding: '40px 0', color: 'var(--text-secondary)' }}>טוען...</div>
                ) : specs.length === 0 ? (
                    <div className="glass-card" style={{ padding: '40px', borderRadius: '10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                        עדיין אין תוכניות. הפעל את הסוכן למעלה כדי ליצור את הראשונה.
                    </div>
                ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
                        {specs.map(spec => {
                            const isExpanded = expandedId === spec.id;
                            const badge = STATUS_BADGE[spec.status] || STATUS_BADGE.draft;
                            const autoCount = spec.spec?.automations?.length || 0;
                            const doneItems = (spec.action_items || []).filter(it => it.done).length;
                            const totalItems = (spec.action_items || []).length;
                            return (
                                <div key={spec.id} className="glass-card" style={{ borderRadius: '10px', overflow: 'hidden', border: isExpanded ? '1px solid rgba(139, 92, 246, 0.3)' : '1px solid var(--border-color)' }}>
                                    <div
                                        onClick={() => setExpandedId(isExpanded ? null : spec.id)}
                                        style={{ padding: '14px 18px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', cursor: 'pointer', gap: '12px', flexWrap: 'wrap' }}
                                    >
                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                            <span style={{ fontSize: '14px', fontWeight: '600', color: 'var(--text-light)' }}>{spec.title}</span>
                                            <span style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                                                {leadNameById(spec.lead_id)} · {autoCount} אוטומציות · {totalItems > 0 ? `${doneItems}/${totalItems} משימות הושלמו` : 'אין משימות'}
                                            </span>
                                        </div>
                                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                            <span style={{ fontSize: '11px', fontWeight: '600', padding: '3px 10px', borderRadius: '12px', background: badge.bg, color: badge.color }}>
                                                {badge.label}
                                            </span>
                                            {isExpanded ? <ChevronUp size={16} style={{ color: 'var(--text-secondary)' }} /> : <ChevronDown size={16} style={{ color: 'var(--text-secondary)' }} />}
                                        </div>
                                    </div>

                                    {isExpanded && (
                                        <div style={{ padding: '18px', borderTop: '1px solid var(--border-color)', background: 'rgba(0,0,0,0.06)' }}>
                                            <SpecBody
                                                spec={spec.spec}
                                                actionItems={spec.action_items}
                                                onToggleItem={(itemId) => handleToggleActionItem(spec, itemId)}
                                            />

                                            <div style={{ marginTop: '18px', paddingTop: '14px', borderTop: '1px solid var(--border-color)', display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
                                                {spec.status !== 'approved' && (
                                                    <button className="btn btn-primary" onClick={() => handleStatusChange(spec, 'approved')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', fontSize: '12.5px' }}>
                                                        <Check size={14} /> אשר תוכנית
                                                    </button>
                                                )}
                                                {spec.status !== 'rejected' && (
                                                    <button className="btn btn-secondary" onClick={() => handleStatusChange(spec, 'rejected')} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', fontSize: '12.5px', color: '#f59e0b' }}>
                                                        <X size={14} /> דחה
                                                    </button>
                                                )}
                                                <button className="btn btn-secondary" onClick={() => handleDelete(spec)} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '7px 14px', fontSize: '12.5px', color: '#ef4444', marginRight: 'auto' }}>
                                                    <Trash2 size={14} /> מחק
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            <p style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '20px', textAlign: 'center' }}>
                מודל: {PLANNER_MODEL_LABEL} · התוכניות המאושרות ישמשו בהמשך את סוכני הבנייה וה-QA (שלב 2).
            </p>
        </div>
    );
}

// --------------------------------------------------
// Renders a spec's body: summary, automation cards, action items, open questions.
// Shared between the fresh-draft preview and the saved-spec expander.
// --------------------------------------------------
function SpecBody({ spec, actionItems, onToggleItem, readOnlyItems }) {
    if (!spec) return null;
    const automations = spec.automations || [];
    const openQuestions = spec.open_questions || [];
    const items = actionItems || [];

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {spec.summary && (
                <p style={{ fontSize: '13.5px', color: 'var(--text-secondary)', lineHeight: '1.6', margin: 0 }}>{spec.summary}</p>
            )}

            {/* Automations */}
            {automations.length > 0 && (
                <div>
                    <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#a78bfa', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <Cpu size={14} /> אוטומציות מתוכננות ({automations.length})
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                        {automations.map((a, i) => {
                            const bt = BUILD_TYPE_LABELS[a.build_type] || null;
                            const cx = COMPLEXITY_LABELS[a.complexity] || null;
                            return (
                                <div key={i} style={{ border: '1px solid var(--border-color)', borderRadius: '8px', padding: '14px', background: 'rgba(255,255,255,0.01)' }}>
                                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '10px', flexWrap: 'wrap', marginBottom: '6px' }}>
                                        <strong style={{ fontSize: '13.5px', color: 'var(--text-light)' }}>{a.name}</strong>
                                        <div style={{ display: 'flex', gap: '6px' }}>
                                            {bt && <span style={{ fontSize: '10px', fontWeight: '600', padding: '2px 8px', borderRadius: '10px', background: `${bt.color}18`, color: bt.color }}>{bt.label}</span>}
                                            {cx && <span style={{ fontSize: '10px', fontWeight: '600', padding: '2px 8px', borderRadius: '10px', background: `${cx.color}18`, color: cx.color }}>{cx.label}</span>}
                                        </div>
                                    </div>
                                    {a.description && <p style={{ fontSize: '12.5px', color: 'var(--text-secondary)', margin: '0 0 8px 0', lineHeight: '1.5' }}>{a.description}</p>}
                                    {a.trigger && <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '4px' }}><strong>טריגר:</strong> {a.trigger}</div>}
                                    {Array.isArray(a.flow) && a.flow.length > 0 && (
                                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '4px' }}>
                                            <strong>זרימה:</strong>
                                            <ol style={{ margin: '4px 0 0 0', paddingRight: '18px', display: 'flex', flexDirection: 'column', gap: '2px' }}>
                                                {a.flow.map((s, si) => <li key={si}>{s}</li>)}
                                            </ol>
                                        </div>
                                    )}
                                    {Array.isArray(a.systems) && a.systems.length > 0 && (
                                        <div style={{ fontSize: '11.5px', color: 'var(--text-muted)', marginBottom: '4px', display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                                            <strong>מערכות:</strong>
                                            {a.systems.map((s, si) => <span key={si} style={{ fontSize: '10.5px', padding: '1px 7px', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', color: 'var(--text-secondary)' }}>{s}</span>)}
                                        </div>
                                    )}
                                    {a.custom_code_notes && (
                                        <div style={{ fontSize: '11.5px', color: '#f59e0b', marginTop: '6px', background: 'rgba(245,158,11,0.06)', padding: '6px 8px', borderRadius: '6px' }}>
                                            <strong>קוד נדרש:</strong> {a.custom_code_notes}
                                        </div>
                                    )}
                                    {a.estimated_runs_monthly ? (
                                        <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '6px' }}>הרצות חודשיות משוערות: ~{Number(a.estimated_runs_monthly).toLocaleString('he-IL')}</div>
                                    ) : null}
                                </div>
                            );
                        })}
                    </div>
                </div>
            )}

            {/* Action items */}
            {items.length > 0 && (
                <div>
                    <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#a78bfa', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <ListChecks size={14} /> משימות שאתה צריך לספק ({items.length})
                    </h4>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                        {items.map((it, i) => (
                            <div
                                key={it.id ?? i}
                                onClick={() => { if (!readOnlyItems && onToggleItem) onToggleItem(it.id ?? i); }}
                                style={{
                                    display: 'flex', alignItems: 'flex-start', gap: '10px', padding: '9px 12px', borderRadius: '6px',
                                    background: it.done ? 'rgba(16,185,129,0.06)' : 'rgba(255,255,255,0.02)',
                                    border: '1px solid var(--border-color)',
                                    cursor: (!readOnlyItems && onToggleItem) ? 'pointer' : 'default'
                                }}
                            >
                                <div style={{
                                    width: '16px', height: '16px', borderRadius: '4px', flexShrink: 0, marginTop: '1px',
                                    border: it.done ? 'none' : '1.5px solid var(--text-muted)',
                                    background: it.done ? '#10b981' : 'transparent',
                                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                                }}>
                                    {it.done && <Check size={11} style={{ color: '#fff' }} />}
                                </div>
                                <div style={{ flex: 1 }}>
                                    <span style={{ fontSize: '12.5px', color: it.done ? 'var(--text-muted)' : 'var(--text-secondary)', textDecoration: it.done ? 'line-through' : 'none' }}>{it.task}</span>
                                    {it.category && (
                                        <span style={{ fontSize: '10px', marginRight: '8px', padding: '1px 7px', borderRadius: '8px', background: 'rgba(139,92,246,0.1)', color: '#a78bfa' }}>
                                            {CATEGORY_LABELS[it.category] || it.category}
                                        </span>
                                    )}
                                </div>
                            </div>
                        ))}
                    </div>
                    {readOnlyItems && (
                        <p style={{ fontSize: '10.5px', color: 'var(--text-muted)', margin: '6px 0 0 0' }}>לאחר השמירה תוכל לסמן משימות כבוצעו.</p>
                    )}
                </div>
            )}

            {/* Open questions */}
            {openQuestions.length > 0 && (
                <div>
                    <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#f59e0b', margin: '0 0 10px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                        <HelpCircle size={14} /> שאלות פתוחות להבהרה מול הלקוח ({openQuestions.length})
                    </h4>
                    <ul style={{ margin: 0, paddingRight: '20px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        {openQuestions.map((q, i) => (
                            <li key={i} style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>{q}</li>
                        ))}
                    </ul>
                </div>
            )}
        </div>
    );
}
