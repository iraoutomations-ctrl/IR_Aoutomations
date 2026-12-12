/* ==========================================================================
   autoRI-studio CRM - Monthly Billing Report Component
   Read-only usage/overage review report - does NOT create real invoices or
   charge anyone. Intended for manual review before sending a payment request.
   ========================================================================== */
import React, { useState, useEffect } from 'react';
import { CreditCard, ChevronRight, ChevronLeft, Copy, Check, AlertTriangle, RefreshCw } from 'lucide-react';
import { db } from '../services/db';

export default function BillingReport() {
    const now = new Date();
    const [monthDate, setMonthDate] = useState(new Date(now.getFullYear(), now.getMonth(), 1));
    const [rows, setRows] = useState([]);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [copiedId, setCopiedId] = useState(null);

    const monthStartStr = () => {
        const y = monthDate.getFullYear();
        const m = String(monthDate.getMonth() + 1).padStart(2, '0');
        return `${y}-${m}-01`;
    };

    const loadData = async () => {
        setLoading(true);
        setError(null);
        try {
            const data = await db.getMonthlyBillingSummary(monthStartStr());
            setRows(data);
        } catch (err) {
            console.error('Error loading billing summary:', err);
            setError(err.message || 'שגיאה בטעינת דוח החיוב');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        loadData();
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [monthDate]);

    const changeMonth = (delta) => {
        setMonthDate(prev => new Date(prev.getFullYear(), prev.getMonth() + delta, 1));
    };

    const fmt = (n) => (Number(n) || 0).toLocaleString('he-IL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

    const grandTotal = rows.reduce((sum, r) => sum + Number(r.total_due || 0), 0);
    const monthLabel = monthDate.toLocaleDateString('he-IL', { month: 'long', year: 'numeric' });
    const isCurrentMonth = monthDate.getFullYear() === now.getFullYear() && monthDate.getMonth() === now.getMonth();

    // Group rows by client - a client can have several live automations, and
    // what matters for actually billing them is "what does THIS client owe
    // this month", not a flat list of automations with one business-wide total.
    const clientGroups = [];
    const groupIndexByLead = new Map();
    rows.forEach(row => {
        if (!groupIndexByLead.has(row.lead_id)) {
            groupIndexByLead.set(row.lead_id, clientGroups.length);
            clientGroups.push({ lead_id: row.lead_id, name: row.company || row.lead_name, automations: [] });
        }
        clientGroups[groupIndexByLead.get(row.lead_id)].automations.push(row);
    });
    clientGroups.forEach(g => {
        g.subtotal = g.automations.reduce((sum, r) => sum + Number(r.total_due || 0), 0);
    });
    clientGroups.sort((a, b) => a.name.localeCompare(b.name, 'he'));

    const handleCopySummary = (row) => {
        const text = `סיכום חיוב חודשי - ${monthLabel}\n` +
            `לקוח: ${row.company || row.lead_name}\n` +
            `אוטומציה: ${row.automation_name}\n` +
            `ריטיינר חודשי: ₪${fmt(row.monthly_maintenance)}\n` +
            `הרצות: ${row.runs_used.toLocaleString('he-IL')} מתוך ${row.runs_included.toLocaleString('he-IL')} כלולות` +
            (row.overage_runs > 0 ? `\nחריגה: ${row.overage_runs.toLocaleString('he-IL')} הרצות × ₪${row.overage_rate} = ₪${fmt(row.overage_cost)}` : '') +
            `\nסה"כ לחיוב: ₪${fmt(row.total_due)}`;
        navigator.clipboard.writeText(text).then(() => {
            setCopiedId(row.automation_id);
            setTimeout(() => setCopiedId(null), 2000);
        }).catch(() => {
            alert('ההעתקה נכשלה. ייתכן שהדפדפן חוסם גישה ללוח ההעתקה.');
        });
    };

    const handleCopyClientSummary = (group) => {
        const lines = [`סיכום חיוב חודשי - ${monthLabel}`, `לקוח: ${group.name}`, ''];
        group.automations.forEach(row => {
            lines.push(`• ${row.automation_name}: ריטיינר ₪${fmt(row.monthly_maintenance)}, הרצות ${row.runs_used.toLocaleString('he-IL')}/${row.runs_included.toLocaleString('he-IL')}` +
                (row.overage_runs > 0 ? `, חריגה ${row.overage_runs.toLocaleString('he-IL')} × ₪${row.overage_rate} = ₪${fmt(row.overage_cost)}` : '') +
                ` — סה"כ ₪${fmt(row.total_due)}`);
        });
        lines.push('', `סה"כ לחיוב הלקוח: ₪${fmt(group.subtotal)}`);
        navigator.clipboard.writeText(lines.join('\n')).then(() => {
            setCopiedId(`client-${group.lead_id}`);
            setTimeout(() => setCopiedId(null), 2000);
        }).catch(() => {
            alert('ההעתקה נכשלה. ייתכן שהדפדפן חוסם גישה ללוח ההעתקה.');
        });
    };

    return (
        <div className="roadmap-container fade-in" style={{ padding: '24px', maxWidth: '1400px', margin: '0 auto', direction: 'rtl', textAlign: 'right' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '20px', flexWrap: 'wrap', gap: '12px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                    <CreditCard size={32} className="text-violet" style={{ color: '#8b5cf6' }} />
                    <div>
                        <h1 style={{ fontSize: '24px', fontWeight: '800', color: 'var(--text-light)', margin: 0 }}>דוח חיוב חודשי (ריטיינר וחריגות)</h1>
                        <p style={{ fontSize: '13.5px', color: 'var(--text-muted)', margin: '4px 0 0 0' }}>
                            סקירת שימוש להכנת חשבונית ידנית - אינו מפיק חשבונית או מבצע חיוב בפועל.
                        </p>
                    </div>
                </div>
                <button className="btn btn-secondary" onClick={loadData} disabled={loading} style={{ display: 'flex', alignItems: 'center', gap: '6px', padding: '8px 14px' }}>
                    <RefreshCw size={14} className={loading ? 'spin' : ''} /> רענן
                </button>
            </div>

            <div style={{ padding: '12px 16px', borderRadius: '8px', background: 'rgba(245, 158, 11, 0.08)', border: '1px solid rgba(245, 158, 11, 0.2)', display: 'flex', gap: '10px', alignItems: 'flex-start', marginBottom: '20px' }}>
                <AlertTriangle size={16} style={{ color: '#f59e0b', flexShrink: 0, marginTop: '2px' }} />
                <span style={{ fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: '1.5' }}>
                    זהו דוח סקירה בלבד לשימוש בהכנת חיוב ידני. הוא לא שולח חשבונית, לא גובה תשלום, ולא נוגע ב-Stripe/סליקה - מיועד לתקופת ביניים עד להסדרת עוסק רשום וגבייה אוטומטית אמיתית.
                </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '16px', marginBottom: '20px' }}>
                <button className="btn btn-secondary btn-icon" onClick={() => changeMonth(-1)} title="חודש קודם">
                    <ChevronRight size={16} />
                </button>
                <span style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-light)', minWidth: '140px', textAlign: 'center' }}>{monthLabel}</span>
                <button className="btn btn-secondary btn-icon" onClick={() => changeMonth(1)} disabled={isCurrentMonth} title="חודש הבא">
                    <ChevronLeft size={16} />
                </button>
            </div>

            {isCurrentMonth && (
                <p style={{ textAlign: 'center', fontSize: '11.5px', color: 'var(--text-muted)', marginTop: '-14px', marginBottom: '20px' }}>
                    החודש הנוכחי עדיין באמצע - המספרים יגדלו עד סוף החודש.
                </p>
            )}

            {loading ? (
                <div style={{ textAlign: 'center', padding: '60px 0', color: 'var(--text-secondary)' }}>טוען...</div>
            ) : error ? (
                <div className="glass-card" style={{ padding: '20px', borderRadius: '10px', color: '#ef4444', textAlign: 'center' }}>{error}</div>
            ) : rows.length === 0 ? (
                <div className="glass-card" style={{ padding: '40px', borderRadius: '10px', textAlign: 'center', color: 'var(--text-muted)' }}>
                    אין אוטומציות פעילות (LIVE) עם נתוני שימוש לחודש זה.
                </div>
            ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
                    {/* Business-wide total across all clients, kept separate from
                        each client's own card below so the two numbers are never confused. */}
                    <div className="glass-card" style={{ padding: '16px 20px', borderRadius: '10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, rgba(139, 92, 246, 0.06), rgba(16, 185, 129, 0.03))' }}>
                        <span style={{ fontSize: '13.5px', fontWeight: '600', color: 'var(--text-light)' }}>סה"כ הכנסות צפויות מכל הלקוחות ({monthLabel})</span>
                        <span style={{ fontSize: '19px', fontWeight: '800', color: '#10b981' }}>₪{fmt(grandTotal)}</span>
                    </div>

                    {clientGroups.map(group => (
                        <div key={group.lead_id} className="glass-card" style={{ borderRadius: '10px', overflow: 'hidden' }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '14px 18px', borderBottom: '1px solid var(--border-color)', background: 'rgba(255,255,255,0.02)' }}>
                                <h3 style={{ fontSize: '15px', fontWeight: '700', color: 'var(--text-light)', margin: 0 }}>{group.name}</h3>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                                    <span style={{ fontSize: '15px', fontWeight: '800', color: '#10b981' }}>₪{fmt(group.subtotal)}</span>
                                    <button className="btn btn-secondary btn-icon" onClick={() => handleCopyClientSummary(group)} title="העתק סיכום חיוב הלקוח">
                                        {copiedId === `client-${group.lead_id}` ? <Check size={13} style={{ color: '#10b981' }} /> : <Copy size={13} />}
                                    </button>
                                </div>
                            </div>
                            <div style={{ overflowX: 'auto' }}>
                                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px', textAlign: 'right' }}>
                                    <thead>
                                        <tr style={{ borderBottom: '1px solid var(--border-color)', color: 'var(--text-muted)' }}>
                                            <th style={{ padding: '10px 14px', fontWeight: '600' }}>אוטומציה</th>
                                            <th style={{ padding: '10px 14px', fontWeight: '600', textAlign: 'center' }}>ריטיינר</th>
                                            <th style={{ padding: '10px 14px', fontWeight: '600', textAlign: 'center' }}>הרצות</th>
                                            <th style={{ padding: '10px 14px', fontWeight: '600', textAlign: 'center' }}>חריגה</th>
                                            <th style={{ padding: '10px 14px', fontWeight: '600', textAlign: 'center' }}>עלות חריגה</th>
                                            <th style={{ padding: '10px 14px', fontWeight: '700', textAlign: 'center', color: 'var(--text-light)' }}>סה"כ</th>
                                            <th style={{ padding: '10px 14px' }}></th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {group.automations.map(row => (
                                            <tr key={row.automation_id} style={{ borderBottom: '1px solid rgba(255,255,255,0.03)' }}>
                                                <td style={{ padding: '10px 14px', color: 'var(--text-secondary)' }}>{row.automation_name}</td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center', color: 'var(--text-secondary)' }}>₪{fmt(row.monthly_maintenance)}</td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center', color: 'var(--text-secondary)' }}>
                                                    {row.runs_used.toLocaleString('he-IL')} / {row.runs_included.toLocaleString('he-IL')}
                                                </td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center', color: row.overage_runs > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                                                    {row.overage_runs > 0 ? row.overage_runs.toLocaleString('he-IL') : '—'}
                                                </td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center', color: row.overage_runs > 0 ? '#f59e0b' : 'var(--text-muted)' }}>
                                                    {row.overage_runs > 0 ? `₪${fmt(row.overage_cost)}` : '—'}
                                                </td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center', fontWeight: '700', color: '#10b981' }}>₪{fmt(row.total_due)}</td>
                                                <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                                                    <button className="btn btn-secondary btn-icon" onClick={() => handleCopySummary(row)} title="העתק סיכום האוטומציה">
                                                        {copiedId === row.automation_id ? <Check size={13} style={{ color: '#10b981' }} /> : <Copy size={13} />}
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
