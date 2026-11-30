'use client';
import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

/** Sätter data-sida på <html> (första ledet i adressen, "hem" för startsidan) så att färgplattorna kan väljas per sida. */
export function PageTint() {
  const path = usePathname();
  useEffect(() => {
    document.documentElement.dataset.sida = path.split('/').filter(Boolean)[0] ?? 'hem';
  }, [path]);
  return null;
}
