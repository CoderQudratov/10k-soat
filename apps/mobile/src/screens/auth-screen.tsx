import { useState } from 'react';
import { Button, Platform, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQueryClient } from '@tanstack/react-query';
import { mobileApiClient } from '@/lib/api';
import { getOrCreateMobileDeviceIdentifier } from '@/lib/sync-storage';

export function AuthScreen() {
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [status, setStatus] = useState('');

  const platform = Platform.OS === 'ios' ? 'IOS' : Platform.OS === 'android' ? 'ANDROID' : 'WEB';

  const handleLogin = async () => {
    try {
      const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
      const res = await mobileApiClient.login({
        email,
        password,
        device: { deviceIdentifier, platform, name: `Mobile (${Platform.OS})` },
      });
      await queryClient.invalidateQueries();
      setStatus(`Signed in: ${JSON.stringify(res.user)}`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Login failed');
    }
  };

  const handleRegister = async () => {
    try {
      const deviceIdentifier = await getOrCreateMobileDeviceIdentifier();
      const res = await mobileApiClient.register({
        email,
        password,
        displayName: displayName || 'Mobile Learner',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        device: { deviceIdentifier, platform, name: `Mobile (${Platform.OS})` },
      });
      await queryClient.invalidateQueries();
      setStatus(`Registered: ${JSON.stringify(res.user)}`);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : 'Register failed');
    }
  };

  return (
    <View style={styles.container}>
      <TextInput style={styles.input} placeholder="Email" value={email} onChangeText={setEmail} autoCapitalize="none" />
      <TextInput style={styles.input} placeholder="Password" value={password} onChangeText={setPassword} secureTextEntry />
      <TextInput style={styles.input} placeholder="Display Name" value={displayName} onChangeText={setDisplayName} />
      <Button title="Log In" onPress={handleLogin} />
      <Button title="Register" onPress={handleRegister} />
      <Button title="Log Out" onPress={() => mobileApiClient.logout().then(() => setStatus('Logged out'))} />
      {status ? <Text>{status}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 10 },
  input: { borderWidth: 1, borderColor: '#ccc', padding: 8 },
});
