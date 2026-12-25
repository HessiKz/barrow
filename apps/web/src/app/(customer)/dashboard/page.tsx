import { cookies } from 'next/headers';
import CustomerHome from './Home';

/** Only whether the session cookie exists is read here, never its value. The client checks the session. */
export default async function CustomerDashboard() {
  const store = await cookies();
  return <CustomerHome maybeSignedIn={store.has('session')} />;
}
