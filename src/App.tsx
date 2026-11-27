import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { PrivacyProvider } from './context/PrivacyContext';
import { Layout } from './components/Layout';
import { DashboardPage } from './pages/DashboardPage';
import { RulesPage } from './pages/RulesPage';
import { ActivityPage } from './pages/ActivityPage';
import { PrivacySecurityPage } from './pages/PrivacySecurityPage';

export default function App() {
  return (
    <BrowserRouter>
      <PrivacyProvider>
        <Layout>
          <Routes>
            <Route path="/" element={<DashboardPage />} />
            <Route path="/rules" element={<RulesPage />} />
            <Route path="/activity" element={<ActivityPage />} />
            <Route path="/privacy" element={<PrivacySecurityPage />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </PrivacyProvider>
    </BrowserRouter>
  );
}
