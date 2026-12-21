// Uygulama dosyalarını ve motorları (Pyodide, Vosk ses tanıma) önbelleğe alır; internet yokken de açılır.
// Motor dosyaları (motor/) uygulamanın kendi sitesinden gelir; önbelleğe girmeden önce sha256 özetleri
// motor/ozetler.js ile denetlenir, tutmayan dosya kullanılmaz. Hiçbir dış siteye bağlanılmaz.
importScripts("motor/ozetler.js");
const ONBELLEK = "sondajlog-v70";  // uygulama.js'deki SURUM ile aynı tutulur
const MOTOR_ONBELLEGI = "logvera-motor-v2";  // ses.js'deki SES_MOTOR_ONBELLEGI ile aynı
const UYGULAMA = [
  "./", "index.html", "stil.css", "acilis.js", "poppins-800.woff2", "uygulama.js", "isci.js", "rakam_agi.js",
  "rakam_cekirdek.wasm", "rakam_agirliklari.bin", "gorsel_okuma.py", "karot_olcum.py", "telefon.py",
  "manifest.webmanifest", "simge-180.png", "simge-192.png", "simge-512.png", "simge-1024.png", "logo-isaret.png",
  "temalar.js", "tema.js", "yazi/yazi.css", "ses.js", "ses_sayi.js", "motor/ozetler.js",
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

  // Motor dosyaları sürüm numaralı klasörlerde, değişmez: önce önbellek, yoksa indirilip özeti denetlenir.
  // "?ham=1" isteği (ses.js modeli ilerleme göstererek kendisi indirip denetler) olduğu gibi geçer.
  const motor = motorYolu(adres);
  if (motor) {
    if (adres.searchParams.has("ham")) return;
    olay.respondWith(motorDosyasi(motor));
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

function motorYolu(adres) {
  if (adres.origin !== self.location.origin) return null;
  const kapsam = new URL(self.registration.scope).pathname;
  const goreli = decodeURIComponent(adres.pathname.slice(kapsam.length));
  return self.MOTOR_OZETLERI[goreli] ? goreli : null;
}

async function sha256(tampon) {
  const ozet = await crypto.subtle.digest("SHA-256", tampon);
  return [...new Uint8Array(ozet)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function motorDosyasi(goreli) {
  const onbellek = await caches.open(MOTOR_ONBELLEGI);
  const anahtar = new URL(goreli, self.registration.scope).href;
  const kayitli = await onbellek.match(anahtar);
  if (kayitli) return kayitli;
  const yanit = await fetch(anahtar, { cache: "no-cache", credentials: "same-origin" });
  if (!yanit.ok) return yanit;
  const tampon = await yanit.arrayBuffer();
  if ((await sha256(tampon)) !== self.MOTOR_OZETLERI[goreli]) {
    return new Response(`Dosya doğrulanamadı, kullanılmadı: ${goreli}`, { status: 502, statusText: "Ozet tutmuyor" });
  }
  const dogru = new Response(tampon, { headers: { "Content-Type": yanit.headers.get("Content-Type") || "application/octet-stream" } });
  await onbellek.put(anahtar, dogru.clone());
  return dogru;
}
