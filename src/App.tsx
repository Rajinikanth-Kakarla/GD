import { HashRouter, Route, Routes, Navigate } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Layout } from './components/Layout';
import { ToastViewport } from './components/Toast';
import { Home } from './pages/Home';
import { Projects } from './pages/Projects';
import { Community } from './pages/Community';
import { Dashboard } from './pages/Dashboard';
import { RewardStore } from './pages/RewardStore';
import { Tools } from './pages/Tools';
import { StudioHub } from './pages/StudioHub';

export default function App() {
  return (
    <ErrorBoundary>
      <AppProvider>
        <HashRouter>
          <Layout>
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/projects" element={<Projects />} />
              <Route path="/community" element={<Community />} />
              <Route path="/dashboard" element={<Dashboard />} />
              <Route path="/store" element={<RewardStore />} />
              <Route path="/tools" element={<Tools />} />
              <Route path="/studio" element={<StudioHub />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Layout>
          <ToastViewport />
        </HashRouter>
      </AppProvider>
    </ErrorBoundary>
  );
}
