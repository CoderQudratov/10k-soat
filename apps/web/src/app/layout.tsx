import type { ReactNode } from 'react';
import { Inter } from 'next/font/google';
import { AppProviders } from '@/providers/app-providers';
import './globals.css';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

export const metadata = {
  title: '10K SOAT — Mastery & Deliberate Practice Tracking',
  description:
    'Track deliberate practice, build skills, and reach your customizable mastery targets across Web and Mobile.',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body className="min-h-screen bg-[#F7F8FA] font-[var(--font-inter),system-ui,sans-serif] text-[#161B22]">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
