/** A file-name timestamp in local time, e.g. 20261220-153045. */
export function fileStamp(d: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

/** The best video format this browser can record, in order of preference, or null. */
export function recordingType(supported: (mime: string) => boolean): { mime: string; extension: string } | null {
  const options = [
    { mime: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mime: 'video/webm', extension: 'webm' },
    { mime: 'video/mp4;codecs=avc1,mp4a', extension: 'mp4' },
    { mime: 'video/mp4', extension: 'mp4' },
  ];
  return options.find((o) => supported(o.mime)) ?? null;
}
