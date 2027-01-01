/* eslint-disable no-bitwise */
import { NativeModules } from 'react-native';

interface SpendWiseFilesNative {
  shareBase64File(fileName: string, mimeType: string, base64Data: string): Promise<string>;
  saveBase64File(fileName: string, mimeType: string, base64Data: string): Promise<boolean>;
  readTextFromUri(uriString: string): Promise<string>;
}

const nativeFiles = NativeModules.SpendWiseFiles as SpendWiseFilesNative | undefined;

const BASE64_CHARS =
  'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i] ?? 0;
    const hasB1 = i + 1 < bytes.length;
    const hasB2 = i + 2 < bytes.length;
    const b1 = hasB1 ? (bytes[i + 1] ?? 0) : 0;
    const b2 = hasB2 ? (bytes[i + 2] ?? 0) : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triplet >> 18) & 0x3f];
    out += BASE64_CHARS[(triplet >> 12) & 0x3f];
    out += hasB1 ? BASE64_CHARS[(triplet >> 6) & 0x3f] : '=';
    out += hasB2 ? BASE64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

export function utf8ToBase64(text: string): string {
  const bytes: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code < 0x80) {
      bytes.push(code);
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f));
    } else if (code >= 0xd800 && code <= 0xdbff && i + 1 < text.length) {
      const next = text.charCodeAt(i + 1);
      const cp = 0x10000 + (((code - 0xd800) << 10) | (next - 0xdc00));
      i += 1;
      bytes.push(
        0xf0 | (cp >> 18),
        0x80 | ((cp >> 12) & 0x3f),
        0x80 | ((cp >> 6) & 0x3f),
        0x80 | (cp & 0x3f),
      );
    } else {
      bytes.push(
        0xe0 | (code >> 12),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      );
    }
  }
  return bytesToBase64(new Uint8Array(bytes));
}

export const filesBridge = {
  isAvailable(): boolean {
    return Boolean(nativeFiles);
  },

  async shareBase64File(
    fileName: string,
    mimeType: string,
    base64Data: string,
  ): Promise<string | null> {
    if (!nativeFiles) return null;
    return nativeFiles.shareBase64File(fileName, mimeType, base64Data);
  },

  async saveBase64File(
    fileName: string,
    mimeType: string,
    base64Data: string,
  ): Promise<boolean> {
    if (!nativeFiles) return false;
    return nativeFiles.saveBase64File(fileName, mimeType, base64Data);
  },

  async readTextFromUri(uriString: string): Promise<string> {
    if (!nativeFiles) {
      throw new Error('Native file reader is unavailable');
    }
    return nativeFiles.readTextFromUri(uriString);
  },
};
