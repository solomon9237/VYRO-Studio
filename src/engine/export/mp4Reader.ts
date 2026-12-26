/** Finds the pictures and sound inside MP4 and MOV files, without reading the whole file. */
export interface Mp4Track {
  kind: 'video' | 'audio';
  /** For the browser's decoder, such as avc1.640028. */
  codec: string;
  config: Uint8Array<ArrayBuffer> | null;
  width: number;
  height: number;
  /** Clockwise turn needed to show the picture upright. Phones film sideways and note it here. */
  rotation: 0 | 90 | 180 | 270;
  sampleRate: number;
  channels: number;
  /** One entry for each sample, in file order. Times are in seconds. */
  offsets: Float64Array;
  sizes: Uint32Array;
  times: Float64Array;
  isKey: Uint8Array;
}

interface Box {
  type: string;
  start: number;
  end: number;
}

const typeAt = (view: DataView, at: number): string => String.fromCharCode(view.getUint8(at), view.getUint8(at + 1), view.getUint8(at + 2), view.getUint8(at + 3));

function boxesIn(view: DataView, start: number, end: number): Box[] {
  const boxes: Box[] = [];
  for (let at = start; at + 8 <= end;) {
    let size = view.getUint32(at);
    let header = 8;
    if (size === 1) {
      size = view.getUint32(at + 8) * 2 ** 32 + view.getUint32(at + 12);
      header = 16;
    } else if (size === 0) size = end - at;
    if (size < header || at + size > end) break;
    boxes.push({ type: typeAt(view, at + 4), start: at + header, end: at + size });
    at += size;
  }
  return boxes;
}

function find(view: DataView, from: Box, ...path: string[]): Box | undefined {
  let current: Box | undefined = from;
  for (const type of path) current = current && boxesIn(view, current.start, current.end).find((box) => box.type === type);
  return current;
}

const bytes = (view: DataView, start: number, end: number): Uint8Array<ArrayBuffer> => new Uint8Array(view.buffer.slice(view.byteOffset + start, view.byteOffset + end) as ArrayBuffer);
const hex = (value: number, digits = 2): string => value.toString(16).padStart(digits, '0');
const two = (value: number): string => String(value).padStart(2, '0');

function hevcCodec(type: string, c: Uint8Array): string {
  const [, first = 0] = c;
  const space = ['', 'A', 'B', 'C'][first >> 6];
  let compatible = 0;
  for (let i = 0; i < 32; i += 1) if ((c[2 + (i >> 3)]! >> (7 - (i & 7))) & 1) compatible += 2 ** i;
  const limits = [...c.subarray(6, 12)];
  while (limits.at(-1) === 0) limits.pop();
  return [`${type}.${space}${first & 31}`, compatible.toString(16), `${first & 32 ? 'H' : 'L'}${c[12]}`, ...limits.map((limit) => limit.toString(16))].join('.');
}

/** The AAC settings, from inside nested fields with lengths of varying size. */
function aacConfig(view: DataView, esds: Box): Uint8Array<ArrayBuffer> | null {
  let at = esds.start + 4;
  while (at < esds.end) {
    const tag = view.getUint8(at);
    at += 1;
    let length = 0;
    for (let more = true; more; at += 1) {
      const byte = view.getUint8(at);
      length = length * 128 + (byte & 127);
      more = byte >= 128;
    }
    if (tag === 5) return bytes(view, at, at + length);
    // Step into the fields that contain the one we want.
    if (tag === 3) at += 3;
    else if (tag === 4) at += 13;
    else at += length;
  }
  return null;
}

