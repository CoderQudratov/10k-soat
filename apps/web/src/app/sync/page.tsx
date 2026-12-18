'use client';

import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { getOrCreateWebDeviceIdentifier } from '@/lib/api';
import { useApi } from '@/providers/app-providers';

export default function SyncPage() {
  const { client, queue } = useApi();
  const [syncLog, setSyncLog] = useState<string>('');

  const overviewQuery = useQuery({
    queryKey: ['analytics-overview'],
    queryFn: () => client.getAnalyticsOverview(),
  });

  const handleSync = async () => {
    try {
      const devRes = await client.registerDevice({
        deviceIdentifier: getOrCreateWebDeviceIdentifier(),
        platform: 'WEB',
        name: 'Web Verification Shell',
      });
      const pushRes = await queue.flush(devRes.data.id);
      const pullRes = await client.pullSync({ deviceId: devRes.data.id });
      setSyncLog(JSON.stringify({ pushRes, pullRes: pullRes.data }, null, 2));
    } catch (err) {
      setSyncLog(`Sync error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  return (
    <section>
      <h1>Sync & Analytics Verification</h1>
      <button type="button" onClick={handleSync}>
        Register Device & Run Push/Pull Sync
      </button>
      {syncLog ? <pre>{syncLog}</pre> : null}

      <h2>Analytics Overview</h2>
      {overviewQuery.data ? <pre>{JSON.stringify(overviewQuery.data.data, null, 2)}</pre> : null}
    </section>
  );
}
