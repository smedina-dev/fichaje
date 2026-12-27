import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import { RegistrarServiceWorker } from '@/components/RegistrarServiceWorker';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fichaje',
  description: 'Registro de ingresos y egresos',
  manifest: '/manifest.webmanifest',
};

export const viewport: Viewport = {
  themeColor: '#080e19',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <div className="app-shell">
          <header className="site-header">
            <Link className="brand" href="/">
              <span className="brand-mark" aria-hidden="true">F</span>
              <span className="brand-copy">
                <strong>Fichaje</strong>
                <span>Control de jornada</span>
              </span>
            </Link>
            <nav className="site-nav" aria-label="Navegación principal">
              <Link href="/">Inicio</Link>
              <Link href="/fichar">Fichar</Link>
              <Link href="/admin">Administración</Link>
            </nav>
          </header>
          {children}
          <footer className="site-footer">Fichaje · Horario oficial de Argentina</footer>
        </div>
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
