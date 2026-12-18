import React, { createContext, useContext, useEffect, useState } from 'react';
import { mobileApiClient, mobileTokenStorage } from './api';
import { bindMobileNetworkListener } from './sync-storage';

interface MobileAuthContextValue {
  hydrated: boolean;
  hasToken: boolean;
  refreshTokenPresence: () => Promise<void>;
  signOut: () => Promise<void>;
}

const MobileAuthContext = createContext<MobileAuthContextValue>({
  hydrated: false,
  hasToken: false,
  refreshTokenPresence: async () => {},
  signOut: async () => {},
});

export function useMobileAuth() {
  return useContext(MobileAuthContext);
}

export function MobileProviders({ children }: { children: React.ReactNode }) {
  const [hydrated, setHydrated] = useState(false);
  const [hasToken, setHasToken] = useState(false);

  const refreshTokenPresence = async () => {
    const t = await mobileTokenStorage.getTokens();
    setHasToken(Boolean(t?.accessToken));
  };

  const signOut = async () => {
    await mobileApiClient.logout();
    setHasToken(false);
  };

  useEffect(() => {
    bindMobileNetworkListener();
    mobileTokenStorage
      .getTokens()
      .then((t) => setHasToken(Boolean(t?.accessToken)))
      .catch(() => setHasToken(false))
      .finally(() => setHydrated(true));
  }, []);

  return (
    <MobileAuthContext.Provider value={{ hydrated, hasToken, refreshTokenPresence, signOut }}>
      {children}
    </MobileAuthContext.Provider>
  );
}
