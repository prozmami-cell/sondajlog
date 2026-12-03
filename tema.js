// Tema: sayfa çizilmeden önce (head içinde, stil.css'ten önce) seçili temanın renkleri, yazı tipi ve deseni kök öğeye
// yazılır; açılışta yanlış renk görünmez. Temalar temalar.js'de (araclar/tema_uret.py üretir).
// Ayarlar (sondajlog.ayarlar): tema, tema_sistem (sistem görünümüne uy), tema_koyu, tema_acik.
const TEMA_DEGISKENLERI = {
  bg: "--bg", text: "--text", muted: "--muted", surface: "--surface", border: "--border", accent: "--accent",
  onAccent: "--on-accent", accentSoft: "--accent-soft", good: "--good", ring: "--ring", ringRest: "--ring-rest", field: "--field",
};

function temaAyarlari() {
  try { return JSON.parse(localStorage.getItem("sondajlog.ayarlar") || "{}") || {}; } catch (hata) { return {}; }
}

const sistemKoyuMu = () => !!window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;

function seciliTemaKimligi(ayarlar = temaAyarlari()) {
  const gecerli = (kimlik, yedek) => (TEMALAR[kimlik] ? kimlik : yedek);
  if (ayarlar.tema_sistem) return sistemKoyuMu() ? gecerli(ayarlar.tema_koyu, VARSAYILAN_KOYU) : gecerli(ayarlar.tema_acik, VARSAYILAN_ACIK);
  return gecerli(ayarlar.tema, VARSAYILAN_TEMA);
}

// "#rrggbb" ya da "rgba(r,g,b,a)" → [r, g, b, a]
function renkCoz(renk) {
  const hex = /^#([0-9a-f]{6})$/i.exec(renk);
  if (hex) return [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)).concat(1);
  const r = /rgba?\(([^)]+)\)/.exec(renk);
  const p = r ? r[1].split(",").map(Number) : [0, 0, 0, 1];
  return [p[0], p[1], p[2], p[3] ?? 1];
}

// yarı saydam rengin zemin üstündeki opak karşılığı (pencereler, açılır listeler saydam olamaz)
function opakRenk(ust, alt) {
  const [r, g, b, a] = renkCoz(ust), z = renkCoz(alt);
  return "#" + [r, g, b].map((k, i) => Math.round(k * a + z[i] * (1 - a)).toString(16).padStart(2, "0")).join("");
}

function temaDegiskenleri(kimlik) {
  const t = TEMALAR[kimlik], d = {};
  for (const [anahtar, ad] of Object.entries(TEMA_DEGISKENLERI)) d[ad] = t.renk[anahtar];
  d["--surface-solid"] = opakRenk(t.renk.surface, t.renk.bg);
  d["--field-solid"] = opakRenk(t.renk.field, d["--surface-solid"]);
  d["--font"] = t.yazi;
  d["--desen"] = `url("desen/${kimlik}.svg")`;
  return d;
}

// öğeye (varsayılan: sayfanın kökü) temanın değişkenlerini yazar; mini önizlemeler de bununla boyanır
function temaDegiskenleriniYaz(oge, kimlik) {
  for (const [ad, deger] of Object.entries(temaDegiskenleri(kimlik))) oge.style.setProperty(ad, deger);
  oge.dataset.mod = TEMALAR[kimlik].mod;
}

function temayiUygula(kimlik = seciliTemaKimligi()) {
  if (!TEMALAR[kimlik]) kimlik = VARSAYILAN_TEMA;
  const kok = document.documentElement, t = TEMALAR[kimlik];
  temaDegiskenleriniYaz(kok, kimlik);
  kok.dataset.tema = kimlik;
  kok.style.colorScheme = t.mod === "acik" ? "light" : "dark";
  // durum çubuğu: açık temada koyu simgeler, koyu temada açık simgeler (iPhone bunu uygulama açılırken okur)
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", t.renk.bg);
  document.querySelector('meta[name="apple-mobile-web-app-status-bar-style"]')
    ?.setAttribute("content", t.mod === "acik" ? "default" : "black-translucent");
  window.dispatchEvent(new CustomEvent("temadegisti", { detail: kimlik }));
  return kimlik;
}

temayiUygula();
// "Sistem görünümüne uy" açıkken telefon karanlık / aydınlık moda geçince tema da değişir (önizleme sırasında değil)
window.matchMedia?.("(prefers-color-scheme: dark)").addEventListener?.("change", () => {
  if (temaAyarlari().tema_sistem && !window.temaOnizlemede) temayiUygula();
});
