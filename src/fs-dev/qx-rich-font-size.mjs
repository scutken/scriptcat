import { Extension } from '@tiptap/core';

export const DEFAULT_FONT_SIZE = 14;
export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 36;

export function clampFontSizeNumber(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return DEFAULT_FONT_SIZE;
  return Math.max(MIN_FONT_SIZE, Math.min(MAX_FONT_SIZE, n));
}

export function normalizeFontSizePx(val) {
  if (val === null || val === undefined || val === '') return null;
  const raw = String(val).trim().toLowerCase();
  if (!raw || raw === 'normal' || raw === 'inherit' || raw === 'initial') return null;
  const match = raw.match(/^(\d{1,2}(?:\.\d+)?)(?:px)?$/);
  if (!match) return null;
  const n = Math.round(Number(match[1]));
  if (!Number.isFinite(n) || n < MIN_FONT_SIZE || n > MAX_FONT_SIZE) return null;
  if (n === DEFAULT_FONT_SIZE) return null;
  return `${n}px`;
}

export const FontSize = Extension.create({
  name: 'fontSize',

  addOptions() {
    return {
      types: ['textStyle']
    };
  },

  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => {
              const raw = element && element.style ? element.style.fontSize : '';
              return normalizeFontSizePx(raw);
            },
            renderHTML: (attributes) => {
              const px = normalizeFontSizePx(attributes.fontSize);
              if (!px) return {};
              return { style: `font-size: ${px}` };
            }
          }
        }
      }
    ];
  },

  addCommands() {
    return {
      setFontSize:
        (fontSize) =>
        ({ chain }) => {
          const px = normalizeFontSizePx(fontSize);
          if (!px) {
            return chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run();
          }
          return chain().setMark('textStyle', { fontSize: px }).run();
        },
      unsetFontSize:
        () =>
        ({ chain }) =>
          chain().setMark('textStyle', { fontSize: null }).removeEmptyTextStyle().run()
    };
  }
});
