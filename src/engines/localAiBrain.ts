import type { ChatMessage, ProjectKind } from '../types/studio';
import { tokenize } from './semanticSearch';
import type { LocalAiMemoryState } from './localAiMemory';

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
  taughtNote?: string;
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
  {
    id: 'loomis-character',
    topic: 'Loomis Head & Bridgman/Proko Character Rig',
    tags: ['loomis', 'human', 'character', 'portrait', 'head', 'face', 'anatomy', 'reilly', 'bridgman', 'proko', 'pose', 'contrapposto', 'chibi', 'karakter', 'manusia', 'wajah', 'anatomi', 'sketsa'],
    kind: '3d',
    en: 'Character generation fuses classical drawing methods into 2D SVG and 3D Three.js: Andrew Loomis cranial sphere with flattened side planes and brow/nose/chin thirds, Reilly rhythm curves, Bridgman ribcage/pelvis wedges, Proko line of action, 4 head-ratio scales (3.5–8 heads), 5 poses, and toggleable blueprint guides (inspired by draw-tools, drawing-practice, and sketchlings).',
    idn: 'Generator karakter memadukan teknik gambar klasik ke SVG 2D dan Three.js 3D: bola kranium Loomis dengan sisi datar dan sepertiga alis/hidung/dagu, garis ritme Reilly, blok rusuk/panggul Bridgman, line of action Proko, 4 rasio tubuh (3.5–8 kepala), 5 pose dinamis, dan panduan blueprint yang bisa di-toggle.',
  },
  {
    id: 'self-learning-repair',
    topic: 'Local AI Memory, Anti-Repetition & Self-Repair',
    tags: ['memory', 'memori', 'learn', 'belajar', 'self', 'repair', 'perbaiki', 'variation', 'variasi', 'repeat', 'sama', 'prompt', 'knowledge', 'pengetahuan', 'feedback'],
    en: 'Karsa Local AI persists learned style weights, user-taught notes ("remember: ..."), and prompt variation counters offline. Each prompt is hashed semantically so distinct prompts pick different layouts, palettes, scenes, grooves, and seeds, while automatic self-repair fixes invalid colors, out-of-range BPM/duration, or missing layers.',
    idn: 'AI Lokal Karsa menyimpan preferensi gaya, catatan ajaran pengguna ("ingat: ..."), dan penghitung variasi secara offline. Setiap prompt dianalisis secara semantik agar hasil selalu berbeda sesuai isi prompt, sementara self-repair otomatis memperbaiki warna tidak valid, angka di luar batas, atau layer kosong.',
  },
  {
    id: 'local-mini-drama',
    topic: 'Multi-Scene Drama Bible & Dual Prompts (LocalMiniDrama)',
    tags: ['drama', 'minidrama', 'localminidrama', 'storyboard', 'script', 'naskah', 'skrip', 'dialogue', 'dialog', 'character', 'bible', 'framing', 'episode', 'dual'],
    kind: 'video',
    en: 'Video Studio integrates LocalMiniDrama-style multi-scene scripting: a persistent character bible (appearance, outfit, voice tone) injected into dual still-image and motion-video prompts per shot, complete with camera framing (wide/medium/closeup/over-shoulder/POV), dialogue lines, and JSON/TXT script export.',
    idn: 'Video Studio mengadopsi sistem drama multi-adegan ala LocalMiniDrama: character bible konsisten (penampilan, kostum, suara) yang disuntikkan otomatis ke dual prompt gambar & video tiap shot, lengkap dengan framing kamera (wide/medium/closeup/over-shoulder/POV), dialog, serta ekspor naskah JSON/TXT.',
  },
  {
    id: 'godot-ecs-pixi',
    topic: 'Godot .tscn, Scene Hierarchy, Crafty ECS & PixiJS Atlas',
    tags: ['godot', 'tscn', 'g3n', 'crafty', 'ecs', 'entity', 'component', 'pixi', 'pixijs', 'spritesheet', 'manifest', 'atlas', 'hierarchy', 'engine'],
    kind: '3d',
    en: 'Interoperability bridges cover major open-source game engines: 3D Studio exports Godot 4 .tscn scene trees (Node3D, MeshInstance3D, Camera3D, DirectionalLight3D), SVG/Sprite exports include PixiJS { frames, meta } spritesheet manifests, and GameRules ships a lightweight Crafty-inspired 2D ECS kernel.',
    idn: 'Interoperabilitas lintas engine kini mencakup format game open-source populer: 3D Studio mengekspor scene Godot 4 (.tscn) lengkap dengan hirarki Node3D/MeshInstance3D/Camera3D/Light, ekspor sprite menyertakan manifest PixiJS { frames, meta }, dan GameRules memuat kernel ECS 2D ringan ala Crafty.',
  },
  {
    id: 'localai-router',
    topic: 'OpenAI-Compatible LocalAI Router & Skill Pipeline',
    tags: ['localai', 'openai', 'v1', 'endpoint', 'router', 'pipeline', 'packaged', 'completions', 'speech', 'embeddings', 'health', 'score'],
    en: 'Modeled after mudler/LocalAI and local-ai-packaged, Karsa maps every studio modality onto normalized /v1/* endpoint contracts (/v1/chat/completions, /v1/images/generations, /v1/audio/speech, /v1/embeddings) backed by an offline deterministic fallback and a 6-stage skill pipeline with live health scoring.',
    idn: 'Mengadopsi pola mudler/LocalAI dan local-ai-packaged, Karsa memetakan setiap modalitas ke kontrak endpoint standar /v1/* (/v1/chat/completions, /v1/images/generations, /v1/audio/speech, /v1/embeddings) dengan cadangan offline deterministik serta pipeline skill 6 tahap lengkap dengan skor kesehatan AI.',
  },
  {
    id: 'three-layer-stack',
    topic: '3-Layer Procedural Stack (Asaro, Reilly, Hampton, PBR, OKLCH)',
    tags: ['asaro', 'reilly', 'hampton', 'bridgman', 'robo', 'bean', 'ik', 'kuwahara', 'watercolor', 'stipple', 'low-poly', 'lsystem', 'wfc', 'sdf', 'oklch', 'notan', 'pbr', 'sss', 'fresnel', 'shading', 'photoreal', 'perspective'],
    kind: 'svg',
    en: 'Photorealistic procedural drawing stacks three layers: (1) Form construction (7 head methods: Loomis, Asaro planes, Reilly rhythm, Bridgman wedge, Hampton, Box, 68 landmarks; 7 body methods including Robo Bean and analytic 2-bone IK; 1/2/3/5-point & isometric perspective grids), (2) Physical shading (Lambert, Blinn-Phong, Fresnel, AO, SSS, bounce, Notan-5 value quantization), and (3) Procedural texture & world synthesis (fBM/Voronoi noise, Kuwahara painterly filter, watercolor, stipple, L-System flora, WFC cities, SDF raymarch sculptures, OKLCH harmonies).',
    idn: 'Gambar prosedural fotorealistis menumpuk 3 lapis: (1) Konstruksi bentuk (7 metode kepala: Loomis, bidang Asaro, ritme Reilly, baji Bridgman, Hampton, Box, 68 landmark; 7 metode badan termasuk Robo Bean & IK 2-tulang analitik; grid perspektif 1/2/3/5 titik & isometrik), (2) Shading cahaya fisik (Lambert, Blinn-Phong, Fresnel, AO, SSS, pantulan, kuantisasi Notan-5), dan (3) Tekstur & dunia prosedural (noise fBM/Voronoi, filter Kuwahara, cat air, stipple, flora L-System, kota WFC, patung SDF, harmoni warna OKLCH).',
  },
  {
    id: 'game-asset-generators',
    topic: 'Game Asset SVG Generators (Parallax, Props, HUD, 8-Dir Atlas)',
    tags: ['parallax', 'hud', 'props', 'item', 'minimap', 'weapon', 'potion', 'sidescroller', 'background', 'asset', 'aset', 'sheet', 'turnaround', '8-dir', '8dir', 'atlas', 'kit'],
    kind: 'svg',
    en: 'Built-in game asset generators produce ready-to-export vector kits directly in SVG Studio: multi-layer parallax side-scroller backgrounds (parallax-scene), item & prop icon sheets with blades, shields, potions, chests, and crystals (game-props), modular sci-fi/fantasy HUD overlays with health bars, minimap, and quest panels (game-hud), plus 8-direction character turnaround atlases and 3x3 technique study sheets.',
    idn: 'Generator aset game bawaan menghasilkan kit vektor siap ekspor langsung di SVG Studio: latar parallax berlapis untuk side-scroller (parallax-scene), lembar ikon item & properti berisi pedang, perisai, ramuan, peti, dan kristal (game-props), kit HUD modular dengan bar HP, minimap, dan panel misi (game-hud), serta atlas karakter 8 arah dan lembar studi 3x3.',
  },
];

