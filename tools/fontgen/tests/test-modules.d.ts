declare module 'fontkit' {
  export interface Font {
    readonly postscriptName: string;
    readonly unitsPerEm: number;
    readonly ascent: number;
    readonly descent: number;
    hasGlyphForCodePoint(cp: number): boolean;
    glyphForCodePoint(cp: number): {
      readonly advanceWidth: number;
      readonly bbox: { readonly width: number; readonly height: number };
    };
  }
  export function create(buffer: Buffer): Font;
}

declare module 'opentype.js' {
  export interface OpenTypeGlyph {
    readonly index: number;
    readonly advanceWidth: number;
    readonly path: { readonly commands: readonly unknown[] };
  }
  export interface OpenTypeFont {
    readonly supported: boolean;
    readonly unitsPerEm: number;
    readonly ascender: number;
    readonly descender: number;
    readonly names: {
      readonly fontFamily: Record<string, string>;
      readonly postScriptName: Record<string, string>;
    };
    readonly tables: {
      readonly os2: {
        readonly usWeightClass: number;
        readonly ulCodePageRange1: number;
      };
    };
    charToGlyph(ch: string): OpenTypeGlyph;
  }
  const opentype: {
    parse(buffer: ArrayBuffer): OpenTypeFont;
  };
  export default opentype;
}
