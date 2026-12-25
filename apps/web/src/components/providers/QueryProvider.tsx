'use client';

import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useEffect, useState } from 'react';
import { registerQueryClient } from '@/lib/auth/session-sync';
import { isApiError } from '@/lib/http/api';

export function QueryProvider({ children }: { children: React.ReactNode }) {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            // A 4xx will not change on retry.
            retry: (count, error) => !(isApiError(error) && error.status >= 400 && error.status < 500) && count < 1,
          },
        },
      }),
  );
  // Lets an expired session clear account data before any sign-in in this tab.
  useEffect(() => registerQueryClient(client), [client]);
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

export default QueryProvider;
