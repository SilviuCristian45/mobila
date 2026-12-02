import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { APP_NAME, APP_TAGLINE } from '@/lib/app-info';
import { asset } from '@/lib/asset';
import { THEME_INIT_SCRIPT } from '@/lib/theme-script';
import './globals.css';

export const metadata: Metadata = {
  title: APP_NAME,
  description: `${APP_TAGLINE} Datele rămân pe dispozitivul tău.`,
  manifest: asset('/manifest.webmanifest'),
  icons: {
    icon: [
      { url: asset('/icon.png'), sizes: '64x64', type: 'image/png' },
      { url: asset('/icon-192.png'), sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: asset('/apple-touch-icon.png'), sizes: '180x180', type: 'image/png' }],
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="bg-stone-50 text-stone-900 antialiased">{children}</body>
    </html>
  );
}
