/** The part of pngjs that colors.ts uses. It ships no types. */
declare module 'pngjs' {
  export const PNG: { sync: { read(file: Uint8Array): { width: number; height: number; data: Uint8Array } } };
}
