import type { ReactNode } from 'react';
import Link from 'next/link';
import { AppProviders } from '@/providers/app-providers';

export const metadata = {
  title: '10K SOAT — Verification Shell',
  description: 'Technical verification shell for 10K SOAT API integration',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body style={{ fontFamily: 'system-ui, sans-serif', margin: 24, maxWidth: 880 }}>
        <AppProviders>
          <header style={{ marginBottom: 24, paddingBottom: 12, borderBottom: '1px solid #ddd' }}>
            <strong>10K SOAT — Verification Shell</strong>
            <nav style={{ display: 'flex', gap: 16, marginTop: 8 }}>
              <Link href="/">Home</Link>
              <Link href="/auth">Auth</Link>
              <Link href="/skills">Skills</Link>
              <Link href="/timer">Timer</Link>
              <Link href="/sync">Sync & Analytics</Link>
            </nav>
          </header>
          <main>{children}</main>
        </AppProviders>
      </body>
    </html>
  );
}
