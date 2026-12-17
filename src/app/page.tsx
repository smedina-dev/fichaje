export default function Home() {
  return (
    <main>
      <h1>Sistema de fichaje</h1>
      <nav>
        <a href="/login">Ingresar</a>
        <a href="/fichar">Fichar</a>
        <a href="/admin">Administración</a>
      </nav>
      <section className="card">
        <p>Acceso seguro mediante QR/código corto y Passkey.</p>
      </section>
    </main>
  );
}