export function detectLanguage(text: string): 'en' | 'id' {
  const idWords = /\b(dan|yang|untuk|dengan|dari|atau|tidak|bisa|buat|buatkan|jelaskan|bagaimana|gimana|tolong|saya|aku|kamu|di|ke|ini|itu|adalah|cara|fitur|warna|gambar|suara|file|unggah|unduh|simpan|hemat|cepat|ringan|desain|tampilan|layar|hp|ponsel)\b/i;
  return idWords.test(text) ? 'id' : 'en';
}

export function detectTargetKind(text: string): ProjectKind {
  const p = text.toLowerCase();
  const isSvgAsset = /\b(svg|poster|logo|graphic|gambar|image|png|webp|jpg|vector|vektor|layer|ilustrasi|loomis|portrait|potret|sketch|sketsa|draw|lukis|emblem|cityscape|pixi|sprite|ascii|parallax|hud|props|asaro|kuwahara|watercolor|stipple|lsystem|wfc|sdf)\b/.test(p);
  if (/\b(game|gim|play|arcade|puzzle|platformer|main|shooter|runner|racer|balap|ecs|crafty)\b/.test(p) && !/\b(parallax|hud|props|sprite|pixi|sheet|atlas|asset|aset)\b/.test(p)) return 'game';
  if (/\b(3d|gltf|glb|fbx|obj|stl|godot|tscn|g3n|mesh|scene|station|lighthouse|courtyard|tower|pavilion|joglo|rover|spire|rig|mannequin|terrain)\b/.test(p)) return '3d';
  if (/\b(human|character|hero|warrior|knight|karakter|manusia|pahlawan|ksatria|chibi)\b/.test(p) && !/\b(draw|sketch|portrait|svg|2d|gambar|lukis|sketsa|poster|potret)\b/.test(p)) return '3d';
  if (/\b(audio|sound|suara|dolby|surround|5\.1|stereo|hrtf|music|musik|beat|loop|wav|mp3|song|lagu|tts|voice|sfx)\b/.test(p)) return 'audio';
  if (/\b(video|clip|reel|webm|mp4|mov|animate|animasi|motion|film|storyboard|drama|dialogue|dialog|naskah|skrip)\b/.test(p)) return 'video';
  if (isSvgAsset) return 'svg';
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
  memory?: LocalAiMemoryState,
): LocalBrainReply {
  const trimmed = query.trim();
  const lang = detectLanguage(trimmed);
  const intent = detectIntent(trimmed);
  const suggestedKind = detectTargetKind(trimmed);

  // Explicit user teaching command ("remember: ..." / "ingat: ..." / "learn: ..." / "pelajari: ...")
  const teachMatch = trimmed.match(/^(?:remember|learn|ingat|pelajari)\s*[:,-]?\s+(.+)$/i);
  if (teachMatch && teachMatch[1].trim().length > 3) {
    const note = teachMatch[1].trim();
    return {
      text: lang === 'id'
        ? `Tersimpan di memori AI lokal! Saya akan mengingat dan memakai catatan ini pada diskusi berikutnya: "${note}".`
        : `Saved to Local AI memory! I will remember and apply this note in future replies: "${note}".`,
      intent: 'chat',
      suggestedKind,
      shouldAutoCreate: false,
      language: lang,
      matchedTopics: ['Local AI Memory'],
      model: 'local-brain-rag-v3',
      taughtNote: note,
    };
  }

  // Memory status inquiry
  if (/\b(memory status|status ai|status memori|what do you remember|apa yang kamu ingat)\b/i.test(trimmed) && memory) {
    const topSkill = Object.entries(memory.skillUsage).sort((a, b) => b[1] - a[1])[0];
    return {
      text: lang === 'id'
        ? `Ringkasan AI Lokal: ${memory.totalGenerations} hasil dibuat, ${memory.taughtKnowledge.length} catatan memori kustom, ${memory.repairCount} perbaikan otomatis selesai. Keahlian paling sering dipakai: ${topSkill?.[0]?.toUpperCase() || 'WEB'} (${topSkill?.[1] || 0}×). Ketik "ingat: <aturan/preferensi>" untuk melatih saya.`
        : `Local AI summary: ${memory.totalGenerations} generations, ${memory.taughtKnowledge.length} custom memory notes, ${memory.repairCount} automatic self-repairs completed. Top skill: ${topSkill?.[0]?.toUpperCase() || 'WEB'} (${topSkill?.[1] || 0}×). Type "remember: <rule/preference>" to teach me.`,
      intent: 'chat',
      suggestedKind,
      shouldAutoCreate: false,
      language: lang,
      matchedTopics: ['Local AI Memory'],
      model: 'local-brain-rag-v3',
    };
  }

  const matches = retrieveKnowledge(trimmed, 2);
  const queryTokens = tokenize(trimmed, true);
  const taughtHits = (memory?.taughtKnowledge ?? []).filter((entry) =>
    queryTokens.some((tok) => entry.tags.includes(tok) || entry.content.toLowerCase().includes(tok)),
  ).slice(0, 2);

  // Pull brief prior user context if question is short/follow-up
  const lastUserTopic = [...history]
    .reverse()
    .find((m) => m.role === 'user' && m.text !== trimmed && m.text.length > 6)?.text;

  const isGreeting = /^(hi|hello|hey|halo|hai|selamat\s+(pagi|siang|sore|malam)|test|tes)\b[!.?]*$/i.test(trimmed);
  if (isGreeting) {
    return {
      text: lang === 'id'
        ? 'Halo! Saya asisten AI lokal Karsa Studio (offline, punya memori & self-repair). Saya bisa membuat web (5 layout), gambar SVG/Loomis/cityscape, karakter 3D Loomis & 7 model lain, audio 3D/5.1 Surround, video, dan game. Ketik "ingat: ..." untuk melatih preferensi Anda.'
        : 'Hi! I am Karsa Studio’s offline local AI assistant with memory and self-repair. Ask me to build 5-layout websites, Loomis portraits/drawings & diverse SVGs, 3D Loomis characters & 7 scenes, 3D/5.1 audio, videos, or games. Type "remember: ..." to teach me your preferences.',
      intent: 'chat',
      suggestedKind: 'web',
      shouldAutoCreate: false,
      language: lang,
      matchedTopics: [],
      model: 'local-brain-rag-v3',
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

  if (taughtHits.length > 0 && !shouldAutoCreate) {
    for (const hit of taughtHits) {
      lines.push(lang === 'id' ? `• [Memori Anda] ${hit.content}` : `• [Your Memory] ${hit.content}`);
    }
  }

  return {
    text: lines.join('\n\n'),
    intent,
    suggestedKind,
    shouldAutoCreate,
    language: lang,
    matchedTopics: [...matches.map((m) => m.topic), ...taughtHits.map((t) => t.topic)],
    model: 'local-brain-rag-v3',
  };
}
