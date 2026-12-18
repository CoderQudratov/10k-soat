'use client';

import { useQuery } from '@tanstack/react-query';
import { API_BASE_URL } from '@/lib/api';
import { useApi } from '@/providers/app-providers';

export default function HomePage() {
  const { client } = useApi();

  const meQuery = useQuery({
    queryKey: ['me'],
    queryFn: () => client.getMe(),
    retry: false,
  });

  const activeQuery = useQuery({
    queryKey: ['active-session'],
    queryFn: () => client.getActiveSession(),
    enabled: Boolean(meQuery.data),
  });

  return (
    <section>
      <h1>10K SOAT Technical Verification Shell</h1>
      <p>
        API Base URL: <code>{API_BASE_URL}</code>
      </p>
      <p>
        Note: 10,000 hours is a customizable tracking benchmark, not a scientific guarantee of
        mastery.
      </p>

      <h2>Authentication Status</h2>
      {meQuery.isLoading && <p>Checking session...</p>}
      {meQuery.isError && <p>Not authenticated. Visit Auth page to register or log in.</p>}
      {meQuery.data ? (
        <pre>{JSON.stringify(meQuery.data.data, null, 2)}</pre>
      ) : null}

      <h2>Active Focus Session</h2>
      {activeQuery.data ? (
        <pre>{JSON.stringify(activeQuery.data.data, null, 2)}</pre>
      ) : (
        <p>No active session.</p>
      )}
    </section>
  );
}
