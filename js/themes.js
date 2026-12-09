// Loads theme folders from /themes. Each folder has a theme.json; the list of
// folders is themes/themes.json. Theme files are teacher-editable, so every
// value is validated and text is only ever inserted with textContent.

const FALLBACK = {
  id: 'classic',
  name: 'Classic',
  description: 'Calm and simple',
  colors: { accent: '#1f4e9c', onAccent: '#ffffff', accentText: '#1f4e9c', soft: '#f3f6fb' },
  tileUrl: null,
  cardBackUrl: null,
  cheerImageUrls: [],
  celebrationImageUrl: null,
  cheers: ['Great job!', 'You got it!', 'Nice work!', 'Keep going!'],
  sound: 'chime',
  soundUrl: null,
  credits: [],
};

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6})$/i;
const SAFE_ID = /^[a-z0-9][a-z0-9_-]*$/i;
const SAFE_FILE = /^[\w][\w .-]*\.(svg|png|jpe?g|webp|gif|avif)$/i;
const SAFE_SOUND_FILE = /^[\w][\w .-]*\.(mp3|ogg|wav|m4a)$/i;
const SAFE_JSON_FILE = /^[\w][\w .-]*\.json$/i;

function fileUrl(id, file, pattern = SAFE_FILE) {
  if (typeof file !== 'string' || !pattern.test(file) || file.includes('..')) return null;
  return `themes/${id}/${encodeURIComponent(file)}`;
}

function cleanText(value, max, fallback) {
  return typeof value === 'string' && value.trim() ? value.trim().slice(0, max) : fallback;
}

export function normalizeTheme(id, raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const colors = { ...FALLBACK.colors };
  if (r.colors && typeof r.colors === 'object') {
    for (const key of Object.keys(colors)) {
      if (HEX.test(r.colors[key] ?? '')) colors[key] = r.colors[key];
    }
  }
  const cheers = Array.isArray(r.cheers)
    ? r.cheers.filter((c) => typeof c === 'string' && c.trim()).map((c) => c.trim().slice(0, 60))
    : [];
  return {
    id,
    name: cleanText(r.name, 30, id),
    description: cleanText(r.description, 60, ''),
    colors,
    tileUrl: fileUrl(id, r.tile),
    cardBackUrl: fileUrl(id, r.cardBack),
    cheerImageUrls: (Array.isArray(r.cheerImages) ? r.cheerImages : []).map((f) => fileUrl(id, f)).filter(Boolean),
    celebrationImageUrl: fileUrl(id, r.celebrationImage),
    cheers: cheers.length ? cheers : FALLBACK.cheers,
    sound: typeof r.sound === 'string' ? r.sound : 'chime',
    soundUrl: fileUrl(id, r.soundFile, SAFE_SOUND_FILE),
    credits: [],
  };
}

const httpsUrl = (v) => (typeof v === 'string' && /^https:\/\/[^\s"<>]+$/.test(v) ? v : '');

/** Optional credits file named by theme.json's "credits" field: [{ file, title, author, license, licenseUrl, source, changes }] */
export function normalizeCredits(id, raw) {
  if (!Array.isArray(raw)) return [];
  return raw.filter((c) => c && typeof c === 'object').map((c) => ({
    thumbUrl: fileUrl(id, c.file),
    title: cleanText(c.title, 120, 'Photo'),
    author: cleanText(c.author, 120, 'Unknown'),
    license: cleanText(c.license, 40, ''),
    licenseUrl: httpsUrl(c.licenseUrl),
    source: httpsUrl(c.source),
    changes: cleanText(c.changes, 80, ''),
  }));
}

async function getJson(url) {
  const res = await fetch(url, { cache: 'no-cache' });
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  return res.json();
}

/** Returns an array of normalized themes (never empty). */
export async function loadThemes() {
  let ids = [];
  try {
    const list = await getJson('themes/themes.json');
    ids = (Array.isArray(list?.themes) ? list.themes : []).filter((id) => typeof id === 'string' && SAFE_ID.test(id));
  } catch {
    ids = [];
  }
  const loaded = await Promise.all(ids.map(async (id) => {
    try {
      const raw = await getJson(`themes/${id}/theme.json`);
      const theme = normalizeTheme(id, raw);
      const creditsUrl = fileUrl(id, raw?.credits, SAFE_JSON_FILE);
      if (creditsUrl) {
        try { theme.credits = normalizeCredits(id, await getJson(creditsUrl)); } catch { /* bad credits file */ }
      }
      return theme;
    } catch {
      return null;
    }
  }));
  const themes = loaded.filter(Boolean);
  return themes.length ? themes : [FALLBACK];
}

export function pick(list, random = Math.random) {
  return list.length ? list[Math.floor(random() * list.length)] : null;
}
