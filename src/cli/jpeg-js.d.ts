declare module 'jpeg-js' {
  export interface BufferRet {
    width: number;
    height: number;
    data: Uint8Array;
  }
  export function decode(
    jpegData: Uint8Array | Buffer,
    opts?: { useTArray?: boolean; colorTransform?: boolean; formatAsRGBA?: boolean }
  ): BufferRet;
  export function encode(
    imgData: { width: number; height: number; data: Uint8Array | Uint8ClampedArray },
    quality?: number
  ): { data: Buffer; width: number; height: number };
}
