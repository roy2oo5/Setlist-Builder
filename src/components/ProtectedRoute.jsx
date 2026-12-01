import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getAdminToken, getAdminUser } from '../api/adminClient';

export default function ProtectedRoute({ requiredRole }) {
  const location = useLocation();
  const token = getAdminToken();
  const user = getAdminUser();
  if (!token || !user) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  if (user.role !== 'leader' && user.role !== 'admin') {
    return <Navigate to="/stage" replace />;
  }
  if (requiredRole === 'leader' && user.role !== 'leader') {
    return <Navigate to="/admin/songs" replace />;
  }
  return <Outlet />;
}
