import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { RegistrarServiceWorker } from '@/components/RegistrarServiceWorker';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fichaje',
  description: 'Registro de ingresos y egresos',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#0f172a',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body>
        {children}
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
