import { Suspense, lazy } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { AppLayout } from './components/Layout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';

const BloodInventoryPage = lazy(() => import('./pages/BloodInventory').then((m) => ({ default: m.BloodInventoryPage })));
const DeliveryRequestsPage = lazy(() => import('./pages/DeliveryRequests').then((m) => ({ default: m.DeliveryRequestsPage })));
const MissionsPage = lazy(() => import('./pages/Missions').then((m) => ({ default: m.MissionsPage })));
const LiveTrackingPage = lazy(() => import('./pages/LiveTracking').then((m) => ({ default: m.LiveTrackingPage })));
const ColdChainPage = lazy(() => import('./pages/ColdChain').then((m) => ({ default: m.ColdChainPage })));
const HospitalsPage = lazy(() => import('./pages/Hospitals').then((m) => ({ default: m.HospitalsPage })));
const AircraftPage = lazy(() => import('./pages/Aircraft').then((m) => ({ default: m.AircraftPage })));
const GaragePage = lazy(() => import('./pages/Garage').then((m) => ({ default: m.GaragePage })));
const AIIntelligencePage = lazy(() => import('./pages/AIIntelligence').then((m) => ({ default: m.AIIntelligencePage })));
const ReportsPage = lazy(() => import('./pages/Reports').then((m) => ({ default: m.ReportsPage })));
const AdministrationPage = lazy(() => import('./pages/Administration').then((m) => ({ default: m.AdministrationPage })));
const EvidenceCenterPage = lazy(() => import('./pages/EvidenceCenter').then((m) => ({ default: m.EvidenceCenterPage })));
const MobileSimulatorPage = lazy(() => import('./pages/MobileSimulator').then((m) => ({ default: m.MobileSimulatorPage })));
const MobileConnectPage = lazy(() => import('./pages/MobileConnect').then((m) => ({ default: m.MobileConnectPage })));
const VirtualFlightPage = lazy(() => import('./pages/VirtualFlight').then((m) => ({ default: m.VirtualFlightPage })));

function RouteFallback() {
  return (
    <div className="boot" style={{ minHeight: '40vh' }}>
      <div className="spinner" />
      <span>Loading?</span>
    </div>
  );
}

function RequireAuth() {
  const { user, loading, publicDemo, developmentMode } = useAuth();
  if (loading) {
    return (
      <div className="boot">
        <div className="spinner" />
        <span>Loading Penrose BloodlinkMw?</span>
      </div>
    );
  }
  if (!user && publicDemo) return <div className="boot" role="alert">Public DEMO unavailable. Please reload.</div>;
  if (!user && developmentMode) return <div className="boot" role="alert">Development workspace unavailable. Please restart the development server.</div>;
  if (!user) return <Navigate to="/login" replace />;
  return <AppLayout />;
}

function LoginRoute() {
  const { loading, publicDemo, developmentMode } = useAuth();
  if (loading) return <div className="boot"><div className="spinner" /><span>Loading Penrose BloodlinkMw?</span></div>;
  return publicDemo || developmentMode ? <Navigate to="/" replace /> : <LoginPage />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
        <Suspense fallback={<RouteFallback />}>
          <Routes>
            <Route path="/login" element={<LoginRoute />} />
            <Route path="/mobile-connect" element={<MobileConnectPage />} />
            <Route element={<RequireAuth />}>
              <Route path="/" element={<DashboardPage />} />
              <Route path="/inventory" element={<BloodInventoryPage />} />
              <Route path="/requests" element={<DeliveryRequestsPage />} />
              <Route path="/missions" element={<MissionsPage />} />
              <Route path="/tracking" element={<LiveTrackingPage />} />
              <Route path="/cold-chain" element={<ColdChainPage />} />
              <Route path="/hospitals" element={<HospitalsPage />} />
              <Route path="/aircraft" element={<AircraftPage />} />
              <Route path="/garage" element={<GaragePage />} />
              <Route path="/ai" element={<AIIntelligencePage />} />
              <Route path="/reports" element={<ReportsPage />} />
              <Route path="/administration" element={<AdministrationPage />} />
              <Route path="/evidence" element={<EvidenceCenterPage />} />
              <Route path="/mobile-simulator" element={<MobileSimulatorPage />} />
              <Route path="/virtual-flight" element={<VirtualFlightPage />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Route>
          </Routes>
        </Suspense>
      </BrowserRouter>
    </AuthProvider>
  );
}
