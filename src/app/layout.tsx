import './globals.css';
import type { ReactNode } from 'react';

export const metadata = { title: 'StockSmith', description: 'Generator aset stok lokal untuk Adobe Stock' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id">
      <body>{children}</body>
    </html>
  );
}
