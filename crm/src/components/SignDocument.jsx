/* ==========================================================================
   autoRI-studio CRM - Public Document E-Signature Page
   No login required - the unguessable sign token in the URL is the
   authorization. Rendered by App.jsx in place of the whole authenticated
   app whenever the URL has a ?sign=<token> query param.
   ========================================================================== */
import React, { useState, useEffect } from 'react';
import { FileText, Download, CheckCircle2, AlertTriangle, Loader } from 'lucide-react';
import { db } from '../services/db';

const TYPE_LABELS = {
    proposal: 'הצעת מחיר',
    contract: 'הסכם התקשרות',
    nda: 'הסכם סודיות (NDA)',
    spec: 'מסמך אפיון טכני',
    credentials: 'כרטיס גישות מאובטח',
    handover: 'פרוטוקול מסירה',
    sla: 'תנאי תחזוקה SLA',
    invoice: 'חשבונית מס'
};

export default function SignDocument({ token }) {
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [doc, setDoc] = useState(null);
    const [signerName, setSignerName] = useState('');
    const [agreed, setAgreed] = useState(false);
    const [submitting, setSubmitting] = useState(false);
    const [justSigned, setJustSigned] = useState(false);

    useEffect(() => {
        let ignore = false;
        async function load() {
            try {
                const data = await db.getDocumentForSigning(token);
                if (ignore) return;
                if (data.error) {
                    setError(data.error === 'not_found' ? 'קישור החתימה אינו תקין או שפג תוקפו.' : 'אירעה שגיאה בטעינת המסמך.');
                } else {
                    setDoc(data);
                }
            } catch (err) {
                if (!ignore) setError('אירעה שגיאה בטעינת המסמך. נסה לרענן את הדף.');
            } finally {
                if (!ignore) setLoading(false);
            }
        }
        load();
        return () => { ignore = true; };
    }, [token]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!signerName.trim() || !agreed) return;
        setSubmitting(true);
        setError(null);
        try {
            const result = await db.signDocument(token, signerName.trim());
            if (result.error === 'already_signed') {
                setDoc(prev => ({ ...prev, signed_at: result.signed_at, signed_by_name: prev.signed_by_name || signerName.trim() }));
            } else if (result.error) {
                setError('שם החתימה קצר מדי. אנא הזן שם מלא.');
            } else {
                setDoc(prev => ({ ...prev, signed_at: result.signed_at, signed_by_name: signerName.trim() }));
                setJustSigned(true);
            }
        } catch (err) {
            setError('שליחת החתימה נכשלה. נסה שוב.');
        } finally {
            setSubmitting(false);
        }
    };

    const wrapperStyle = {
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '24px',
        direction: 'rtl',
        textAlign: 'right',
        fontFamily: 'system-ui, -apple-system, sans-serif'
    };

    if (loading) {
        return (
            <div style={wrapperStyle}>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '16px', color: 'var(--text-secondary)' }}>
                    <Loader size={32} className="spin" style={{ color: '#8b5cf6' }} />
                    <span>טוען מסמך...</span>
                </div>
            </div>
        );
    }

    if (error && !doc) {
        return (
            <div style={wrapperStyle}>
                <div className="glass-card" style={{ maxWidth: '440px', padding: '32px', borderRadius: '16px', textAlign: 'center' }}>
                    <AlertTriangle size={40} style={{ color: '#ef4444', marginBottom: '12px' }} />
                    <h2 style={{ fontSize: '18px', color: 'var(--text-light)', marginBottom: '8px' }}>לא ניתן לטעון את המסמך</h2>
                    <p style={{ fontSize: '14px', color: 'var(--text-secondary)' }}>{error}</p>
                </div>
            </div>
        );
    }

    const alreadySigned = !!doc.signed_at;
    const typeLabel = TYPE_LABELS[doc.type] || doc.name || 'מסמך';

    return (
        <div style={wrapperStyle}>
            <div className="glass-card" style={{ maxWidth: '520px', width: '100%', padding: '32px', borderRadius: '16px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '8px' }}>
                    <FileText size={24} style={{ color: '#8b5cf6' }} />
                    <h1 style={{ fontSize: '20px', fontWeight: '800', color: 'var(--text-light)', margin: 0 }}>{typeLabel}</h1>
                </div>
                <p style={{ fontSize: '13px', color: 'var(--text-muted)', marginBottom: '20px' }}>
                    {doc.business_name ? `עבור: ${doc.business_name}` : ''}
                </p>

                {doc.file_url && (
                    <a
                        href={doc.file_url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="btn btn-secondary"
                        style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '8px', padding: '10px', marginBottom: '24px' }}
                    >
                        <Download size={16} />
                        צפה במסמך המלא
                    </a>
                )}

                {alreadySigned ? (
                    <div style={{ textAlign: 'center', padding: '20px 0' }}>
                        <CheckCircle2 size={40} style={{ color: '#10b981', marginBottom: '12px' }} />
                        <h3 style={{ fontSize: '16px', color: 'var(--text-light)', marginBottom: '6px' }}>
                            {justSigned ? 'תודה, המסמך נחתם בהצלחה!' : 'מסמך זה כבר נחתם'}
                        </h3>
                        <p style={{ fontSize: '13px', color: 'var(--text-secondary)' }}>
                            נחתם על ידי <strong>{doc.signed_by_name}</strong> בתאריך {new Date(doc.signed_at).toLocaleString('he-IL')}
                        </p>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
                        <div>
                            <label className="form-label" style={{ fontSize: '13px' }}>שם מלא לחתימה</label>
                            <input
                                type="text"
                                className="form-control"
                                value={signerName}
                                onChange={(e) => setSignerName(e.target.value)}
                                placeholder="הקלד את שמך המלא"
                                required
                                style={{ padding: '10px 12px' }}
                            />
                        </div>
                        <label style={{ display: 'flex', alignItems: 'flex-start', gap: '8px', fontSize: '13px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
                            <input
                                type="checkbox"
                                checked={agreed}
                                onChange={(e) => setAgreed(e.target.checked)}
                                style={{ marginTop: '3px', cursor: 'pointer' }}
                            />
                            <span>קראתי את המסמך המלא (בקישור למעלה) ואני מאשר/ת ומסכים/ה לתוכנו. אני מבין/ה שאישור זה מהווה חתימה אלקטרונית תקפה.</span>
                        </label>
                        {error && (
                            <div style={{ fontSize: '13px', color: '#ef4444' }}>{error}</div>
                        )}
                        <button
                            type="submit"
                            className="btn btn-primary"
                            disabled={submitting || !signerName.trim() || !agreed}
                            style={{ padding: '12px', fontWeight: '700' }}
                        >
                            {submitting ? 'שולח...' : 'אשר וחתום על המסמך'}
                        </button>
                    </form>
                )}
            </div>
        </div>
    );
}
