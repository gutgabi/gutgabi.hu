import { Env, sha256Hex } from './security';

interface BunnyCollectionRaw {
  guid: string;
  name: string;
  videoCount: number;
}

interface BunnyVideoRaw {
  guid: string;
  title: string;
  length: number;
  status: number;
  dateUploaded: string;
  collectionId: string | null;
  thumbnailFileName: string | null;
}

interface BunnyListResponse<T> {
  totalItems: number;
  items: T[];
}

export interface PublicCollection {
  id: string;
  name: string;
  count: number;
}

export interface PublicVideo {
  id: string;
  title: string;
  durationLabel: string;
  durationSec: number;
  collectionId: string;
  collectionName: string;
  thumbnailUrl: string;
  dateUploaded: string;
}

const BUNNY_API = 'https://video.bunnycdn.com';
const STATUS_FINISHED = 4;

async function bunnyGet<T>(env: Env, path: string): Promise<T> {
  const libId = env.BUNNY_LIBRARY_ID || '826224';
  if (!env.BUNNY_API_KEY) {
    throw new Error('Hiányzó Bunny Stream API beállítás.');
  }
  const res = await fetch(`${BUNNY_API}/library/${libId}${path}`, {
    headers: { AccessKey: env.BUNNY_API_KEY, Accept: 'application/json' },
  });
  if (!res.ok) throw new Error(`Bunny API hiba (${res.status})`);
  return (await res.json()) as T;
}

function formatDuration(seconds: number): string {
  const s = Math.max(0, Math.round(seconds || 0));
  const mins = Math.floor(s / 60);
  const remSec = s % 60;
  if (mins >= 60) {
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h} óra ${m} perc` : `${h} óra`;
  }
  return mins > 0 ? `${mins} perc` : `${remSec} mp`;
}

export async function listBunnyLibrary(env: Env): Promise<{ collections: PublicCollection[]; videos: PublicVideo[] }> {
  const colRes = await bunnyGet<BunnyListResponse<BunnyCollectionRaw>>(env, '/collections?itemsPerPage=100');
  const colMap = new Map<string, string>();
  for (const c of colRes.items || []) colMap.set(c.guid, c.name);

  const rawVideos: BunnyVideoRaw[] = [];
  for (let page = 1; page <= 15; page++) {
    const vRes = await bunnyGet<BunnyListResponse<BunnyVideoRaw>>(env, `/videos?page=${page}&itemsPerPage=100`);
    rawVideos.push(...(vRes.items || []));
    if (rawVideos.length >= vRes.totalItems || (vRes.items || []).length === 0) break;
  }

  const cdnHost = env.BUNNY_CDN_HOSTNAME || 'vz-718588a4-ba0.b-cdn.net';
  const videos: PublicVideo[] = [];
  const counts = new Map<string, number>();

  for (const v of rawVideos) {
    if (v.status !== STATUS_FINISHED) continue;
    const cid = v.collectionId && colMap.has(v.collectionId) ? v.collectionId : 'egyeb';
    const cname = cid === 'egyeb' ? 'Egyéb videók' : (colMap.get(cid) || 'Egyéb videók');
    counts.set(cid, (counts.get(cid) || 0) + 1);
    const thumbFile = v.thumbnailFileName || 'thumbnail.jpg';
    videos.push({
      id: v.guid,
      title: v.title.replace(/\.(mp4|mov|m4v|avi)$/i, '').trim(),
      durationSec: v.length || 0,
      durationLabel: formatDuration(v.length || 0),
      collectionId: cid,
      collectionName: cname,
      thumbnailUrl: `https://${cdnHost}/${v.guid}/${thumbFile}`,
      dateUploaded: v.dateUploaded,
    });
  }

  const collections: PublicCollection[] = [];
  for (const c of colRes.items || []) {
    const cnt = counts.get(c.guid) || 0;
    if (cnt > 0) collections.push({ id: c.guid, name: c.name, count: cnt });
  }
  const otherCnt = counts.get('egyeb') || 0;
  if (otherCnt > 0) collections.push({ id: 'egyeb', name: 'Egyéb videók', count: otherCnt });

  return { collections, videos };
}

export async function buildSignedEmbedUrl(env: Env, videoId: string, ttlSeconds = 4 * 3600): Promise<string> {
  const libId = env.BUNNY_LIBRARY_ID || '826224';
  const base = `https://iframe.mediadelivery.net/embed/${libId}/${encodeURIComponent(videoId)}`;
  const params = 'autoplay=true&preload=true&responsive=true';
  if (!env.BUNNY_TOKEN_KEY) return `${base}?${params}`;
  const expires = Math.floor(Date.now() / 1000) + ttlSeconds;
  const token = await sha256Hex(`${env.BUNNY_TOKEN_KEY}${videoId}${expires}`);
  return `${base}?token=${token}&expires=${expires}&${params}`;
}
