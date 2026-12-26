import React, { Suspense, lazy } from 'react';
import { BrowserRouter as Router, Routes, Route } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { AppProvider } from './context/AppContext';
import ErrorBoundary from './components/ErrorBoundary';
import Navbar from './components/Navbar';
import ServerWakeBanner from './components/ServerWakeBanner';
import HistorySidebar from './components/HistorySidebar';
import Footer from './components/Footer';
import Home from './pages/Home';

const Analyze = lazy(() => import('./pages/Analyze'));
const Generate = lazy(() => import('./pages/Generate'));
const History = lazy(() => import('./pages/History'));
const Auth = lazy(() => import('./pages/Auth'));
const Privacy = lazy(() => import('./pages/Privacy'));
const Terms = lazy(() => import('./pages/Terms'));
const NotFound = lazy(() => import('./pages/NotFound'));

function RouteLoader() {
  return (
    <div className="min-h-[60vh] flex items-center justify-center text-xs font-mono text-mutedMain uppercase tracking-widest">
      Loading workspace...
    </div>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <AppProvider>
        <ErrorBoundary>
          <Router>
            <div className="relative min-h-screen bg-background text-textMain flex flex-col max-w-full overflow-x-hidden">
              <Navbar />
              <ServerWakeBanner />
              <HistorySidebar />
              <main className="flex-grow w-full max-w-full flex flex-col">
                <Suspense fallback={<RouteLoader />}>
                  <Routes>
                    <Route path="/" element={<Home />} />
                    <Route path="/analyze" element={<Analyze />} />
                    <Route path="/generate" element={<Generate />} />
                    <Route path="/history" element={<History />} />
                    <Route path="/auth" element={<Auth />} />
                    <Route path="/forgot-password" element={<Auth initialMode="forgot_email" />} />
                    <Route path="/privacy" element={<Privacy />} />
                    <Route path="/terms" element={<Terms />} />
                    <Route path="*" element={<NotFound />} />
                  </Routes>
                </Suspense>
              </main>
              <Footer />
            </div>
          </Router>
        </ErrorBoundary>
      </AppProvider>
    </MotionConfig>
  );
}
