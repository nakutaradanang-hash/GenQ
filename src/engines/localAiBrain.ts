import type { ChatMessage, ProjectKind } from '../types/studio';
import { tokenize } from './semanticSearch';

export type LocalIntent =
  | 'create'
  | 'explain'
  | 'optimize'
  | 'code'
  | 'design'
  | 'debug'
  | 'audio'
  | 'scene3d'
  | 'video'
  | 'game'
  | 'plan'
  | 'chat';

export interface KnowledgeDoc {
  id: string;
  topic: string;
  tags: string[];
  kind?: ProjectKind;
  en: string;
  idn: string;
  snippet?: string;
}

export interface LocalBrainReply {
  text: string;
  intent: LocalIntent;
  suggestedKind: ProjectKind;
  shouldAutoCreate: boolean;
  language: 'en' | 'id';
  matchedTopics: string[];
  model: string;
}

export const LOCAL_KNOWLEDGE_BASE: KnowledgeDoc[] = [
  {
    id: 'mobile-perf',
    topic: 'Low-RAM Android Performance (itel A70)',
    tags: ['mobile', 'android', 'itel', 'a70', 'ram', 'memory', 'performance', 'fast', 'cepat', 'ringan', 'hemat', 'optimasi', 'optimize', 'low', 'entry'],
    en: 'To stay smooth on 2GB RAM Android devices (e.g. itel A70): keep active quantized models to 1 LRU slot (<=256 MB), cap WebGL DPR to 1.0, disable heavy shadow maps, avoid backdrop-blur over canvases, use transform/opacity animations only, and defer heavy work to Web Workers.',
    idn: 'Agar tetap mulus di Android RAM 2GB (seperti itel A70): batasi model AI lokal aktif hanya 1 slot LRU (<=256 MB), kunci DPR WebGL ke 1.0, matikan shadow map berat, hindari backdrop-blur di atas canvas, pakai animasi transform/opacity saja, dan pindahkan proses berat ke Web Worker.',
    snippet: 'renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, limits.maxDpr));',
  },
  {
    id: 'quantized-ai',
    topic: 'Quantized Offline AI Architecture',
    tags: ['ai', 'local', 'offline', 'quantized', 'int4', 'int8', 'q4', 'smollm', 'llm', 'model', 'wasm', 'webgpu', 'worker', 'lokal', 'rag', 'bm25'],
    en: 'A reliable offline AI stack layers three tiers: (1) Quantized edge weights (Q4_K_M for text, INT4 for diffusion/image, INT8 for embeddings/audio/game), (2) Single-slot LRU RAM governor with Cache Storage/OPFS manifests, and (3) Zero-RAM deterministic procedural + DSP engines so every feature still runs offline without crashing.',
    idn: 'Arsitektur AI offline yang tangguh memakai 3 lapis: (1) Bobot model terkuantisasi (Q4_K_M untuk teks, INT4 untuk gambar, INT8 untuk embedding/audio/game), (2) Pengatur RAM 1-slot LRU dengan cache manifest di OPFS/Cache Storage, dan (3) Engine prosedural + DSP tanpa RAM besar agar semua fitur tetap jalan offline tanpa crash.',
  },
  {
    id: 'web-zip',
    topic: 'Web Project Packaging & ZIP Export',
    tags: ['web', 'website', 'html', 'css', 'js', 'zip', 'export', 'upload', 'download', 'bundle', 'pwa', 'unduh', 'unggah', 'arsip'],
    kind: 'web',
    en: 'A portable web project ZIP should bundle index.html, styles.css, app.js, manifest.webmanifest, project.json, and README.md. When importing a ZIP, extract index.html, inline CSS/JS safely in a sandboxed iframe, and preserve original metadata for round-trip editing.',
    idn: 'File ZIP proyek web portabel sebaiknya berisi index.html, styles.css, app.js, manifest.webmanifest, project.json, dan README.md. Saat mengunggah ZIP, baca index.html lalu tampilkan aman di iframe sandbox sambil mempertahankan metadata proyek.',
    snippet: 'const zip = new JSZip(); zip.file("index.html", html); const blob = await zip.generateAsync({ type: "blob" });',
  },
  {
    id: 'three-formats',
    topic: '3D GLTF, GLB, and FBX Pipelines',
    tags: ['3d', 'gltf', 'glb', 'fbx', 'three', 'threejs', 'blender', 'unity', 'mesh', 'model', 'scene', 'export', 'import', 'upload', 'download'],
    kind: '3d',
    en: 'For 3D interoperability: use GLB (binary glTF 2.0) for compact web/mobile delivery, GLTF JSON for inspection/editing, and FBX for Blender/Unity/Unreal handoff. Auto-center imported models using Box3 bounding boxes, normalize scale to ~3 units, and dispose old GPU geometries on swap to prevent VRAM leaks.',
    idn: 'Untuk interoperabilitas 3D: pakai GLB (glTF 2.0 biner) agar ringan di web/HP, GLTF JSON untuk inspeksi, dan FBX untuk Blender/Unity/Unreal. Setelah impor model, hitung Box3 untuk auto-center dan normalisasi ukuran ke ~3 unit, lalu dispose geometri lama agar VRAM tidak bocor.',
    snippet: 'new GLTFExporter().parse(sceneRoot, (bin) => saveBlob("scene.glb", bin), console.error, { binary: true });',
  },
  {
    id: 'spatial-audio',
    topic: '3D Spatial, Stereo & 5.1 Surround Audio',
    tags: ['audio', 'sound', 'suara', 'dolby', 'surround', '5.1', '3d', 'spatial', 'hrtf', 'stereo', 'wav', 'music', 'musik', 'lofi', 'bpm', 'mix', 'master'],
    kind: 'audio',
    en: 'Spatial audio uses Web Audio PannerNode (HRTF) with X/Y/Z listener coordinates and distance attenuation. For multi-channel export: Stereo 2.0 writes 2 interleaved PCM channels; 5.1 Surround writes a standards-compliant 6-channel WAVE_FORMAT_EXTENSIBLE WAV (FL, FR, FC, LFE low-passed <120Hz, BL, BR delayed ~18ms; channel mask 0x3F).',
    idn: 'Audio 3D spasial memakai Web Audio PannerNode (HRTF) dengan posisi X/Y/Z dan peredaman jarak. Untuk ekspor multi-kanal: Stereo 2.0 menulis 2 kanal PCM; Surround 5.1 menulis WAV 6 kanal berstandar WAVE_FORMAT_EXTENSIBLE (FL, FR, FC, LFE low-pass <120Hz, BL, BR dengan delay ~18ms; channel mask 0x3F).',
  },
  {
    id: 'video-pipeline',
    topic: 'Video Compositing & Export',
    tags: ['video', 'clip', 'reel', 'webm', 'mp4', 'mov', 'fps', 'encode', 'mediarecorder', 'motion', 'animate', 'animasi', 'film', 'export', 'upload'],
    kind: 'video',
    en: 'Blend uploaded video/photos with typography inside a single Canvas2D compositor using luminance-adaptive text color. Capture via canvas.captureStream(cappedFps) and MediaRecorder (preferring video/mp4 when supported or video/webm VP8 for broad Android compatibility).',
    idn: 'Gabungkan video/foto yang diunggah dengan tipografi di satu compositor Canvas2D menggunakan warna teks adaptif. Rekam lewat canvas.captureStream(cappedFps) dan MediaRecorder (pilih video/mp4 jika didukung, atau video/webm VP8 agar kompatibel luas di Android).',
  },
  {
    id: 'game-design',
    topic: '2D/3D Game Loops & Controls',
    tags: ['game', 'arcade', 'puzzle', 'platformer', 'jump', 'collision', 'fps', 'score', 'combo', 'mobile', 'touch', 'kontrol', 'main', 'gim'],
    kind: 'game',
    en: 'Keep game simulation pure and clamped (dt <= 0.05s) so tab switches never tunnel entities. Pair responsive controls (coyote time ~0.1s, jump buffer ~0.12s, touch hold buttons >=48px on mobile) with readable enemy silhouettes, windup telegraphs, subtle hitstop, and screen shake.',
    idn: 'Pisahkan logika simulasi game dan batasi delta time (dt <= 0.05s) agar entity tidak menembus tembok. Kombinasikan kontrol responsif (coyote time ~0.1s, jump buffer ~0.12s, tombol sentuh >=48px di HP) dengan siluet musuh jelas, sinyal windup, hitstop singkat, dan screen shake halus.',
  },
  {
    id: 'ui-minimal',
    topic: 'Minimalist Ergonomic UI Design',
    tags: ['ui', 'ux', 'design', 'desain', 'layout', 'minimal', 'minimalis', 'clean', 'bersih', 'ergonomis', 'collapsible', 'menu', 'color', 'warna', 'contrast', 'kontras', 'font', 'typography'],
    en: 'Minimalist mobile UX means one primary action per screen, collapsible secondary menus/filters, >=44px touch targets, <=15% sticky viewport height, strong text contrast (>=4.5:1), zero unrequested popups, and generous whitespace so first-time users feel oriented immediately.',
    idn: 'UX mobile minimalis berarti satu aksi utama per layar, menu/filter sekunder yang bisa dilipat (collapsible), target sentuh >=44px, header/nav sticky <=15% layar, kontras teks tajam (>=4.5:1), tanpa pop-up mengganggu, dan ruang kosong lega.',
  },
  {
    id: 'svg-raster',
    topic: 'Layered SVG & Image Export',
    tags: ['svg', 'image', 'gambar', 'png', 'webp', 'jpg', 'vector', 'vektor', 'layer', 'poster', 'logo', 'icon', 'ikon', 'sanitasi', 'dompurify'],
    kind: 'svg',
    en: 'Always sanitize imported/generated SVG markup with DOMPurify before rendering. Keep editable artwork in named layers (background, focal disc, accents, typography) and cap raster PNG/WebP/JPG export scaling on 2GB RAM phones to avoid Canvas OOM crashes.',
    idn: 'Selalu sanitasi markup SVG hasil impor/generasi memakai DOMPurify sebelum ditampilkan. Simpan karya dalam layer terstruktur dan batasi skala ekspor PNG/WebP/JPG pada ponsel RAM 2GB agar tidak terjadi crash kehabisan memori.',
  },
  {
    id: 'database-sync',
    topic: 'Offline-First Storage & Cloud Sync',
    tags: ['database', 'sql', 'cloud', 'sync', 'sinkron', 'indexeddb', 'offline', 'drive', 'google', 'backup', 'simpan', 'save', 'pwa'],
    en: 'Persist every edit locally in IndexedDB immediately so offline sessions never lose work. When connectivity and sign-in return, sync records to PostgreSQL (Cloud SQL) using user-scoped IDs and offer one-tap Google Drive backup for portable archives.',
    idn: 'Simpan setiap perubahan langsung ke IndexedDB agar kerja offline tidak pernah hilang. Saat online dan sudah masuk akun, sinkronkan data ke PostgreSQL (Cloud SQL) dan sediakan cadangan Google Drive satu ketukan.',
  },
  {
    id: 'storyboard-subtitles',
    topic: 'Multi-Shot Video Storyboard & Subtitles',
    tags: ['storyboard', 'shot', 'scene', 'subtitle', 'caption', 'srt', 'vtt', 'webvtt', 'agnes', 'narration', 'tts', 'transition', 'multi-shot', 'takari'],
    kind: 'video',
    en: 'Multi-shot video mode splits one prompt into timed shots with fade/slide transitions, cinematic style presets (Documentary, Golden Hour, Blockbuster, Film Noir, Moody Drama, Watercolor), live burned-in captions, TTS narration, and downloadable SRT/WebVTT subtitle files — running fully offline.',
    idn: 'Mode video multi-shot membagi satu prompt menjadi beberapa adegan berdurasi dengan transisi fade/slide, preset gaya sinematik (Documentary, Golden Hour, Blockbuster, Film Noir, Moody Drama, Watercolor), subtitle langsung di layar, narasi TTS, serta ekspor file SRT/WebVTT sepenuhnya offline.',
  },
  {
    id: 'mungil-eco-engine',
    topic: 'MungilEngine Low-RAM Eco Tuning',
    tags: ['mungil', 'eco', 'itel', 'a70', 'dynamic', 'resolution', 'culling', 'seed', 'prng', 'fnv1a', 'budget', 'heap', 'ema', 'mobile', 'android'],
    kind: 'game',
    en: 'Integrated MungilEngine primitives keep mobile gameplay crisp on 2GB RAM Android phones: EMA dynamic resolution scaling (0.60x–1.00x), strict subsystem memory budgets (96 MB ultra-low eco cap), zero-GC viewport culling, and deterministic FNV-1a/Xorshift32 prompt seeds.',
    idn: 'Utilitas MungilEngine yang dilebur menjaga performa game mulus di Android RAM 2GB: penskalaan resolusi dinamis EMA (0.60x–1.00x), batas memori subsistem ketat (96 MB mode eco ultra-low), viewport culling nol-GC, dan seed deterministik FNV-1a/Xorshift32 dari prompt.',
  },
];

