import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Fichaje | Marcovecchio Bikes',
    short_name: 'Fichaje',
    description: 'Gestión de jornada de Marcovecchio Bikes',
    start_url: '/',
    display: 'standalone',
    background_color: '#efede6',
    theme_color: '#151a17',
  };
}
