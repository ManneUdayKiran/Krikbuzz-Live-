import { Navigate } from 'react-router-dom';

export function AdminBoundaryPage() {
  return <Navigate to="/admin" replace />;
}
