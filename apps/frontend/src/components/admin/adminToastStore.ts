import { createContext, useContext } from 'react';

export interface AdminToastContextValue {
  showToast: (message: string, severity?: 'success' | 'error' | 'info' | 'warning') => void;
}

export const AdminToastContext = createContext<AdminToastContextValue>({
  showToast: () => {},
});

export function useAdminToast() {
  return useContext(AdminToastContext);
}
