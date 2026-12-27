import { useEffect, useState } from 'react';
import { CssBaseline, ThemeProvider } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { BrowserRouter } from 'react-router-dom';
import { ErrorBoundary } from './components/common/ErrorBoundary';
import { AppRouter } from './routes/AppRouter';
import { getAuthCallbacks, registerAuthCallbacks } from './services/authSessionBridge';
import { useAuthStore } from './stores/authStore';
import { krikbuzzTheme } from './theme/theme';

export function App() {
  const initializeAuth = useAuthStore((state) => state.initializeAuth);

  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10_000,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  useEffect(() => {
    const current = getAuthCallbacks();
    registerAuthCallbacks({
      ...current,
      onClearUserCaches: () => {
        queryClient.removeQueries({ queryKey: ['admin'] });
        queryClient.removeQueries({ queryKey: ['predictions', 'me'] });
        queryClient.removeQueries({ queryKey: ['push', 'status'] });
      },
    });
  }, [queryClient]);

  useEffect(() => {
    void initializeAuth();
  }, [initializeAuth]);

  useEffect(() => {
    const handleOnline = () => {
      if (useAuthStore.getState().status === 'error') {
        void useAuthStore.getState().retryInitialize();
      }
    };
    window.addEventListener('online', handleOnline);
    return () => {
      window.removeEventListener('online', handleOnline);
    };
  }, []);

  return (
    <ErrorBoundary>
      <ThemeProvider theme={krikbuzzTheme}>
        <CssBaseline />
        <QueryClientProvider client={queryClient}>
          <BrowserRouter>
            <AppRouter />
          </BrowserRouter>
        </QueryClientProvider>
      </ThemeProvider>
    </ErrorBoundary>
  );
}

export default App;
