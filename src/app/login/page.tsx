import { resolverOrigenAplicacion } from '@/lib/app-url';
import { LoginForm } from './LoginForm';

export default function LoginPage() {
  const appBaseUrl =
    process.env.NODE_ENV === 'production'
      ? resolverOrigenAplicacion('')
      : 'http://localhost:3000';

  return <LoginForm appBaseUrl={appBaseUrl} />;
}
