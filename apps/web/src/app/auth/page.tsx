'use client';

import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { getOrCreateWebDeviceIdentifier } from '@/lib/api';
import { useApi } from '@/providers/app-providers';

export default function AuthPage() {
  const { client } = useApi();
  const queryClient = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [status, setStatus] = useState<string>('');

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('Registering...');
    try {
      const res = await client.register({
        email,
        password,
        displayName: displayName || 'Learner',
        timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
        device: {
          deviceIdentifier: getOrCreateWebDeviceIdentifier(),
          platform: 'WEB',
          name: 'Web Verification Shell',
        },
      });
      await queryClient.invalidateQueries();
      setStatus(`Registered: ${JSON.stringify(res.user)}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus('Logging in...');
    try {
      const res = await client.login({
        email,
        password,
        device: {
          deviceIdentifier: getOrCreateWebDeviceIdentifier(),
          platform: 'WEB',
          name: 'Web Verification Shell',
        },
      });
      await queryClient.invalidateQueries();
      setStatus(`Logged in: ${JSON.stringify(res.user)}`);
    } catch (err) {
      setStatus(`Error: ${err instanceof Error ? err.message : 'Unknown error'}`);
    }
  };

  const handleLogout = async () => {
    await client.logout();
    await queryClient.clear();
    setStatus('Logged out.');
  };

  return (
    <section>
      <h1>Authentication</h1>
      <form onSubmit={handleLogin} style={{ display: 'grid', gap: 8, maxWidth: 360 }}>
        <input
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          required
        />
        <input
          type="password"
          placeholder="Password (min 8 chars)"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          required
        />
        <input
          type="text"
          placeholder="Display Name (for register)"
          value={displayName}
          onChange={(e) => setDisplayName(e.target.value)}
        />
        <div style={{ display: 'flex', gap: 8 }}>
          <button type="submit">Log In</button>
          <button type="button" onClick={handleRegister}>
            Register
          </button>
          <button type="button" onClick={handleLogout}>
            Log Out
          </button>
        </div>
      </form>
      {status ? <pre style={{ marginTop: 12 }}>{status}</pre> : null}
    </section>
  );
}
