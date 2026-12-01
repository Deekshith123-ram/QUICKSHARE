import { useEffect, useState } from 'react';
import type { ThemePreference } from '../types/quickshare';

export function useTheme(preference: ThemePreference, onChange: (next: ThemePreference) => void) {
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>(() => {
    if (typeof window === 'undefined') return 'light';
    if (preference === 'dark') return 'dark';
    if (preference === 'light') return 'light';
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  });

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');

    const applyTheme = () => {
      const nextResolved: 'light' | 'dark' =
        preference === 'dark'
          ? 'dark'
          : preference === 'light'
          ? 'light'
          : media.matches
          ? 'dark'
          : 'light';

      setResolvedTheme(nextResolved);
      const root = document.documentElement;
      if (nextResolved === 'dark') {
        root.classList.add('dark');
      } else {
        root.classList.remove('dark');
      }
      try {
        localStorage.setItem('quickshare.theme', preference);
      } catch {
        // Ignore storage errors
      }
    };

    applyTheme();
    media.addEventListener('change', applyTheme);
    return () => media.removeEventListener('change', applyTheme);
  }, [preference]);

  return {
    theme: preference,
    resolvedTheme,
    setTheme: onChange,
  };
}
