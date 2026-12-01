import React from 'react';
import { Navigate, Outlet, useLocation } from 'react-router-dom';
import { getAdminToken, getAdminUser } from '../api/adminClient';

export default function ProtectedRoute() {
  const location = useLocation();
  const token = getAdminToken();
  const user = getAdminUser();
  if (!token || !user) {
    return <Navigate to="/admin/login" replace state={{ from: location.pathname }} />;
  }
  if (user.role !== 'leader') {
    return <Navigate to="/stage" replace />;
  }
  return <Outlet />;
}