export function detectLanguage(text: string): 'en' | 'id' {
  const idWords = /\b(dan|yang|untuk|dengan|dari|atau|tidak|bisa|buat|buatkan|jelaskan|bagaimana|gimana|tolong|saya|aku|kamu|di|ke|ini|itu|adalah|cara|fitur|warna|gambar|suara|file|unggah|unduh|simpan|hemat|cepat|ringan|desain|tampilan|layar|hp|ponsel)\b/i;
  return idWords.test(text) ? 'id' : 'en';
}

export function detectTargetKind(text: string): ProjectKind {
  const p = text.toLowerCase();
  if (/\b(game|gim|play|arcade|puzzle|platformer|main|shooter|runner)\b/.test(p)) return 'game';
  if (/\b(3d|gltf|glb|fbx|mesh|scene|station|lighthouse|courtyard|tower|model)\b/.test(p)) return '3d';
  if (/\b(audio|sound|suara|dolby|surround|5\.1|stereo|hrtf|music|musik|beat|loop|wav|mp3|song|lagu|tts|voice)\b/.test(p)) return 'audio';
  if (/\b(video|clip|reel|webm|mp4|mov|animate|animasi|motion|film)\b/.test(p)) return 'video';
  if (/\b(svg|poster|logo|graphic|gambar|image|png|webp|jpg|vector|vektor|layer|ilustrasi)\b/.test(p)) return 'svg';
  if (/\b(research|brief|study|riset|analisis|compare|banding|plan|rencana)\b/.test(p)) return 'research';
  return 'web';
}

