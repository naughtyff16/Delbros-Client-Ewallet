import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { RouterProvider } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import '@fontsource-variable/inter';
import './index.css';
import { ToastProvider } from './lib/ui';
import { PortalAuthProvider } from './auth';
import { router } from './router';
import { loadAppConfig } from './lib/shared';
import { applyReleaseContacts } from './lib/api-client/portalAuth';
import { enableRemote } from './lib/api-client/remote';

const qc = new QueryClient({ defaultOptions: { queries: { staleTime: 30_000, retry: false, refetchOnWindowFocus: false } } });

// Approved release contacts (app-config.json) are applied before the first screen renders.
// API address: "apiBaseUrl" in app-config.json when present (changeable after deploy), else VITE_API_BASE_URL from .env.
// Set → every portal call goes to the real backend (Client_Portal_Backend); empty → in-browser mock.
void loadAppConfig()
  .then(async (cfg) => {
    applyReleaseContacts(cfg.releaseContacts);
    const apiBaseUrl = (cfg.apiBaseUrl ?? import.meta.env.VITE_API_BASE_URL ?? '').trim();
    if (apiBaseUrl) await enableRemote(apiBaseUrl).catch((e) => console.error('Portal API not reachable', e));
  })
  .finally(() => createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <QueryClientProvider client={qc}>
      <ToastProvider>
        <PortalAuthProvider>
          <RouterProvider router={router} />
        </PortalAuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  </StrictMode>,
));
