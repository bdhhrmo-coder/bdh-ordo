// Routes, sign-in gate, and global overlays.
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useState } from 'react';
import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import ConnectionBanner from './components/layout/ConnectionBanner';
import Shell from './components/layout/Shell';
import { SessionProvider, useSession } from './lib/session';
import AdminPage from './pages/AdminPage';
import AuditPage from './pages/AuditPage';
import ChangePassword from './pages/ChangePassword';
import DashboardPage from './pages/DashboardPage';
import LoginPage from './pages/LoginPage';
import ProjectDetailPage from './pages/projects/ProjectDetailPage';
import ProjectForm from './pages/projects/ProjectForm';
import ProjectsPage from './pages/projects/ProjectsPage';
import QmsPage from './pages/qms/QmsPage';
import QmsReport from './pages/qms/QmsReport';
import { CatchupPrint, EquipmentPrint, IncidentPrint, KpiPrint, ProvidersPrint, FindingsPrint, LicensesPrint, ObligationsPrint, RoaPrint } from './pages/qms/RegisterPrint';
import DocumentDrawer from './pages/register/DocumentDrawer';
import DocumentForm from './pages/register/DocumentForm';
import RegisterPage from './pages/register/RegisterPage';

function Toasts() {
  const { toasts, closeToast } = useSession();
  return (
    <div className="fixed z-[80] bottom-4 right-4 left-4 sm:left-auto flex flex-col gap-2 items-end pointer-events-none" aria-live="polite">
      {toasts.map(t => (
        <div key={t.id} role={t.tone === 'error' ? 'alert' : 'status'} className={`pointer-events-auto flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm shadow-lg anim-pop max-w-md ${t.tone === 'ok' ? 'bg-ink text-white dark:bg-pebble dark:text-night' : 'bg-rose-700 text-white'}`}>
          {t.tone === 'ok' ? <CheckCircle2 className="w-4 h-4 shrink-0 text-pebble dark:text-brand" /> : <AlertCircle className="w-4 h-4 shrink-0" />}<span>{t.text}</span>
          {t.tone === 'error' && <button className="press -mr-1.5 rounded p-1 hover:bg-white/20 focus:outline-none focus-visible:ring-2 focus-visible:ring-white" aria-label="Close message" onClick={() => closeToast(t.id)}><X className="w-4 h-4" /></button>}
        </div>
      ))}
    </div>
  );
}

function Gate() {
  const { me, is } = useSession();
  const [newDoc, setNewDoc] = useState(false);
  const [newProject, setNewProject] = useState(false);
  const [pw, setPw] = useState(false);
  const [docId, setDocId] = useState<string | null>(null);

  if (!me) return <LoginPage />;
  if (me.must_change_password) return <div className="min-h-screen bg-slate-50 dark:bg-night"><ChangePassword forced onClose={() => undefined} /></div>;

  const docs = is('admin', 'hrmo', 'pacd', 'viewer');
  const projects = is('admin', 'hrmo', 'viewer', 'lead', 'qms', 'owner');
  const qms = is('admin', 'hrmo', 'qms', 'viewer', 'owner');
  return (
    <HashRouter>
      <Shell onNewDocument={() => setNewDoc(true)} onChangePassword={() => setPw(true)}>
        <Routes>
          <Route path="/" element={<DashboardPage onOpenDoc={setDocId} />} />
          {docs && <Route path="/register" element={<RegisterPage onOpen={setDocId} />} />}
          {projects && <Route path="/projects" element={<ProjectsPage onNew={() => setNewProject(true)} />} />}
          {projects && <Route path="/projects/:id" element={<ProjectDetailPage />} />}
          {qms && <Route path="/qms" element={<QmsPage />} />}
          {qms && <Route path="/qms/report" element={<QmsReport />} />}
          {qms && <Route path="/qms/registers/roa/print" element={<RoaPrint />} />}
          {qms && <Route path="/qms/registers/catchup/print" element={<CatchupPrint />} />}
          {qms && <Route path="/qms/registers/obligations/print" element={<ObligationsPrint />} />}
          {qms && <Route path="/qms/registers/licenses/print" element={<LicensesPrint />} />}
          {qms && <Route path="/qms/registers/kpis/print" element={<KpiPrint />} />}
          {qms && <Route path="/qms/registers/incidents/print" element={<IncidentPrint />} />}
          {qms && <Route path="/qms/registers/equipment/print" element={<EquipmentPrint />} />}
          {qms && <Route path="/qms/registers/providers/print" element={<ProvidersPrint />} />}
          {qms && <Route path="/qms/registers/findings/print" element={<FindingsPrint />} />}
          {is('admin', 'hrmo', 'viewer', 'qms') && <Route path="/audit" element={<AuditPage />} />}
          {is('admin') && <Route path="/admin" element={<AdminPage />} />}
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Shell>
      {newDoc && <DocumentForm onClose={() => setNewDoc(false)} onSaved={d => setDocId(d.masked ? null : d.id)} />}
      {newProject && <ProjectForm onClose={() => setNewProject(false)} onSaved={id => { window.location.hash = `#/projects/${id}`; }} />}
      {docId && <DocumentDrawer id={docId} onClose={() => setDocId(null)} />}
      {pw && <ChangePassword onClose={() => setPw(false)} />}
    </HashRouter>
  );
}

export default function App() {
  return (
    <SessionProvider>
      <Gate />
      <Toasts />
      <ConnectionBanner />
    </SessionProvider>
  );
}
