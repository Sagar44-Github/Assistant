import '@app/ui/style.css';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createRoot } from 'react-dom/client';
import { ApiError } from './api.ts';
import { App } from './app.tsx';
import { Net } from './net.tsx';

const client = new QueryClient({ defaultOptions: { mutations: { networkMode: 'always' }, queries: {
  networkMode: 'always', staleTime: 30_000,
  retry: (n, e) => n < 3 && !(e instanceof ApiError && e.code !== 'OFFLINE'),
} } });

createRoot(document.getElementById('root')!).render(<Net><QueryClientProvider client={client}><App /></QueryClientProvider></Net>);
