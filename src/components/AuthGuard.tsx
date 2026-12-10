'use client';

import { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import { isAuthed } from '@/lib/auth';

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    async function check() {
      if (pathname === '/login') {
        if (!cancelled) setReady(true);
        return;
      }
      const ok = await isAuthed();
      if (cancelled) return;
      if (ok) {
        setReady(true);
      } else {
        setReady(false);
        router.replace('/login');
      }
    }

    check();
    return () => { cancelled = true; };
  }, [pathname, router]);

  if (!ready) return null;
  return <>{children}</>;
}