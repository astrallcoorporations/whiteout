/** Navy night, ice white, and the orange of the rider's trousers. Every colour on screen starts here. */
export const theme = {
  background: '#0c1630',
  surface: '#18264a',
  /** The trousers. What is chosen, and what to press next. Nothing else. */
  primary: '#f2701f',
  /** The same orange, lit: for words and small marks, where the full one is too dark to read. */
  secondary: '#ff9d5c',
  danger: '#ff5b52',
  text: '#f4f8ff',
  textMuted: 'rgba(222, 233, 252, 0.76)',
};

export type Theme = typeof theme;

export function applyTheme(t: Theme): void {
  const s = document.documentElement.style;
  s.setProperty('--color-background', t.background);
  s.setProperty('--color-surface', t.surface);
  s.setProperty('--color-primary', t.primary);
  s.setProperty('--color-secondary', t.secondary);
  s.setProperty('--color-danger', t.danger);
  s.setProperty('--color-text', t.text);
  s.setProperty('--color-text-muted', t.textMuted);
}
