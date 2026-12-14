import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'Stock Studio', description: 'Generator aset Adobe Stock lokal' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