export function detectIntent(text: string): LocalIntent {
  const p = text.toLowerCase();
  if (/^(build|create|make|generate|buat|buatkan|bikin|design a|rancang)\b/i.test(p.trim())) return 'create';
  if (/\b(how|what|why|explain|apa|bagaimana|gimana|kenapa|jelaskan)\b/.test(p)) return 'explain';
  if (/\b(optimize|fast|ram|memory|itel|low|perf|cepat|ringan|hemat|optimasi)\b/.test(p)) return 'optimize';
  if (/\b(code|snippet|script|function|html|css|js|typescript|kode|contoh)\b/.test(p)) return 'code';
  if (/\b(debug|error|fix|bug|crash|masalah|gagal|perbaiki)\b/.test(p)) return 'debug';
  if (/\b(plan|roadmap|steps|step|rencana|langkah|arsitektur)\b/.test(p)) return 'plan';
  if (/\b(dolby|surround|5\.1|stereo|audio|sound|suara)\b/.test(p)) return 'audio';
  if (/\b(gltf|glb|fbx|3d|mesh|blender|unity)\b/.test(p)) return 'scene3d';
  if (/\b(video|mp4|webm|mov|fps)\b/.test(p)) return 'video';
  if (/\b(game|gim|arcade|puzzle)\b/.test(p)) return 'game';
  if (/\b(ui|ux|design|desain|layout|minimal|color|warna|font)\b/.test(p)) return 'design';
  return 'chat';
}

