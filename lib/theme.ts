export const themeStorageKey = 'paisapilot:theme';

export const initializeTheme = `try {
  if (localStorage.getItem(${JSON.stringify(themeStorageKey)}) === 'dark') {
    document.documentElement.dataset.theme = 'dark';
  }
} catch {}`;
