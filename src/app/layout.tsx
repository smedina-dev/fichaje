import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import { RegistrarServiceWorker } from '@/components/RegistrarServiceWorker';
import faviconMarcovecchio from './image/marcovecchiobikes.com-favicon.ico';
import logoMarcovecchio from './image/logo.png';
import './globals.css';

export const metadata: Metadata = {
  title: 'Fichaje | Marcovecchio Bikes',
  description: 'Gestión de jornada de Marcovecchio Bikes',
  manifest: '/manifest.webmanifest',
  icons: {
    icon: faviconMarcovecchio.src,
    shortcut: faviconMarcovecchio.src,
  },
};

export const viewport: Viewport = {
  themeColor: '#151a17',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="es">
      <body>
        <div className="app-shell">
          <header className="site-header">
            <Link className="brand" href="/">
              <Image
                className="brand-logo"
                src={logoMarcovecchio}
                alt="Marcovecchio Bikes"
                priority
              />
              <span className="brand-divider" aria-hidden="true" />
              <span className="brand-copy">
                <strong>FICHAJE</strong>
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
          <footer className="site-footer">
            <span>Marcovecchio Bikes · Control de jornada</span>
            <span>Horario oficial de Argentina</span>
          </footer>
        </div>
        <RegistrarServiceWorker />
      </body>
    </html>
  );
}