function describe(view: DataView, stsd: Box): Pick<Mp4Track, 'codec' | 'config' | 'width' | 'height' | 'sampleRate' | 'channels'> | null {
  const [entry] = boxesIn(view, stsd.start + 8, stsd.end);
  if (!entry) return null;
  const inside = (header: number, type: string) => boxesIn(view, entry.start + header, entry.end).find((box) => box.type === type);
  if (entry.type === 'mp4a') {
    // QuickTime files can hold a longer header here.
    const version = view.getUint16(entry.start + 8);
    const header = version === 1 ? 44 : version === 2 ? 64 : 28;
    const esds = inside(header, 'esds') ?? find(view, { ...entry, start: entry.start + header }, 'wave', 'esds');
    const config = esds ? aacConfig(view, esds) : null;
    if (!config) return null;
    return { codec: 'mp4a.40.2', config, width: 0, height: 0, sampleRate: view.getUint32(entry.start + 24) / 0x10000, channels: view.getUint16(entry.start + 16) };
  }
  if (entry.end - entry.start < 78) return null;
  const video = { width: view.getUint16(entry.start + 24), height: view.getUint16(entry.start + 26), sampleRate: 0, channels: 0 };
  const box = (type: string) => {
    const found = inside(78, type);
    return found && bytes(view, found.start, found.end);
  };
  const avc = box('avcC');
  if (avc) return { ...video, config: avc, codec: `avc1.${hex(avc[1]!)}${hex(avc[2]!)}${hex(avc[3]!)}` };
  const hevc = box('hvcC');
  if (hevc) return { ...video, config: hevc, codec: hevcCodec(entry.type === 'hev1' ? 'hev1' : 'hvc1', hevc) };
  const vp9 = box('vpcC');
  if (vp9) return { ...video, config: null, codec: `vp09.${two(vp9[4]!)}.${two(vp9[5]!)}.${two(vp9[6]! >> 4)}` };
  const av1 = box('av1C');
  if (av1) return { ...video, config: null, codec: `av01.${av1[1]! >> 5}.${two(av1[1]! & 31)}${av1[2]! & 128 ? 'H' : 'M'}.${av1[2]! & 64 ? (av1[2]! & 32 ? '12' : '10') : '08'}` };
  return null;
}

/** Null when the edits are more than a simple shift, which is left to the browser's own player. */
function editShift(view: DataView, trak: Box, movieScale: number, scale: number): number | null {
  const elst = find(view, trak, 'edts', 'elst');
  if (!elst) return 0;
  const wide = view.getUint8(elst.start) === 1;
  const count = view.getUint32(elst.start + 4);
  let delay = 0;
  let begin: number | null = null;
  for (let i = 0; i < count; i += 1) {
    const at = elst.start + 8 + i * (wide ? 20 : 12);
    const length = wide ? view.getUint32(at) * 2 ** 32 + view.getUint32(at + 4) : view.getUint32(at);
    const media = wide ? view.getInt32(at + 8) * 2 ** 32 + view.getUint32(at + 12) : view.getInt32(at + 4);
    if (media < 0 && begin === null) delay += length / movieScale;
    else if (begin === null) begin = media / scale;
    else return null;
  }
  return delay - (begin ?? 0);
}

