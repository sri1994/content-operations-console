import { THEMES, toggleTheme } from './theme';

describe('theme', () => {
  it('toggles dark to light and back', () => {
    expect(toggleTheme('dark')).toBe('light');
    expect(toggleTheme('light')).toBe('dark');
  });

  it('is an involution for every theme', () => {
    for (const theme of THEMES) {
      expect(toggleTheme(toggleTheme(theme))).toBe(theme);
    }
  });
});
