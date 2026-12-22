import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export interface RouteLocation {
  pathname: string;
  search: string;
  params: URLSearchParams;
}

interface RouterContextValue {
  location: RouteLocation;
  pathname: string;
  params: URLSearchParams;
  navigate: (to: string, options?: { replace?: boolean }) => void;
}

const RouterContext = createContext<RouterContextValue | null>(null);

function parseHash(): RouteLocation {
  if (typeof window === 'undefined') {
    return { pathname: '/', search: '', params: new URLSearchParams() };
  }
  const raw = window.location.hash.replace(/^#/, '') || '/';
  const qIdx = raw.indexOf('?');
  const pathname = (qIdx >= 0 ? raw.slice(0, qIdx) : raw) || '/';
  const search = qIdx >= 0 ? raw.slice(qIdx + 1) : '';
  return {
    pathname: pathname.startsWith('/') ? pathname : `/${pathname}`,
    search,
    params: new URLSearchParams(search),
  };
}

export function RouterProvider({ children }: { children: React.ReactNode }) {
  const [location, setLocation] = useState<RouteLocation>(() => parseHash());

  useEffect(() => {
    const onHashChange = () => setLocation(parseHash());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const navigate = useCallback((to: string, options?: { replace?: boolean }) => {
    const normalized = to.startsWith('/') ? to : `/${to}`;
    const targetHash = `#${normalized}`;
    if (options?.replace) {
      window.history.replaceState(null, '', targetHash);
      setLocation(parseHash());
    } else if (window.location.hash !== targetHash) {
      window.location.hash = targetHash;
    } else {
      setLocation(parseHash());
    }
  }, []);

  const value = useMemo<RouterContextValue>(
    () => ({
      location,
      pathname: location.pathname,
      params: location.params,
      navigate,
    }),
    [location, navigate],
  );

  return <RouterContext.Provider value={value}>{children}</RouterContext.Provider>;
}

export function useRouter(): RouterContextValue {
  const ctx = useContext(RouterContext);
  if (!ctx) throw new Error('useRouter must be used inside RouterProvider');
  return ctx;
}

export function Link({
  href,
  children,
  className,
  onClick,
  ...rest
}: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string }) {
  const { navigate } = useRouter();
  const normalized = href.startsWith('/') ? `#${href}` : href;
  return (
    <a
      href={normalized}
      className={className}
      onClick={(e) => {
        onClick?.(e);
        if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
        e.preventDefault();
        navigate(href);
      }}
      {...rest}
    >
      {children}
    </a>
  );
}
