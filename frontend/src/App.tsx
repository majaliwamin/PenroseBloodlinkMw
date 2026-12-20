import { Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, useAuth } from './auth/AuthContext';
import Layout from './components/Layout';
import LoginPage from './pages/LoginPage';
import DashboardPage from './modules/DashboardPage';
import InventoryPage from './modules/InventoryPage';
import RequestsPage from './modules/RequestsPage';
import MissionsPage from './modules/MissionsPage';
import TrackingPage from './modules/TrackingPage';
import ColdChainPage from './modules/ColdChainPage';
import HospitalsPage from './modules/HospitalsPage';
import AircraftPage from './modules/AircraftPage';
import AIDecisionPage from './modules/AIDecisionPage';
import ReportsPage from './modules/ReportsPage';
import AdminPage from './modules/AdminPage';
import AlertsPage from './modules/AlertsPage';

function Protected({children}:{children:JSX.Element}) {
  const { user, loading } = useAuth();
  if (loading) return <div style={{padding:40,color:'#666'}}>Loading…</div>;
  if (!user) return <Navigate to="/login" replace />;
  return children;
}

function AppRoutes() {
  const { user } = useAuth();
  return (
    <Routes>
      <Route path="/login" element={user ? <Navigate to="/" replace /> : <LoginPage />} />
      <Route path="/" element={<Protected><Layout /></Protected>}>
        <Route index element={<DashboardPage />} />
        <Route path="inventory" element={<InventoryPage />} />
        <Route path="requests" element={<RequestsPage />} />
        <Route path="missions" element={<MissionsPage />} />
        <Route path="tracking" element={<TrackingPage />} />
        <Route path="cold-chain" element={<ColdChainPage />} />
        <Route path="hospitals" element={<HospitalsPage />} />
        <Route path="aircraft" element={<AircraftPage />} />
        <Route path="ai" element={<AIDecisionPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="admin" element={<AdminPage />} />
        <Route path="alerts" element={<AlertsPage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}

export default function App() {
  return <AuthProvider><AppRoutes /></AuthProvider>;
}
