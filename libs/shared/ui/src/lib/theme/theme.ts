export const THEMES = ['dark', 'light'] as const;

export type Theme = (typeof THEMES)[number];

export function toggleTheme(theme: Theme): Theme {
  return theme === 'dark' ? 'light' : 'dark';
}
