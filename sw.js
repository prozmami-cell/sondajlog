// Uygulama dosyalarını ve okuma motorunu (Pyodide) önbelleğe alır; internet yokken de açılır.
const ONBELLEK = "sondajlog-v67";  // uygulama.js'deki SURUM ile aynı tutulur
const MOTOR_ONBELLEGI = "sondajlog-motor-v1";
const UYGULAMA = [
  "./", "index.html", "stil.css", "acilis.js", "poppins-800.woff2", "uygulama.js", "isci.js", "rakam_agi.js",
  "rakam_cekirdek.wasm", "rakam_agirliklari.bin", "gorsel_okuma.py", "karot_olcum.py", "telefon.py",
  "manifest.webmanifest", "simge-180.png", "simge-192.png", "simge-512.png", "simge-1024.png", "logo-isaret.png",
  "temalar.js", "tema.js", "yazi/yazi.css",
  // tema yazı tipleri ve Ana Sayfa desenleri (araclar/tema_uret.py)
  ...["SpaceGrotesk", "Inter", "Manrope", "IBMPlexSans", "Archivo", "Sora", "Outfit", "PlusJakartaSans", "JetBrainsMono", "Rubik"]
    .flatMap((aile) => [`yazi/${aile}-latin.woff2`, `yazi/${aile}-latin-ext.woff2`]),
  ...["grafit", "acik_saha", "zumrut", "toprak", "beton", "indigo", "kizil_kanyon", "buzul", "zumrut_gece", "zumrut_aydinlik",
    "antrasit_lime", "volkanik"].map((kimlik) => `desen/${kimlik}.svg`),
];

self.addEventListener("install", (olay) => {
  olay.waitUntil(caches.open(ONBELLEK).then((onbellek) => onbellek.addAll(UYGULAMA)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (olay) => {
  olay.waitUntil(
    caches.keys()
      .then((adlar) => Promise.all(adlar.filter((ad) => ad !== ONBELLEK && ad !== MOTOR_ONBELLEGI).map((ad) => caches.delete(ad))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (olay) => {
  const istek = olay.request;
  if (istek.method !== "GET") return;
  const adres = new URL(istek.url);

  // Pyodide dosyaları sürüm numaralı, değişmez: önce önbellek
  if (adres.hostname === "cdn.jsdelivr.net") {
    olay.respondWith(caches.open(MOTOR_ONBELLEGI).then(async (onbellek) => {
      const kayitli = await onbellek.match(istek);
      if (kayitli) return kayitli;
      const yanit = await fetch(istek);
      if (yanit.ok) onbellek.put(istek, yanit.clone());
      return yanit;
    }));
    return;
  }

  // Uygulama dosyaları: internet varsa en güncelini al, yoksa önbellekten aç. Tarayıcının HTTP önbelleği
  // (GitHub Pages 10 dk) atlanır, yoksa yeni sürüm yayındayken eski dosya gelebilir.
  if (adres.origin === self.location.origin) {
    olay.respondWith(fetch(istek.url, { cache: "no-cache", credentials: "same-origin" }).then((yanit) => {
      if (yanit.ok) {
        const kopya = yanit.clone();
        olay.waitUntil(caches.open(ONBELLEK).then((onbellek) => onbellek.put(istek, kopya)));
      }
      return yanit;
    }).catch(() => caches.match(istek, { ignoreSearch: true })));
  }
});
