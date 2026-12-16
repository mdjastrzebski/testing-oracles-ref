/** The part of pngjs that colors.ts and the tests use. It ships no types. */
declare module 'pngjs' {
  interface Image {
    width: number;
    height: number;
    data: Uint8Array;
  }
  export const PNG: {
    new (size: { width: number; height: number }): Image;
    sync: { read(file: Uint8Array): Image; write(image: Image): Uint8Array };
  };
}