/**
 * Lightweight BM25-inspired retriever over LOCAL_KNOWLEDGE_BASE (zero external calls).
 */
export function retrieveKnowledge(query: string, limit = 2): KnowledgeDoc[] {
  const tokens = tokenize(query, true);
  if (tokens.length === 0) return [];
  const docCount = LOCAL_KNOWLEDGE_BASE.length;
  const df = new Map<string, number>();

  for (const tok of tokens) {
    let count = 0;
    for (const doc of LOCAL_KNOWLEDGE_BASE) {
      const hay = `${doc.topic} ${doc.tags.join(' ')} ${doc.en} ${doc.idn}`.toLowerCase();
      if (hay.includes(tok)) count++;
    }
    df.set(tok, count);
  }

  const scored = LOCAL_KNOWLEDGE_BASE.map((doc) => {
    const tagSet = new Set(doc.tags.map((t) => t.toLowerCase()));
    const body = `${doc.topic} ${doc.en} ${doc.idn}`.toLowerCase();
    let score = 0;
    for (const tok of tokens) {
      const freq = df.get(tok) || 0;
      const idf = Math.log(1 + (docCount - freq + 0.5) / (freq + 0.5));
      if (tagSet.has(tok)) score += 2.6 * idf;
      else if (doc.tags.some((t) => t.includes(tok) || tok.includes(t))) score += 1.4 * idf;
      else if (body.includes(tok)) score += 0.7 * idf;
    }
    return { doc, score };
  });

  return scored
    .filter((entry) => entry.score > 0.35)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((entry) => entry.doc);
}

