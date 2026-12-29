import '@app/ui/style.css';
import { Button, Page } from '@app/ui';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { Component, type ReactNode } from 'react';
import { createRoot } from 'react-dom/client';
import { ApiError } from './api.ts';
import { App } from './app.tsx';

const client = new QueryClient({ defaultOptions: { mutations: { networkMode: 'always' }, queries: {
  networkMode: 'always', staleTime: 30_000,
  retry: (n, e) => n < 3 && !(e instanceof ApiError && e.code !== 'OFFLINE'),
} } });

class Net extends Component<{ children: ReactNode }, { broken: boolean }> {
  override state = { broken: false };
  static getDerivedStateFromError = () => ({ broken: true });
  override render() {
    return this.state.broken ? <Page look="bare" head={<><h1>Something broke</h1><p className="small">Your data is safe. Load the app again.</p></>}><Button look="main" onClick={() => location.reload()}>Load again</Button></Page> : this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(<Net><QueryClientProvider client={client}><App /></QueryClientProvider></Net>);
