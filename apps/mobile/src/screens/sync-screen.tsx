import { useState } from 'react';
import { Button, Platform, ScrollView, StyleSheet, Text } from 'react-native';
import { mobileApiClient, mobileSyncQueue } from '@/lib/api';
import { getOrCreateMobileDeviceIdentifier } from '@/lib/sync-storage';

export function SyncScreen() {
  const [output, setOutput] = useState('');
  const platform = Platform.OS === 'ios' ? 'IOS' : Platform.OS === 'android' ? 'ANDROID' : 'WEB';

  const runSync = async () => {
    try {
      const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
      const dev = await mobileApiClient.registerDevice({
        deviceIdentifier,
        platform,
        name: `Mobile (${Platform.OS})`,
      });
      const push = await mobileSyncQueue.flush(dev.data.id);
      const pull = await mobileApiClient.pullSync({ deviceId: dev.data.id });
      setOutput(JSON.stringify({ push, pull: pull.data }, null, 2));
    } catch (err) {
      setOutput(err instanceof Error ? err.message : 'Sync failed');
    }
  };

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Button title="Register Device & Sync" onPress={runSync} />
      <Text>{output}</Text>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
});
