export interface LoadedImageAsset {
  bytes: Uint8Array;
  base64: string;
  mimeType: 'image/png' | 'image/jpeg';
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

export async function loadImageAsset(url: string | undefined | null): Promise<LoadedImageAsset | null> {
  if (!url) return null;
  try {
    if (url.startsWith('data:image/')) {
      const [meta, b64] = url.split(',');
      const mimeType = meta.includes('jpeg') || meta.includes('jpg') ? 'image/jpeg' : 'image/png';
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      return { bytes, base64: url, mimeType };
    }

    const res = await fetch(url);
    if (!res.ok) return null;
    const contentType = res.headers.get('content-type') || '';
    const mimeType: 'image/png' | 'image/jpeg' =
      contentType.includes('jpeg') || contentType.includes('jpg') ? 'image/jpeg' : 'image/png';
    const buf = await res.arrayBuffer();
    const bytes = new Uint8Array(buf);
    const base64 = `data:${mimeType};base64,${uint8ToBase64(bytes)}`;
    return { bytes, base64, mimeType };
  } catch {
    return null;
  }
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
