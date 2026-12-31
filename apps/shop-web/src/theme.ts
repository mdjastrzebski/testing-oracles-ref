import { MIN_TOUCH, palette, radius, space, type } from './shared';

const lines = (entries: [string, string | number][]) => entries.map(([name, value]) => `--${name}: ${typeof value === 'number' ? `${value}px` : value};`).join(' ');
const colors = (scheme: 'light' | 'dark') => lines(Object.entries(palette[scheme]).map(([name, value]) => [`color-${name}`, value]));

/** Hands the design tokens of the mobile shop to the style sheet, as `--color-primary` or `--space-md`. */
export function applyTokens() {
  const style = document.createElement('style');
  style.textContent = `
    :root {
      ${colors('light')}
      ${lines(Object.entries(space).map(([name, value]) => [`space-${name}`, value]))}
      ${lines(Object.entries(radius).map(([name, value]) => [`radius-${name}`, value]))}
      ${lines(Object.entries(type).map(([name, { fontSize, lineHeight, ...rest }]) => [`text-${name}`, `${'fontWeight' in rest ? rest.fontWeight : 400} ${fontSize}px/${lineHeight}px system-ui, sans-serif`]))}
      --size-touch: ${MIN_TOUCH}px;
      --color-text-on-light: ${palette.light.text};
    }
    @media (prefers-color-scheme: dark) { :root { ${colors('dark')} } }
  `;
  document.head.append(style);
}
