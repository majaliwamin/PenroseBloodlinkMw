import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './lib/auth';
import { AppLayout } from './components/Layout';
import { LoginPage } from './pages/Login';
import { DashboardPage } from './pages/Dashboard';
import { BloodInventoryPage } from './pages/BloodInventory';
import { DeliveryRequestsPage } from './pages/DeliveryRequests';
import { MissionsPage } from './pages/Missions';
import { LiveTrackingPage } from './pages/LiveTracking';
import { ColdChainPage } from './pages/ColdChain';
import { HospitalsPage } from './pages/Hospitals';
import { AircraftPage } from './pages/Aircraft';
import { GaragePage } from './pages/Garage';
import { AIIntelligencePage } from './pages/AIIntelligence';
import { ReportsPage } from './pages/Reports';
import { AdministrationPage } from './pages/Administration';
import { EvidenceCenterPage } from './pages/EvidenceCenter';
import { MobileSimulatorPage } from './pages/MobileSimulator';
import { MobileConnectPage } from './pages/MobileConnect';
import { VirtualFlightPage } from './pages/VirtualFlight';

function RequireAuth() {
  const { user, loading, publicDemo, developmentMode } = useAuth();
  if (loading) {
    return (
      <div className="boot">
        <div className="spinner" />
        <span>Loading Penrose BloodlinkMw…</span>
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
  if (loading) return <div className="boot"><div className="spinner" /><span>Loading Penrose BloodlinkMw…</span></div>;
  return publicDemo || developmentMode ? <Navigate to="/" replace /> : <LoginPage />;
}

export function App() {
  return (
    <AuthProvider>
      <BrowserRouter>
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
      </BrowserRouter>
    </AuthProvider>
  );
}