function readTrack(view: DataView, trak: Box, movieScale: number): Mp4Track | null {
  const mdhd = find(view, trak, 'mdia', 'mdhd');
  const hdlr = find(view, trak, 'mdia', 'hdlr');
  const stbl = find(view, trak, 'mdia', 'minf', 'stbl');
  const tkhd = find(view, trak, 'tkhd');
  if (!mdhd || !hdlr || !stbl || !tkhd) return null;
  const handler = typeAt(view, hdlr.start + 8);
  if (handler !== 'vide' && handler !== 'soun') return null;
  const table = (type: string) => boxesIn(view, stbl.start, stbl.end).find((box) => box.type === type);
  const stsd = table('stsd');
  const stsz = table('stsz');
  const stsc = table('stsc');
  const stts = table('stts');
  const chunkTable = table('stco') ?? table('co64');
  const description = stsd && describe(view, stsd);
  if (!description || !stsz || !stsc || !stts || !chunkTable) return null;

  const scale = view.getUint32(mdhd.start + (view.getUint8(mdhd.start) === 1 ? 20 : 12));
  const shift = editShift(view, trak, movieScale, scale);
  if (shift === null) return null;

  const same = view.getUint32(stsz.start + 4);
  const count = view.getUint32(stsz.start + 8);
  const sizes = Uint32Array.from({ length: count }, (_, i) => same || view.getUint32(stsz.start + 12 + i * 4));

  const offsets = new Float64Array(count);
  const chunks = view.getUint32(chunkTable.start + 4);
  const groups = view.getUint32(stsc.start + 4);
  let group = 0;
  for (let chunk = 0, sample = 0; chunk < chunks && sample < count; chunk += 1) {
    while (group + 1 < groups && view.getUint32(stsc.start + 8 + (group + 1) * 12) <= chunk + 1) group += 1;
    const at = chunkTable.start + 8;
    let offset = chunkTable.type === 'co64' ? view.getUint32(at + chunk * 8) * 2 ** 32 + view.getUint32(at + chunk * 8 + 4) : view.getUint32(at + chunk * 4);
    for (let i = view.getUint32(stsc.start + 12 + group * 12); i > 0 && sample < count; i -= 1, sample += 1) {
      offsets[sample] = offset;
      offset += sizes[sample]!;
    }
  }

  const times = new Float64Array(count);
  for (let i = 0, sample = 0, time = 0; i < view.getUint32(stts.start + 4); i += 1) {
    const step = view.getUint32(stts.start + 12 + i * 8);
    for (let n = view.getUint32(stts.start + 8 + i * 8); n > 0 && sample < count; n -= 1, sample += 1, time += step) times[sample] = time;
  }
  const ctts = table('ctts');
  if (ctts) {
    for (let i = 0, sample = 0; i < view.getUint32(ctts.start + 4); i += 1) {
      for (let n = view.getUint32(ctts.start + 8 + i * 8); n > 0 && sample < count; n -= 1, sample += 1) times[sample]! += view.getInt32(ctts.start + 12 + i * 8);
    }
  }
  for (let i = 0; i < count; i += 1) times[i] = times[i]! / scale + shift;

  const stss = table('stss');
  const isKey = new Uint8Array(count).fill(stss ? 0 : 1);
  if (stss) for (let i = 0; i < view.getUint32(stss.start + 4); i += 1) isKey[view.getUint32(stss.start + 8 + i * 4) - 1] = 1;

  const matrix = tkhd.start + (view.getUint8(tkhd.start) === 1 ? 52 : 40);
  const turn = Math.round((Math.atan2(view.getInt32(matrix + 4), view.getInt32(matrix)) * 180) / Math.PI / 90) * 90;
  const rotation = ((turn + 360) % 360) as Mp4Track['rotation'];
  return { kind: handler === 'vide' ? 'video' : 'audio', ...description, rotation, offsets, sizes, times, isKey };
}

/** An index larger than this belongs to a file many hours long. */
const MAX_INDEX = 200_000_000;

/** Tracks this app can decode itself. Empty for other kinds of file. */
export async function readMp4(file: Blob): Promise<Mp4Track[]> {
  for (let at = 0; at + 8 <= file.size;) {
    const view = new DataView(await file.slice(at, at + 16).arrayBuffer());
    let size = view.getUint32(0);
    if (size === 1 && view.byteLength === 16) size = view.getUint32(8) * 2 ** 32 + view.getUint32(12);
    else if (size === 0) size = file.size - at;
    if (size < 8) return [];
    if (typeAt(view, 4) === 'moov') {
      if (size > MAX_INDEX) return [];
      const index = new DataView(await file.slice(at, at + size).arrayBuffer());
      const [moov] = boxesIn(index, 0, index.byteLength);
      const mvhd = moov && find(index, moov, 'mvhd');
      if (!moov || !mvhd) return [];
      const boxes = boxesIn(index, moov.start, moov.end);
      // Fragmented files keep their index in pieces throughout the file.
      if (boxes.some((box) => box.type === 'mvex')) return [];
      const scale = index.getUint32(mvhd.start + (index.getUint8(mvhd.start) === 1 ? 20 : 12));
      return boxes.filter((box) => box.type === 'trak').map((trak) => readTrack(index, trak, scale)).filter((track) => track !== null);
    }
    at += size;
  }
  return [];
}
