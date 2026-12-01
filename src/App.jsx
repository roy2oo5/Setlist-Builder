import React, { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import ProtectedRoute from './components/ProtectedRoute';
import NoticeHost from './components/NoticeHost';
import RouteLoading from './components/RouteLoading';
import AppErrorBoundary from './components/AppErrorBoundary';

// Each area of the app is its own download. A band member opening Stage View
// at a gig never fetches the admin screens, and the admin console does not
// carry the stage player. index.html preloads the chunk for the opening URL
// (see vite.config.js), so splitting adds no extra round trip.
const lazyNamed = (load, name) => lazy(() => load().then((module) => ({ default: module[name] })));
const StageView = lazy(() => import('./pages/StageView'));
const LoginPage = lazyNamed(() => import('./admin/LoginPage'), 'LoginPage');
const Workspace = lazyNamed(() => import('./admin/Workspace'), 'Workspace');
const ViewSongPage = lazyNamed(() => import('./admin/ViewSongPage'), 'ViewSongPage');

export default function App() {
  return (
    <BrowserRouter>
      <AppErrorBoundary>
      <Suspense fallback={<RouteLoading />}>
        <Routes>
          <Route path="/stage" element={<StageView />} />
          <Route path="/admin/login" element={<LoginPage onUnlock={() => window.location.assign('/admin/songs')} />} />
          <Route element={<ProtectedRoute requiredRole="leader" />}>
            <Route path="/admin/members" element={<Workspace />} />
          </Route>
          <Route element={<ProtectedRoute />}>
            {/* The setlist picker (/admin/stage) is a workspace page; only the
                full-screen player is its own screen. */}
            <Route path="/admin/stage/:setlistId" element={<ViewSongPage />} />
            <Route path="/admin/*" element={<Workspace />} />
          </Route>
          <Route path="*" element={<Navigate to="/admin/login" replace />} />
        </Routes>
      </Suspense>
      </AppErrorBoundary>
      <NoticeHost />
    </BrowserRouter>
  );
}