export function generateLocalBrainReply(
  query: string,
  history: ChatMessage[] = [],
  roleId = 'architect',
): LocalBrainReply {
  const trimmed = query.trim();
  const lang = detectLanguage(trimmed);
  const intent = detectIntent(trimmed);
  const suggestedKind = detectTargetKind(trimmed);
  const matches = retrieveKnowledge(trimmed, 2);

  // Pull brief prior user context if question is short/follow-up
  const lastUserTopic = [...history]
    .reverse()
    .find((m) => m.role === 'user' && m.text !== trimmed && m.text.length > 6)?.text;

  const isGreeting = /^(hi|hello|hey|halo|hai|selamat\s+(pagi|siang|sore|malam)|test|tes)\b[!.?]*$/i.test(trimmed);
  if (isGreeting) {
    return {
      text: lang === 'id'
        ? 'Halo! Saya asisten AI lokal Karsa Studio (berjalan penuh secara offline). Anda bisa meminta saya membuat website/ZIP, gambar SVG/PNG, model 3D GLB/GLTF/FBX, audio 3D/5.1 Surround, video, game, atau menjawab pertanyaan teknis dan optimasi mobile.'
        : 'Hi! I am Karsa Studio’s local offline AI assistant. Ask me to create websites/ZIP archives, layered SVG/images, 3D GLB/GLTF/FBX scenes, 3D/5.1 surround audio, videos, games, or get architecture and low-RAM mobile optimization guidance.',
      intent: 'chat',
      suggestedKind: 'web',
      shouldAutoCreate: false,
      language: lang,
      matchedTopics: [],
      model: 'local-brain-rag-v2',
    };
  }

  const lines: string[] = [];
  const shouldAutoCreate = intent === 'create';

  if (shouldAutoCreate) {
    lines.push(
      lang === 'id'
        ? `Siap! Saya membuka generator ${suggestedKind.toUpperCase()} lokal untuk "${trimmed}".`
        : `Ready! Opening the local ${suggestedKind.toUpperCase()} generator for "${trimmed}".`,
    );
  } else if (matches.length > 0) {
    for (const doc of matches) {
      lines.push(lang === 'id' ? `• ${doc.topic}: ${doc.idn}` : `• ${doc.topic}: ${doc.en}`);
      if (doc.snippet && (intent === 'code' || intent === 'explain' || intent === 'optimize' || intent === 'scene3d')) {
        lines.push(`  Code: ${doc.snippet}`);
      }
    }
  } else if (intent === 'plan') {
    lines.push(
      lang === 'id'
        ? `Rencana ringkas untuk "${trimmed}":\n1. Definisikan tujuan inti & target perangkat (prioritaskan layar 360px RAM 2GB).\n2. Bangun prototipe ${suggestedKind.toUpperCase()} terlebih dulu secara offline.\n3. Ekspor hasil ke format standar (ZIP/HTML, GLB/GLTF/FBX, WAV 5.1/Stereo, atau WebM/MP4).`
        : `Concise plan for "${trimmed}":\n1. Lock the core goal and target low-RAM mobile screens first (360px / 2GB).\n2. Build a working offline ${suggestedKind.toUpperCase()} prototype in Studio.\n3. Export cleanly to open formats (ZIP/HTML, GLB/GLTF/FBX, 5.1/Stereo WAV, or WebM/MP4).`,
    );
  } else if (intent === 'debug') {
    lines.push(
      lang === 'id'
        ? 'Langkah cepat cek masalah lokal: aktifkan Device Profile "Lite" di Menu untuk memangkas RAM, bersihkan cache model yang tidak dipakai, cek apakah file yang diunggah sesuai format (.zip/.html, .png/.svg, .glb/.gltf/.fbx, .wav/.mp3, .mp4/.webm), lalu ulangi ekspor.'
        : 'Quick local troubleshooting checklist: switch Device Profile to "Lite" in Menu to lower RAM usage, clear unused model pack manifests, verify the uploaded file format (.zip/.html, .png/.svg, .glb/.gltf/.fbx, .wav/.mp3, .mp4/.webm), and retry.',
    );
  } else {
    const contextHint = lastUserTopic
      ? lang === 'id'
        ? ` Melanjutkan konteks "${lastUserTopic.slice(0, 48)}":`
        : ` Building on "${lastUserTopic.slice(0, 48)}":`
      : '';
    const roleTip = roleId === 'copywriter'
      ? lang === 'id'
        ? 'pakai kalimat pendek, kata kerja aktif, dan satu ajakan aksi jelas.'
        : 'use short sentences, active verbs, and one clear call to action.'
      : roleId === 'game'
        ? lang === 'id'
          ? 'mulai dengan inti kontrol sentuh >=48px, siluet musuh kontras, dan umpan balik audio singkat.'
          : 'lead with >=48px touch controls, high-contrast enemy silhouettes, and crisp audio feedback.'
        : lang === 'id'
          ? 'jaga satu aksi utama per layar, kontras teks tajam, dan target sentuh minimal 44px.'
          : 'keep one primary action per screen, strong text contrast, and >=44px touch targets.';
    lines.push(
      lang === 'id'
        ? `Saran lokal untuk "${trimmed}".${contextHint} Saya merekomendasikan format ${suggestedKind.toUpperCase()} — ${roleTip} Ketik "buat ${trimmed}" untuk langsung menghasilkan proyeknya.`
        : `Local recommendation for "${trimmed}".${contextHint} Start with the ${suggestedKind.toUpperCase()} studio — ${roleTip} Type "create ${trimmed}" to generate it immediately.`,
    );
  }

  return {
    text: lines.join('\n\n'),
    intent,
    suggestedKind,
    shouldAutoCreate,
    language: lang,
    matchedTopics: matches.map((m) => m.topic),
    model: 'local-brain-rag-v2',
  };
}
