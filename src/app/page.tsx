import Link from 'next/link';

export default function Home() {
  return (
    <main className="home-page">
      <section className="home-hero">
        <p className="eyebrow">Gestión simple de jornada</p>
        <h1>Tu jornada,<br /><span>en orden.</span></h1>
        <p className="home-intro">
          Registra ingresos y egresos, consulta tus movimientos y administra los puntos de
          chequeo desde un solo lugar.
        </p>
        <div className="home-actions">
          <Link className="button" href="/login">Ingresar al sistema</Link>
          <Link className="button button-secondary" href="/fichar">Ir a fichar</Link>
        </div>
      </section>
      <section className="home-grid" aria-label="Accesos principales">
        <Link className="home-tile" href="/fichar">
          <span>01 · Equipo</span>
          <strong>Registrar un fichaje</strong>
        </Link>
        <Link className="home-tile" href="/admin">
          <span>02 · Administración</span>
          <strong>Gestionar empleados y puntos</strong>
        </Link>
        <Link className="home-tile" href="/login">
          <span>03 · Acceso</span>
          <strong>Entrar con email o Passkey</strong>
        </Link>
      </section>
    </main>
  );
}
