import Link from 'next/link';

export default function Home() {
  return (
    <main className="home-page">
      <section className="home-hero">
        <div className="home-hero-copy">
          <p className="eyebrow">Marcovecchio Bikes <span>/</span> Gestión de equipo</p>
          <h1>La jornada,<br /><span>bien registrada.</span></h1>
          <p className="home-intro">
            Ingresos, egresos y accesos en un mismo lugar. Un registro claro para el equipo,
            desde el primer fichaje hasta el cierre del día.
          </p>
          <div className="home-actions">
            <Link className="button" href="/login">Ingresar al sistema <span aria-hidden="true">↗</span></Link>
            <Link className="button button-secondary" href="/fichar">Ir a fichar</Link>
          </div>
          <p className="home-hero-note"><span aria-hidden="true" /> Acceso seguro para el personal autorizado</p>
        </div>
        <aside className="home-hero-visual" aria-label="Flujo de registro">
          <div className="home-visual-heading">
            <span>OPERACIÓN DIARIA</span>
            <span>01 — 03</span>
          </div>
          <div className="home-visual-mark" aria-hidden="true">
            <span>MC</span>
          </div>
          <div className="home-flow">
            <div className="home-flow-step">
              <span>01</span>
              <div><strong>Identificarse</strong><small>Cuenta del empleado</small></div>
            </div>
            <div className="home-flow-step">
              <span>02</span>
              <div><strong>Escanear el punto</strong><small>QR dinámico o código</small></div>
            </div>
            <div className="home-flow-step">
              <span>03</span>
              <div><strong>Seguir la jornada</strong><small>Historial personal</small></div>
            </div>
          </div>
        </aside>
      </section>
      <section className="home-grid" aria-label="Accesos principales">
        <Link className="home-tile" href="/fichar">
          <span>01 <i>·</i> EQUIPO</span>
          <strong>Registrar un fichaje</strong>
          <small>Ingresos y egresos presenciales</small>
          <b aria-hidden="true">↗</b>
        </Link>
        <Link className="home-tile" href="/admin">
          <span>02 <i>·</i> ADMINISTRACIÓN</span>
          <strong>Gestionar empleados y puntos</strong>
          <small>Altas, accesos, locaciones y QR</small>
          <b aria-hidden="true">↗</b>
        </Link>
        <Link className="home-tile" href="/login">
          <span>03 <i>·</i> ACCESO</span>
          <strong>Entrar con email o Passkey</strong>
          <small>Tu cuenta personal de trabajo</small>
          <b aria-hidden="true">↗</b>
        </Link>
      </section>
    </main>
  );
}
