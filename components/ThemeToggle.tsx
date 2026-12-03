'use client';

import { Moon, Sun } from 'lucide-react';
import { useSyncExternalStore } from 'react';
import { themeStorageKey } from '@/lib/theme';

function subscribe(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] });

  function syncPreference(event: StorageEvent) {
    if (event.storageArea === localStorage && (event.key === themeStorageKey || event.key === null)) {
      document.documentElement.dataset.theme = event.newValue === 'dark' ? 'dark' : 'light';
    }
  }

  window.addEventListener('storage', syncPreference);
  return () => {
    observer.disconnect();
    window.removeEventListener('storage', syncPreference);
  };
}

function isDark() {
  return document.documentElement.dataset.theme === 'dark';
}

export default function ThemeToggle() {
  const dark = useSyncExternalStore(subscribe, isDark, () => false);
  const label = dark ? 'Switch to light theme' : 'Switch to dark theme';

  function toggleTheme() {
    const theme = isDark() ? 'light' : 'dark';
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem(themeStorageKey, theme);
    } catch {
      // Keep the current page usable when storage is blocked.
    }
  }

  return (
    <button type="button" className="theme-toggle" aria-label={label} title={label} onClick={toggleTheme}>
      <Moon className="theme-toggle-moon" size={18} aria-hidden="true" />
      <Sun className="theme-toggle-sun" size={18} aria-hidden="true" />
    </button>
  );
}
