import { redirect } from 'next/navigation';

/** First paint is the sender app. Login is a popup on protected actions. */
export default function Home() {
  redirect('/dashboard');
}
