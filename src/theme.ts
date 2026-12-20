export const theme = {
  background: '#0b1330',
  surface: '#0c1a40',
  primary: '#ff3d4f',
  secondary: '#ffd23f',
  text: '#ffffff',
  textMuted: 'rgba(255, 255, 255, 0.78)',
};

export type Theme = typeof theme;

export function applyTheme(t: Theme): void {
  const s = document.documentElement.style;
  s.setProperty('--color-background', t.background);
  s.setProperty('--color-surface', t.surface);
  s.setProperty('--color-primary', t.primary);
  s.setProperty('--color-secondary', t.secondary);
  s.setProperty('--color-text', t.text);
  s.setProperty('--color-text-muted', t.textMuted);
}
