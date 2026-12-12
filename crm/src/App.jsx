import React, { useState, useEffect, useRef } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import KanbanBoard from './components/KanbanBoard';
import LeadsList from './components/LeadsList';
import Projects from './components/Projects';
import Settings from './components/Settings';
import PricingCalculator from './components/PricingCalculator';
import LeadDetailsModal from './components/LeadDetailsModal';
import AddLeadModal from './components/AddLeadModal';
import Documentation from './components/Documentation';
import Roadmap from './components/Roadmap';
import ServerMonitor from './components/ServerMonitor';
import DatabaseMonitor from './components/DatabaseMonitor';
import BillingReport from './components/BillingReport';
import PlannerAgent from './components/PlannerAgent';
import Auth from './components/Auth';
import SignDocument from './components/SignDocument';
import { db } from './services/db';

export default function App() {
    // Public document-signing link (?sign=<token>) - the client signing a
    // contract is never logged into the CRM. Read once; all hooks below must
    // still run unconditionally on every render regardless of this value.
    const [signToken] = useState(() => new URLSearchParams(window.location.search).get('sign'));

    const [user, setUser] = useState(null);
    const [authLoading, setAuthLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('dashboard');
    const [selectedLeadId, setSelectedLeadId] = useState(null);
    const [showAddLeadModal, setShowAddLeadModal] = useState(false);
    // Key used to force re-render components on data updates
    const [refreshTrigger, setRefreshTrigger] = useState(0);
    const [alerts, setAlerts] = useState([]);
    const [liveAnnouncement, setLiveAnnouncement] = useState('');
    // null = no baseline established yet (still loading, or just logged in/out).
    // Comparing against the *fetched* snapshot (not React's `alerts` state)
    // avoids a false "new alert" announcement from the empty initial render
    // that happens before the first fetch resolves.
    const prevAlertIdsRef = useRef(null);

    // Listen to authentication changes
    useEffect(() => {
        const unsubscribe = db.onAuthStateChange((currentUser) => {
            setUser(currentUser);
            setAuthLoading(false);
        });
        return () => {
            if (typeof unsubscribe === 'function') unsubscribe();
        };
    }, []);

    const handleSelectLead = (id) => {
        setSelectedLeadId(id);
    };

    const handleLeadUpdated = () => {
        setRefreshTrigger(prev => prev + 1);
    };

    // Load alerts on mount and when refreshTrigger changes. Skipped while logged
    // out so no data loads before auth resolves or after logout, and guarded
    // against out-of-order responses so a slower, older request can't overwrite
    // a newer one.
    useEffect(() => {
        if (!user) {
            setAlerts([]);
            prevAlertIdsRef.current = null; // re-arm so the next login doesn't announce the backlog
            return;
        }
        let ignore = false;
        async function loadAlerts() {
            try {
                const data = await db.getSystemAlerts();
                if (ignore) return;
                if (prevAlertIdsRef.current === null) {
                    // First load after mount/login - this is the existing backlog,
                    // not new arrivals, so just record it as the baseline.
                    prevAlertIdsRef.current = new Set(data.map(a => a.id));
                } else {
                    const currentIds = new Set(data.map(a => a.id));
                    const newAlerts = data.filter(a => !a.read && !prevAlertIdsRef.current.has(a.id));
                    prevAlertIdsRef.current = currentIds;
                    if (newAlerts.length === 1) {
                        setLiveAnnouncement(`התראה חדשה: ${newAlerts[0].title}`);
                    } else if (newAlerts.length > 1) {
                        setLiveAnnouncement(`${newAlerts.length} התראות חדשות התקבלו`);
                    }
                }
                setAlerts(data);
            } catch (err) {
                console.error("Error loading alerts:", err);
            }
        }
        loadAlerts();
        return () => {
            ignore = true;
        };
        // Depend on user?.id (a stable primitive), not the user object itself -
        // Supabase hands onAuthStateChange a new object reference on every auth
        // event (including harmless token refreshes), which would otherwise
        // retrigger this effect even though the logged-in user hasn't changed.
    }, [user?.id, refreshTrigger]);

    // Listen for real-time changes on database/local tables to sync UI instantly.
    // Only subscribed while logged in, and torn down on logout so no background
    // reads/channels stay open for a session with no authenticated user.
    useEffect(() => {
        if (!user) return;
        const tables = ['leads', 'tasks', 'notes', 'automations', 'bugs', 'system_alerts', 'automation_runs'];
        const cleanups = tables.map(table =>
            db.subscribeChanges(table, () => {
                handleLeadUpdated();
            })
        );

        return () => {
            cleanups.forEach(cleanup => {
                try {
                    cleanup();
                } catch (e) {
                    console.error("Error during real-time cleanup:", e);
                }
            });
        };
        // Same reasoning as the alerts effect above: key off user?.id, not the
        // user object, so a token refresh doesn't tear down and reopen every
        // realtime channel for no reason.
    }, [user?.id]);

    const handleMarkAlertRead = async (id) => {
        try {
            await db.markAlertAsRead(id);
            setAlerts(prev => prev.map(a => a.id === id ? { ...a, read: true } : a));
        } catch (err) {
            console.error("Error marking alert as read:", err);
        }
    };

    const handleMarkAllAlertsRead = async () => {
        try {
            await db.markAllAlertsAsRead();
            setAlerts(prev => prev.map(a => ({ ...a, read: true })));
        } catch (err) {
            console.error("Error marking all alerts as read:", err);
        }
    };

    const handleDeleteAlert = async (id) => {
        try {
            await db.deleteSystemAlert(id);
            setAlerts(prev => prev.filter(a => a.id !== id));
        } catch (err) {
            console.error("Error deleting alert:", err);
        }
    };

    const handleDeleteAllAlerts = async () => {
        try {
            await db.deleteAllSystemAlerts();
            setAlerts([]);
        } catch (err) {
            console.error("Error deleting all alerts:", err);
        }
    };

    const unreadCount = alerts.filter(a => !a.read).length;

    // Render active tab view
    const renderContent = () => {
        switch (activeTab) {
            case 'dashboard':
                return (
                    <Dashboard 
                        key="dashboard"
                        refreshTrigger={refreshTrigger}
                        onSelectLead={handleSelectLead} 
                        activeTab={activeTab}
                        alerts={alerts}
                    />
                );
            case 'kanban':
                return (
                    <KanbanBoard 
                        key="kanban"
                        refreshTrigger={refreshTrigger}
                        onSelectLead={handleSelectLead} 
                        activeTab={activeTab}
                        onAddLead={() => setShowAddLeadModal(true)}
                    />
                );
            case 'leads':
                return (
                    <LeadsList 
                        key="leads"
                        refreshTrigger={refreshTrigger}
                        onSelectLead={handleSelectLead} 
                        activeTab={activeTab}
                        onAddLead={() => setShowAddLeadModal(true)}
                    />
                );
            case 'projects':
                return (
                    <Projects 
                        key="projects" 
                        onSelectLead={handleSelectLead} 
                        activeTab={activeTab}
                        onLeadUpdated={handleLeadUpdated}
                    />
                );
            case 'calculator':
                return <PricingCalculator />;
            case 'docs':
                return <Documentation />;
            case 'roadmap':
                return <Roadmap />;
            case 'server_monitor':
                return <ServerMonitor />;
            case 'database_monitor':
                return <DatabaseMonitor />;
            case 'billing':
                return <BillingReport />;
            case 'planner':
                return <PlannerAgent />;
            case 'settings':
                return <Settings />;
            default:
                return <Dashboard onSelectLead={handleSelectLead} activeTab={activeTab} alerts={alerts} />;
        }
    };

    if (signToken) {
        return <SignDocument token={signToken} />;
    }

    if (authLoading) {
        return (
            <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                minHeight: '100vh',
                backgroundColor: '#0a0b10',
                color: '#f3f4f6',
                fontFamily: 'system-ui, sans-serif'
            }}>
                <div style={{ textAlign: 'center' }}>
                    <div style={{
                        width: '40px',
                        height: '40px',
                        border: '4px solid rgba(139, 92, 246, 0.1)',
                        borderTopColor: '#8b5cf6',
                        borderRadius: '50%',
                        margin: '0 auto 16px auto',
                        animation: 'spin 1s linear infinite'
                    }}></div>
                    <p style={{ color: '#9ca3af', fontSize: '14px' }}>בודק חיבור מאובטח...</p>
                </div>
                <style>{`
                    @keyframes spin {
                        to { transform: rotate(360deg); }
                    }
                `}</style>
            </div>
        );
    }

    if (!user) {
        return <Auth />;
    }

    return (
        <div className="app-container">
            <div role="status" aria-live="polite" className="sr-only">{liveAnnouncement}</div>

            {/* Sidebar Navigation */}
            <Sidebar 
                activeTab={activeTab} 
                setActiveTab={setActiveTab} 
                alerts={alerts}
                unreadCount={unreadCount}
                onMarkAlertRead={handleMarkAlertRead}
                onMarkAllAlertsRead={handleMarkAllAlertsRead}
                onDeleteAlert={handleDeleteAlert}
                onDeleteAllAlerts={handleDeleteAllAlerts}
            />

            {/* Main Section */}
            <main className="main-content">
                {renderContent()}
            </main>

            {/* Expanded Lead Card Modal */}
            {selectedLeadId && (
                <LeadDetailsModal
                    leadId={selectedLeadId}
                    onClose={() => setSelectedLeadId(null)}
                    onLeadUpdated={handleLeadUpdated}
                />
            )}

            {/* Add Lead Manually Modal */}
            {showAddLeadModal && (
                <AddLeadModal
                    onClose={() => setShowAddLeadModal(false)}
                    onLeadAdded={handleLeadUpdated}
                />
            )}
        </div>
    );
}
