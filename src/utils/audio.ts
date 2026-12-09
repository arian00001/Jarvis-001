/**
 * Converts Float32 PCM samples (-1..1) into a base64-encoded 16-bit little-endian PCM string.
 */
export function floatTo16BitPcmBase64(float32: Float32Array): {
  base64: string;
  rms: number;
} {
  const int16 = new Int16Array(float32.length);
  let sumSq = 0;

  for (let i = 0; i < float32.length; i++) {
    const sample = Math.max(-1, Math.min(1, float32[i]));
    sumSq += sample * sample;
    int16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  const bytes = new Uint8Array(int16.buffer);
  let binary = "";
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }

  return {
    base64: btoa(binary),
    rms: Math.sqrt(sumSq / Math.max(1, float32.length)),
  };
}

/**
 * Decodes a base64-encoded 16-bit little-endian 24kHz PCM audio chunk into an AudioBuffer.
 */
export function decodePcm24kToBuffer(
  ctx: AudioContext,
  base64Data: string
): { buffer: AudioBuffer; rms: number } {
  const binary = atob(base64Data);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }

  const sampleCount = Math.floor(bytes.byteLength / 2);
  const int16 = new Int16Array(bytes.buffer, 0, sampleCount);
  const float32 = new Float32Array(sampleCount);

  let sumSq = 0;
  for (let i = 0; i < sampleCount; i++) {
    const val = int16[i] / 32768;
    float32[i] = val;
    sumSq += val * val;
  }

  const buffer = ctx.createBuffer(1, sampleCount, 24000);
  buffer.copyToChannel(float32, 0);

  return {
    buffer,
    rms: Math.sqrt(sumSq / Math.max(1, sampleCount)),
  };
}
