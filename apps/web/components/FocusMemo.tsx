'use client';
import { useEffect } from 'react';
import { BASE_PATH } from '@/lib/paths';

/** Sparar fokusläget på Hem (tröghet, lib/home-focus.ts) i en kort kaka som servern läser vid nästa sidhämtning. */
export function FocusMemo({ name, value, maxAge }: { name: string; value: string; maxAge: number }) {
  useEffect(() => {
    document.cookie = `${name}=${encodeURIComponent(value)}; path=${BASE_PATH || '/'}; max-age=${maxAge}; samesite=lax`;
  }, [name, value, maxAge]);
  return null;
}
