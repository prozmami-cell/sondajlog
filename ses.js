// ---------- Sesli giriş: dokun-başlat / dokun-durdur, yazıya dökme (Aşama 1) ve sekmelere göre doldurma (Aşama 3) ----------
// Ses tanıma telefonun içinde, Vosk (vosk-browser) ile yapılır; ses hiçbir yere gönderilmez. Motor ve Türkçe model
// uygulamanın kendi sitesinden (motor/) gelir; model ilk kullanımda bir kez indirilir, özeti denetlenir, sonra
// Vosk onu telefonun deposunda (IndexedDB) açık tutar ve internet gerekmez.
// Kullanıcının kararı (21.12.2026): onay kartı yok; söylenen dinleme bitince doğrudan yazılır. Yazma, sekmenin kendi
// düğmesini (Değerleri Kaydet, Hesapla ve Kaydet) çağırır: doğrulamalar elle girişle aynıdır; hatalıysa hiçbir şey
// yazılmaz ve nedeni gösterilir. Manevralar sekmesinde sesli giriş yok. Yazılan her girişin söylenen asıl metni
// kuyunun "ses_kayitlari" listesinde saklanır. Log Tanımlama'da yanlış anlaşılan sözcükler Ayarlar'daki sözlükle düzelir.

const SES_SEKMELERI = ["spt", "tcr", "tanim"];
const SES_MOTORU = "motor/vosk-0.0.8/vosk.js";
const SES_MODELI = "motor/vosk-model-small-tr-0.3.tar.gz";
const SES_MOTOR_ONBELLEGI = "logvera-motor-v2";  // sw.js'deki MOTOR_ONBELLEGI ile aynı
const DEPO_SES_MODELI = "sondajlog.ses_modeli";   // modelin Vosk deposuna açıldığı (özetiyle)
const SES_AZAMI_SN = 60;

let sesModeli = null;          // yüklenmiş Vosk modeli
let sesModelYuklemesi = null;  // süren yükleme (Promise)
let sesDinleme = null;         // { akis, baglam, kaynak, dugum, tanima, baslangic, zamanlayici, bitti, parcalar, kelimeler }
let sesHazirlaniyor = false;

const sesMetni = (metin) => { $("ses-durum").textContent = metin; };

// iPhone'da titreşim (navigator.vibrate) yok; iOS 18'den beri "switch" kutusu değişince dokunsal geri bildirim verir.
// Yalnızca dokunuşun içinde çağrılınca çalışır.
function sesTitret() {
  if (navigator.vibrate) { navigator.vibrate(30); return; }
  $("ses-titresim-etiket").click();
}

function sesPaneliniAc() {
  $("ses-panel").hidden = false;
}

function sesPaneliniKapat() {
  if (sesDinleme) return;
  $("ses-panel").hidden = true;
}

function sesSekmeDegisti(ad) {
  const goster = SES_SEKMELERI.includes(ad);
  $("ses-dugme").hidden = !goster;
  document.body.classList.toggle("ses-var", goster);
  if (!goster) {
    if (sesDinleme) sesDurdur();
    $("ses-panel").hidden = true;
  }
}

async function sesOzeti(tampon) {
  const ozet = await crypto.subtle.digest("SHA-256", tampon);
  return [...new Uint8Array(ozet)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function sesBetigiYukle(adres) {
  return new Promise((coz, reddet) => {
    if (window.Vosk) { coz(); return; }
    const betik = Object.assign(document.createElement("script"), { src: adres });
    betik.onload = () => (window.Vosk ? coz() : reddet(new Error("Ses motoru yüklenemedi.")));
    betik.onerror = async () => {
      // sw.js özeti tutmayan dosyayı 502 ile reddeder; internet yokluğundan ayırt edilsin
      const durum = await fetch(adres).then((y) => y.status, () => 0);
      reddet(new Error(durum === 502
        ? "Ses motoru doğrulanamadı: dosya beklenen dosya değil, güvenlik için kullanılmadı."
        : "Ses motoru yüklenemedi (internet yoksa bir kez bağlanıp yeniden deneyin)."));
    };
    document.head.appendChild(betik);
  });
}

// Modeli ilerleme göstererek indirir, özetini denetler ve motor önbelleğine koyar (Vosk oradan alır).
async function sesModeliniIndir() {
  const beklenen = self.MOTOR_OZETLERI?.[SES_MODELI];
  if (!beklenen) throw new Error("Ses modelinin özeti bulunamadı.");
  const adres = new URL(SES_MODELI, location.href).href;
  const onbellek = await caches.open(SES_MOTOR_ONBELLEGI);
  if (await onbellek.match(adres)) return;
  // "?ham=1": sw.js bu isteği önbelleğe karışmadan geçirir; özet burada denetlenir
  const yanit = await fetch(adres + "?ham=1", { cache: "no-store" });
  if (!yanit.ok) throw new Error(`Ses modeli indirilemedi (HTTP ${yanit.status}).`);
  const toplam = Number(yanit.headers.get("Content-Length")) || 0;
  const okuyucu = yanit.body.getReader();
  const parcalar = [];
  let alinan = 0;
  $("ses-ilerleme").hidden = false;
  for (;;) {
    const { done, value } = await okuyucu.read();
    if (done) break;
    parcalar.push(value);
    alinan += value.length;
    const mb = (alinan / 1e6).toFixed(1);
    sesMetni(toplam ? `Ses modeli indiriliyor… ${mb} / ${(toplam / 1e6).toFixed(1)} MB` : `Ses modeli indiriliyor… ${mb} MB`);
    if (toplam) $("ses-ilerleme").firstElementChild.style.width = `${Math.min(100, (alinan / toplam) * 100)}%`;
  }
  const tampon = await new Blob(parcalar).arrayBuffer();
  sesMetni("Ses modeli doğrulanıyor…");
  if ((await sesOzeti(tampon)) !== beklenen) throw new Error("Ses modeli doğrulanamadı (dosya beklenen dosya değil); kullanılmadı.");
  await onbellek.put(adres, new Response(tampon, { headers: { "Content-Type": "application/gzip" } }));
}

function sesModeliniYukle() {
  if (sesModeli) return Promise.resolve(sesModeli);
  if (sesModelYuklemesi) return sesModelYuklemesi;
  sesModelYuklemesi = (async () => {
    const baslangic = performance.now();
    try {
      await sesBetigiYukle(SES_MOTORU);
      const kurulu = localStorage.getItem(DEPO_SES_MODELI) === self.MOTOR_OZETLERI?.[SES_MODELI];
      if (!kurulu) await sesModeliniIndir();
      sesMetni(kurulu ? "Ses modeli açılıyor…" : "Ses modeli telefona kuruluyor (bir kez)…");
      const model = await Vosk.createModel(new URL(SES_MODELI, location.href).href, -1);
      localStorage.setItem(DEPO_SES_MODELI, self.MOTOR_OZETLERI[SES_MODELI]);
      // model artık Vosk'un deposunda: önbellekteki arşiv kopyası yer kaplamasın
      caches.open(SES_MOTOR_ONBELLEGI).then((o) => o.delete(new URL(SES_MODELI, location.href).href)).catch(() => {});
      sesModeli = model;
      $("ses-bilgi").textContent = `Model ${((performance.now() - baslangic) / 1000).toFixed(1)} sn'de yüklendi.`;
      return model;
    } catch (hata) {
      localStorage.removeItem(DEPO_SES_MODELI);
      throw hata;
    } finally {
      sesModelYuklemesi = null;
      $("ses-ilerleme").hidden = true;
    }
  })();
  return sesModelYuklemesi;
}

function mikrofonHatasi(hata) {
  const ad = hata?.name || "";
  if (ad === "NotAllowedError" || ad === "SecurityError") {
    return "Mikrofon izni verilmedi.\n\nSesli giriş için Logvera'nın mikrofonu kullanmasına izin verin: iPhone Ayarlar › Safari › " +
      "Mikrofon › \"Sor\" ya da \"İzin Ver\". Sonra düğmeye yeniden dokunun; iPhone izni yeniden soracaktır.";
  }
  if (ad === "NotFoundError" || ad === "OverconstrainedError") return "Telefonda kullanılabilir bir mikrofon bulunamadı.";
  if (ad === "NotReadableError") return "Mikrofon şu an başka bir uygulama tarafından kullanılıyor (ör. telefon görüşmesi). Kapatıp yeniden deneyin.";
  return "Mikrofon açılamadı: " + (hata?.message || hata);
}

async function sesDugmesineDokunuldu() {
  if (sesDinleme) { sesTitret(); sesDurdur(); return; }
  if (sesHazirlaniyor) return;
  sesPaneliniAc();
  if (!navigator.mediaDevices?.getUserMedia) {
    sor("Sesli Giriş", "Bu tarayıcı mikrofona erişime izin vermiyor. Logvera'yı Safari'den ya da ana ekrandaki simgesinden açın.", [["Tamam", true, true]]);
    return;
  }
  const kurulu = localStorage.getItem(DEPO_SES_MODELI) === self.MOTOR_OZETLERI?.[SES_MODELI];
  if (!kurulu && !sesModeli) {
    const evet = await sor("Ses Modeli", "Sesli giriş için Türkçe ses modeli (yaklaşık 37 MB) bir kez indirilecek. Wi-Fi'de indirmeniz " +
      "önerilir. Sonra internet olmadan da çalışır; sesiniz telefondan çıkmaz.", [["İndir", true, true], ["Vazgeç", false]]);
    if (!evet) { sesPaneliniKapat(); return; }
    sesHazirlaniyor = true;
    try {
      await sesModeliniYukle();
      sesMetni("Hazır. Konuşmak için mikrofon düğmesine dokunun.");
    } catch (hata) {
      sesMetni("Ses modeli hazırlanamadı.");
      sor("Sesli Giriş", String(hata?.message || hata), [["Tamam", true, true]]);
    } finally {
      sesHazirlaniyor = false;
    }
    return;
  }
  await sesBaslat();
}

async function sesBaslat() {
  sesHazirlaniyor = true;
  $("ses-dugme").classList.add("hazirlaniyor");
  // ses bağlamı dokunuşun içinde açılmalı (iPhone sonradan açılanı sessiz bırakır)
  const Baglam = window.AudioContext || window.webkitAudioContext;
  const baglam = new Baglam();
  baglam.resume();
  sesTitret();
  let akis = null;
  try {
    const [akis_] = await Promise.all([
      navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 }, video: false }),
      sesModeliniYukle(),
    ]);
    akis = akis_;
  } catch (hata) {
    akis?.getTracks().forEach((iz) => iz.stop());
    baglam.close();
    sesHazirlaniyor = false;
    $("ses-dugme").classList.remove("hazirlaniyor");
    const mikrofon = hata && typeof hata.name === "string" && hata.name.endsWith("Error") && hata.name !== "Error";
    sesMetni(mikrofon ? "Mikrofon açılamadı." : "Ses modeli hazırlanamadı.");
    sor(mikrofon ? "Mikrofon" : "Sesli Giriş", mikrofon ? mikrofonHatasi(hata) : String(hata?.message || hata), [["Tamam", true, true]]);
    return;
  }

  // sayı söylenen sekmelerde Vosk yalnız sayı sözcüklerini dinler: gürültüde "kırk beş" başka bir sözcüğe kaymaz;
  // listede olmayan söz (SPT, TCR gibi) "[unk]" olur ve sayıları birbirinden ayırır. Tanım'da serbest konuşma.
  const sekme = aktifSekme;
  const tanima = SES_SAYI_SEKMELERI.includes(sekme)
    ? new sesModeli.KaldiRecognizer(baglam.sampleRate, JSON.stringify(SES_SAYI_GRAMERI))
    : new sesModeli.KaldiRecognizer(baglam.sampleRate);
  tanima.setWords(true);
  const dinleme = { akis, baglam, tanima, sekme, baslangic: performance.now(), parcalar: [], kelimeler: [], bitti: null };
  tanima.on("result", (mesaj) => {
    const metin = mesaj.result.text?.trim();
    if (metin) dinleme.parcalar.push(metin);
    dinleme.kelimeler.push(...(mesaj.result.result || []));
    sesMetniniGoster(dinleme, "");
    dinleme.bitti?.();
  });
  tanima.on("partialresult", (mesaj) => sesMetniniGoster(dinleme, mesaj.result.partial || ""));
  tanima.on("error", (mesaj) => { sesMetni("Ses tanıma hatası: " + mesaj.error); });

  dinleme.kaynak = baglam.createMediaStreamSource(akis);
  dinleme.dugum = baglam.createScriptProcessor(4096, 1, 1);
  dinleme.dugum.onaudioprocess = (olay) => {
    const veri = olay.inputBuffer.getChannelData(0);
    let toplam = 0;
    for (let i = 0; i < veri.length; i += 4) toplam += veri[i] * veri[i];
    const seviye = Math.min(1, Math.sqrt(toplam / (veri.length / 4)) * 6);
    $("ses-dugme").style.setProperty("--seviye", seviye.toFixed(2));
    try { tanima.acceptWaveform(olay.inputBuffer); } catch (hata) { /* tek parça kaçarsa dinleme sürer */ }
  };
  dinleme.kaynak.connect(dinleme.dugum);
  dinleme.dugum.connect(baglam.destination);  // bağlanmazsa bazı tarayıcılar onaudioprocess'i çağırmaz (çıkış sessiz)
  dinleme.zamanlayici = setInterval(() => {
    const gecen = (performance.now() - dinleme.baslangic) / 1000;
    $("ses-sure").textContent = `${Math.floor(gecen)} / ${SES_AZAMI_SN} sn`;
    if (gecen >= SES_AZAMI_SN) sesDurdur();
  }, 250);

  sesDinleme = dinleme;
  sesHazirlaniyor = false;
  $("ses-dugme").classList.remove("hazirlaniyor");
  $("ses-dugme").classList.add("dinliyor");
  $("ses-dugme").setAttribute("aria-label", "Dinlemeyi durdur");
  $("ses-metin").textContent = "";
  $("ses-metin").classList.add("bos");
  $("ses-sonuc").hidden = true;
  sesMetni(SES_IPUCLARI[sekme] || "Dinliyorum… bitince düğmeye yeniden dokunun.");
}

function sesMetniniGoster(dinleme, ara) {
  const kutu = $("ses-metin");
  kutu.textContent = "";
  kutu.classList.toggle("bos", !dinleme.parcalar.length && !ara);
  if (dinleme.parcalar.length) kutu.append(sesGorunen(dinleme.parcalar.join(" ")));
  if (ara) kutu.append(Object.assign(document.createElement("span"), { className: "ses-ara", textContent: (dinleme.parcalar.length ? " " : "") + sesGorunen(ara) }));
}

async function sesDurdur() {
  const dinleme = sesDinleme;
  if (!dinleme) return;
  sesDinleme = null;
  clearInterval(dinleme.zamanlayici);
  dinleme.akis.getTracks().forEach((iz) => iz.stop());  // mikrofon hemen kapanır (turuncu nokta söner)
  dinleme.kaynak.disconnect();
  dinleme.dugum.disconnect();
  dinleme.dugum.onaudioprocess = null;
  $("ses-dugme").classList.remove("dinliyor");
  $("ses-dugme").style.removeProperty("--seviye");
  $("ses-dugme").setAttribute("aria-label", "Sesli giriş");
  sesMetni("Son sözler çözülüyor…");
  // son parçanın sonucu beklenir (en fazla 2 sn)
  await new Promise((coz) => {
    dinleme.bitti = coz;
    setTimeout(coz, 2000);
    dinleme.tanima.retrieveFinalResult();
  });
  dinleme.tanima.remove();
  dinleme.baglam.close();
  const sure = (performance.now() - dinleme.baslangic) / 1000;
  const metin = dinleme.parcalar.join(" ").trim();
  const guvenler = dinleme.kelimeler.map((k) => k.conf).filter((g) => typeof g === "number");
  const guven = guvenler.length ? Math.round((guvenler.reduce((a, b) => a + b, 0) / guvenler.length) * 100) : null;
  sesMetniniGoster(dinleme, "");
  $("ses-sure").textContent = `${sure.toFixed(1)} sn`;
  if (metin) {
    const satir = Object.assign(document.createElement("li"), { textContent: sesGorunen(metin) });
    if (guven !== null) satir.append(Object.assign(document.createElement("span"), { className: "ses-guven", textContent: ` · güven %${guven}` }));
    $("ses-gecmis").prepend(satir);
    while ($("ses-gecmis").children.length > 5) $("ses-gecmis").lastElementChild.remove();
  }
  if (!metin.replace(/\[unk\]/g, "").trim()) {
    sesMetni("Bir şey anlaşılamadı. Anlayamadım, tekrar söyler misin?");
    return;
  }
  await sesSonucuYaz(metin, dinleme.sekme);
}

function sesiKur() {
  $("ses-dugme").addEventListener("click", sesDugmesineDokunuldu);
  $("ses-kapat").addEventListener("click", sesPaneliniKapat);
  $("ses-sozluk-ekle").addEventListener("click", sesSozlugeEkle);
  $("ses-sozluk-yazilan").addEventListener("keydown", (olay) => { if (olay.key === "Enter") sesSozlugeEkle(); });
  sesSozlugunuCiz();
  // Tanım: mikrofona dokununca kutu odağı kaybeder; en son yazılan kutu hatırlanır
  $("birim-listesi").addEventListener("focusin", (olay) => { sesSonTanimKutusu = olay.target; });
  sesSekmeDegisti(aktifSekme);
  // uygulama arka plana geçerse mikrofon açık kalmasın
  document.addEventListener("visibilitychange", () => { if (document.hidden && sesDinleme) sesDurdur(); });
}

// =====================================================================================================
// Aşama 3: sekmeye göre yorum ve doğrudan yazma
// =====================================================================================================
const SES_SAYI_SEKMELERI = ["spt", "tcr"];
const SES_SAYI_GRAMERI = [
  "sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz",
  "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan", "yüz", "bin",
  "virgül", "nokta", "buçuk", "bölü", "metre", "santim", "santimetre", "tire", "ile", "[unk]",
];
const SES_IPUCLARI = {
  spt: "Dinliyorum… \u201CSPT bir: üç, dört, beş\u201D (refü: \u201Celli bölü beş\u201D)",
  tcr: "Dinliyorum… \u201Cdört elli, altı: TCR kırk santim, SCR otuz santim, RQD on santim\u201D",
  tanim: "Dinliyorum… tanımı söyleyin; son yazdığınız kutuya eklenir.",
};

let sesSonTanimKutusu = null;

const sesGorunen = (metin) => String(metin).replace(/\[unk\]/g, "…").replace(/\s+/g, " ").trim();
const sesYazi = (sayi) => yaziya(r2(sayi));

// Dinleme bitince söylenen yorumlanır ve hemen yazılır; hata varsa hiçbir şey yazılmaz.
async function sesSonucuYaz(soylenen, sekme) {
  let yorum;
  try {
    yorum = SES_YORUMLAYICILAR[sekme](soylenen);
  } catch (hata) {
    yorum = { hata: String(hata?.message || hata) };
  }
  if (yorum.hata || !yorum.uygula) {
    sesSonucGoster(`Yazılmadı: ${yorum.hata || "anlaşılamadı."}`, [], true);
    sesMetni("Yeniden söyleyin.");
    return;
  }
  const basarili = await yorum.uygula();
  if (!basarili) {
    // uygulamanın kendi uyarısı (hatalı giriş vb.) zaten gösterildi
    sesSonucGoster("Yazılmadı; uyarıya bakın.", [], true);
    sesMetni("Yeniden söyleyin.");
    return;
  }
  veri.ses_kayitlari = Array.isArray(veri.ses_kayitlari) ? veri.ses_kayitlari : [];
  veri.ses_kayitlari.push({ zaman: simdiYerel(), sekme, soylenen, yazilan: yorum.ozet });
  kaydet();
  sesSonucGoster(yorum.ozet, yorum.uyarilar || [], false);
  sesMetni("Yazıldı. Sıradakini söylemek için düğmeye dokunun.");
}

function sesSonucGoster(metin, uyarilar, hata) {
  const kutu = $("ses-sonuc");
  kutu.hidden = false;
  kutu.classList.toggle("hata", hata);
  kutu.textContent = "";
  kutu.append(Object.assign(document.createElement("div"), { className: "ses-sonuc-metin", textContent: metin }));
  for (const uyari of uyarilar) kutu.append(Object.assign(document.createElement("div"), { className: "ses-sonuc-uyari", textContent: uyari }));
}

// ---- Log Tanımlama sözlüğü: yanlış anlaşılan sözcük (ya da sözcük öbeği) → doğrusu; bu telefonda saklanır ----
const DEPO_SES_SOZLUGU = "sondajlog.ses_sozlugu";
const SES_SOZLUGU_ILK = [];  // kullanıcının kendi girdileri; hazır düzeltmeler aşağıda

// Hazır düzeltmeler: Türkçe Vosk modelinde füme, bej, kıvamda, dayanım, plastisite, taneli, kumlu, kil, silt
// sözcükleri yok; model bunları hep başka sözcüklerle yazar. Aşağıdakiler bu yanlışların denemelerde görülen
// biçimleridir (kullanıcının 21.12.2026'da verdiği terim listesi okutularak çıkarıldı). Kullanıcının kendi sözlüğü
// önce uygulanır, böylece bir hazır düzeltmeyi kendi girdisiyle değiştirebilir.
const SES_HAZIR_DUZELTMELER = [
  ["dayanın", "dayanım"], ["dayanma", "dayanım"],
  ["kullandı", "kıvamda"], ["kıvamında", "kıvamda"], ["katil", "katı"],
  ["tümü", "füme"], ["ne iyi", "bej"], ["neyi", "bej"],
  ["naneli", "taneli"], ["konulu", "kumlu"], ["kumluca", "kumlu"], ["çakıldı", "çakıl"],
  ["sağdan", "sağlam"], ["orta delici", "orta derece"], ["orta derici", "orta derece"],
  ["kırıklığı", "kırıklı"], ["kilise", "killi"],
];
// Tireli terimler (kullanıcının yazdığı biçimler): söyleyişte tire duyulmaz, sözcük sırasından konur
const SES_TIRELI_TERIMLER = [
  ["orta sert kıvamda", "orta-sert kıvamda"], ["katı sert kıvamda", "katı-sert kıvamda"],
  ["sağlam orta derece sağlam", "sağlam-orta derece sağlam"], ["orta derece sağlam zayıf", "orta derece sağlam-zayıf"],
  ["zayıf çok zayıf", "zayıf-çok zayıf"], ["az orta derece", "az-orta derece"],
  ["orta derece çok ayrışmış", "orta derece-çok ayrışmış"], ["çok yer yer tamamen", "çok-yer yer tamamen"],
];
const SES_PLASTISITE_ONU = ["düşük", "orta", "yüksek"];

function sesSozlugu() {
  try {
    const liste = JSON.parse(localStorage.getItem(DEPO_SES_SOZLUGU));
    if (Array.isArray(liste)) return liste.filter((s) => Array.isArray(s) && s.length === 2);
  } catch (hata) { /* bozuksa ilk liste */ }
  return SES_SOZLUGU_ILK.map((s) => [...s]);
}

function sesSozluguYaz(liste) {
  try { localStorage.setItem(DEPO_SES_SOZLUGU, JSON.stringify(liste)); } catch (hata) { /* depo kapalıysa bu oturumda kalır */ }
}

const sesKucuk = (metin) => String(metin).toLocaleLowerCase("tr-TR").replace(/\s+/g, " ").trim();

// sözcük sözcük eşleşir (parça eşleşmez: "kil" sözlükteyse "killi" değişmez); uzun öbekler önce denenir
function sesSozlukUygula(metin, liste = sesSozlugu()) {
  const girdiler = liste
    .map(([duyulan, yazilan]) => [sesKucuk(duyulan).split(" ").filter(Boolean), String(yazilan).trim()])
    .filter(([d]) => d.length)
    .sort((a, b) => b[0].length - a[0].length);
  const sozcukler = String(metin).split(/\s+/).filter(Boolean);
  const sonuc = [];
  for (let i = 0; i < sozcukler.length;) {
    const bulunan = girdiler.find(([d]) => d.every((s, k) => sesKucuk(sozcukler[i + k] || "") === s));
    if (bulunan) {
      if (bulunan[1]) sonuc.push(bulunan[1]);
      i += bulunan[0].length;
    } else {
      sonuc.push(sozcukler[i]);
      i += 1;
    }
  }
  return sonuc.join(" ");
}

// "plastisite" modelde yok: "plan sitesi", "yapılan sitesi", "yüksekdağ sitesi", "flash sitesi" gibi duyulur.
// "sitesi" sözcüğü ve önündeki tek yabancı sözcük "plastisite" olur; ardından "deli/dedi" gelirse "plastisiteli".
function sesPlastisiteDuzelt(metin) {
  const sozcukler = metin.split(" ").filter(Boolean);
  const sonuc = [];
  for (let i = 0; i < sozcukler.length; i++) {
    const s = sesKucuk(sozcukler[i]);
    if (s !== "sitesi" && s !== "sitesiyle") { sonuc.push(sozcukler[i]); continue; }
    const onceki = sonuc.length ? sesKucuk(sonuc[sonuc.length - 1]) : "";
    if (onceki && !SES_PLASTISITE_ONU.includes(onceki)) {
      const kok = SES_PLASTISITE_ONU.find((d) => onceki.startsWith(d));  // "yüksekdağ" → yüksek
      sonuc.pop();
      if (kok) sonuc.push(kok);
    }
    const sonraki = sesKucuk(sozcukler[i + 1] || "");
    if (["deli", "dedi", "delik", "li"].includes(sonraki)) {
      sonuc.push("plastisiteli");
      i += 1;
      if (sesKucuk(sozcukler[i + 1] || "") === "ki") { sonuc.push("kil"); i += 1; }
    } else {
      sonuc.push("plastisite");
    }
  }
  return sonuc.join(" ");
}

// Log Tanımlama metni: kullanıcı sözlüğü → hazır düzeltmeler → plastisite → tireli terimler
function sesTanimDuzelt(metin) {
  let yazi = sesSozlukUygula(metin);
  yazi = sesSozlukUygula(yazi, SES_HAZIR_DUZELTMELER);
  yazi = sesPlastisiteDuzelt(yazi);
  return sesSozlukUygula(yazi, SES_TIRELI_TERIMLER);
}

function sesSozlugunuCiz() {
  const kap = $("ses-sozluk-liste");
  kap.textContent = "";
  const liste = sesSozlugu();
  if (!liste.length) kap.append(yeniOge("p", "aciklama", "Sözlük boş."));
  liste.forEach(([duyulan, yazilan], i) => {
    const satir = yeniOge("div", "ayar-makine");
    const kaldir = yeniOge("button", "kucuk", "Kaldır");
    kaldir.onclick = () => {
      const yeni = sesSozlugu();
      yeni.splice(i, 1);
      sesSozluguYaz(yeni);
      sesSozlugunuCiz();
      ayarMesaji("ses-sozluk-mesaj", `\u201C${duyulan}\u201D kaldırıldı.`);
    };
    satir.append(yeniOge("span", "", `${duyulan} → ${yazilan || "(silinir)"}`), kaldir);
    kap.append(satir);
  });
  const hazir = $("ses-sozluk-hazir");
  if (!hazir.childElementCount) {
    for (const [duyulan, yazilan] of [...SES_HAZIR_DUZELTMELER, ["… sitesi (plan, yapılan, yüksekdağ …)", "plastisite"], ...SES_TIRELI_TERIMLER]) {
      hazir.append(yeniOge("div", "ses-hazir-satir", `${duyulan} → ${yazilan}`));
    }
    $("ses-sozluk-hazir-sayi").textContent = hazir.childElementCount;
  }
}

function sesSozlugeEkle() {
  const duyulan = sesKucuk($("ses-sozluk-duyulan").value);
  const yazilan = $("ses-sozluk-yazilan").value.replace(/\s+/g, " ").trim();
  if (!duyulan) return ayarMesaji("ses-sozluk-mesaj", "Yanlış anlaşılan sözcüğü yazın.", true);
  if (sesKucuk(yazilan) === duyulan) return ayarMesaji("ses-sozluk-mesaj", "Doğrusu, duyulandan farklı olmalı.", true);
  const liste = sesSozlugu().filter(([d]) => sesKucuk(d) !== duyulan);
  liste.push([duyulan, yazilan]);
  sesSozluguYaz(liste);
  $("ses-sozluk-duyulan").value = "";
  $("ses-sozluk-yazilan").value = "";
  sesSozlugunuCiz();
  ayarMesaji("ses-sozluk-mesaj", `\u201C${duyulan}\u201D artık \u201C${yazilan || "(silinir)"}\u201D yazılacak.`);
}

// ---- yorumlayıcılar: metin → { baslik, satirlar, uyarilar, hata, adaylar, guvenli, ozet, uygula } ----
function sesOlcuOzeti(ogeler) {
  return ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu").map((o) => SesSayi.yazi(o)).join(" · ") || "(sayı yok)";
}

function sesSptYorumu(metin) {
  const cozum = SesSayi.coz(metin, { tamsayi: true });
  const ogeler = cozum.ogeler;
  const ortak = { baslik: "SPT değerleri", adaylar: cozum.adaylar.map(sesOlcuOzeti), guvenli: cozum.guvenli, satirlar: [] };
  const olculer = ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu");
  if (olculer.some((o) => o.tur === "olcu" && (o.birim === "%" || o.deger % 1 !== 0))) {
    return { ...ortak, hata: "Darbe sayıları tam sayı olmalı (refü: \u201Celli bölü beş\u201D)." };
  }
  const darbe = (o) => (o.tur === "refu" ? `${o.darbe}/${o.cm}` : String(o.deger));
  // SPT numarası: dört sayı söylendiyse ilki; daha azsa yalnız sayılardan önce bir söz (SPT) varsa ilki
  const ilkOlcu = ogeler.findIndex((o) => o.tur === "olcu" || o.tur === "refu");
  const oncesindeSoz = ogeler.slice(0, Math.max(0, ilkOlcu)).some((o) => o.tur === "kelime");
  let numara = null, darbeler = olculer;
  if (olculer.length === 4 || (olculer.length >= 2 && olculer.length <= 3 && oncesindeSoz && olculer[0].tur === "olcu" && olculer.slice(1).some((o) => o.tur === "refu"))) {
    if (olculer[0].tur !== "olcu") return { ...ortak, hata: "SPT numarası anlaşılamadı." };
    numara = olculer[0].deger;
    darbeler = olculer.slice(1);
  }
  if (!darbeler.length) return { ...ortak, hata: "Darbe sayıları anlaşılamadı. Anlayamadım, tekrar söyler misin?" };
  if (darbeler.length > 3) return { ...ortak, hata: `En çok üç darbe söylenir; ${darbeler.length} sayı anlaşıldı (${sesOlcuOzeti(olculer)}).` };
  const hedef = numara !== null ? `SPT-${numara}` : $("spt-secim").value;
  const numaralar = sptListesi().map((m) => m[2]);
  if (!hedef) return { ...ortak, hata: "Hangi SPT? \u201CSPT bir: üç, dört, beş\u201D diye söyleyin ya da listeden seçin." };
  if (!numaralar.includes(hedef)) return { ...ortak, hata: `${hedef} bu kuyuda yok (SPT'ler: ${numaralar.join(", ") || "henüz yok"}).` };
  const yazilar = [...darbeler.map(darbe), "", "", ""].slice(0, 3);
  const dogrulama = darbeleriDogrula(yazilar);
  const satirlar = [`${hedef}: ${yazilar.map((y) => y || "–").join(" / ")}` + (dogrulama.degerler ? ` → N = ${dogrulama.degerler[3]}` : "")];
  if (!dogrulama.degerler) return { ...ortak, satirlar, hata: dogrulama.hata };
  const uyarilar = veri.spt_degerleri[hedef] ? [`Önceki değerler (${veri.spt_degerleri[hedef].slice(0, 3).join(" / ")}) değiştirildi.`] : [];
  if (!cozum.guvenli) uyarilar.push("Sayılardan emin olunamadı; kontrol edin.");
  return {
    ...ortak, satirlar, uyarilar,
    ozet: `${hedef}: ${dogrulama.degerler.slice(0, 3).join(" / ")}`,
    uygula: async () => {
      sptCiz(hedef);
      ["darbe-1", "darbe-2", "darbe-3"].forEach((k, i) => { $(k).value = yazilar[i]; });
      sptKaydet();
      return JSON.stringify(veri.spt_degerleri[hedef]) === JSON.stringify(dogrulama.degerler);
    },
  };
}

function sesKayaYorumu(metin) {
  // beş ölçü: aralık (2) + TCR, SCR, RQD; üç ölçü: seçili manevra için TCR, SCR, RQD
  const besli = SesSayi.coz(metin, { adet: 5 });
  const uclu = SesSayi.coz(metin, { adet: 3 });
  const olcusu = (ogeler) => ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu");
  const cozum = olcusu(besli.ogeler).length === 5 ? besli : uclu;
  // kaya için anlamlı okunuşlar: beş ölçü (aralık en çok 10 m) ya da üç ölçü; öbürleri soru olarak sorulmaz
  const gecerli = (ogeler) => {
    const o = olcusu(ogeler);
    if (o.length === 3) return true;
    if (o.length !== 5) return false;
    const [a, b] = o.slice(0, 2).map((x) => SesSayi.metre(x));
    return a !== null && b !== null && b > a && b - a <= 10;
  };
  let okunuslar = cozum.adaylar.filter(gecerli);
  if (!okunuslar.length) okunuslar = [cozum.ogeler];
  const ogeler = okunuslar[0];
  const olculer = olcusu(ogeler);
  const ortak = { baslik: "TCR / SCR / RQD", adaylar: okunuslar.map(sesOlcuOzeti), guvenli: cozum.guvenli || okunuslar.length === 1, satirlar: [] };
  if (olculer.length !== 3 && olculer.length !== 5) {
    return { ...ortak, hata: `Aralık ve üç değer bekleniyordu; ${olculer.length} sayı anlaşıldı (${sesOlcuOzeti(olculer)}).` };
  }
  if (olculer.some((o) => o.tur === "refu" || o.birim === "%")) return { ...ortak, hata: "TCR, SCR, RQD santim olarak söylenir (ör. \u201Ckırk santim\u201D)." };
  const cm = olculer.slice(-3).map((o) => (o.birim === "m" ? r2(o.deger * 100) : o.deger));
  let aralik, elle = false;
  if (olculer.length === 5) {
    const [a, b] = olculer.slice(0, 2).map((o) => r2(SesSayi.metre(o)));
    if (b <= a) return { ...ortak, hata: `${sesYazi(a)} – ${sesYazi(b)}: bitiş başlangıçtan büyük olmalı.` };
    aralik = `${sesYazi(a)}-${sesYazi(b)}`;
    elle = !kManevralari().includes(aralik);
  } else {
    const secilen = $("tcr-secim").value;
    if (!secilen) return { ...ortak, hata: "Hangi manevra? Aralığı da söyleyin (\u201Cdört elli, altı: …\u201D) ya da listeden seçin." };
    elle = secilen === ELLE_ARALIK;
    aralik = elle ? `${$("tcr-bas").value}-${$("tcr-bit").value}` : secilen;
  }
  const [bas, bit] = aralik.split("-").map(sayiya);
  if (bas === null || bit === null || bit <= bas) return { ...ortak, hata: "Aralık anlaşılamadı." };
  const uzunluk = r2(bit - bas);
  const yuzdeler = cm.map((d) => pyRound((d / 100) / uzunluk * 100));
  const satirlar = [
    `${aralik} m${elle ? " (elle aralık)" : ""}`,
    ...["TCR", "SCR", "RQD"].map((ad, i) => `${ad} ${String(cm[i]).replace(".", ",")} cm → %${yuzdeler[i]}`),
  ];
  const uyarilar = [];
  if (yuzdeler.some((y) => y > 100)) uyarilar.push("Bir değer %100'ü geçiyor; santimleri kontrol edin.");
  if (!(cm[0] >= cm[1] && cm[1] >= cm[2])) uyarilar.push("Genelde TCR ≥ SCR ≥ RQD olur; sıralamayı kontrol edin.");
  if (veri.tcr_sonuclari.some((s) => s[0] === aralik)) uyarilar.push(`${aralik} için önceki sonuç değiştirildi.`);
  if (!(cozum.guvenli || okunuslar.length === 1)) uyarilar.push("Sayılardan emin olunamadı; kontrol edin.");
  return {
    ...ortak, satirlar, uyarilar,
    ozet: `${aralik}: TCR ${cm[0]} / SCR ${cm[1]} / RQD ${cm[2]} cm`,
    uygula: async () => {
      if (elle) {
        tcrCiz(ELLE_ARALIK);
        [$("tcr-bas").value, $("tcr-bit").value] = aralik.split("-");
      } else {
        tcrCiz(aralik);
      }
      ["tcr-tcr", "tcr-scr", "tcr-rqd"].forEach((k, i) => { $(k).value = String(cm[i]).replace(".", ","); });
      const once = JSON.stringify(veri.tcr_sonuclari);
      tcrHesapla();
      return JSON.stringify(veri.tcr_sonuclari) !== once;
    },
  };
}

function sesTanimHedefi() {
  const kutu = sesSonTanimKutusu;
  if (kutu && kutu.isConnected && (kutu.tagName === "TEXTAREA" || (kutu.tagName === "INPUT" && !kutu.classList.contains("metraj")))) return kutu;
  const kartlar = $("birim-listesi").querySelectorAll(".birim textarea");
  return kartlar[kartlar.length - 1] || null;
}

function sesTanimYorumu(metin) {
  let yazi = sesTanimDuzelt(sesGorunen(metin).replace(/…/g, "").replace(/\s+/g, " ").trim());
  const hedef = sesTanimHedefi();
  const ortak = { baslik: "Log Tanımlama", satirlar: [] };
  if (!yazi) return { ...ortak, hata: "Anlayamadım, tekrar söyler misin?" };
  const birimAdi = hedef && hedef.tagName === "INPUT";
  const mevcut = hedef ? hedef.value : "";
  if (birimAdi) yazi = yazi.toLocaleUpperCase("tr-TR");
  else if (!mevcut.trim() || /[.!?]\s*$/.test(mevcut)) yazi = yazi.charAt(0).toLocaleUpperCase("tr-TR") + yazi.slice(1);
  const kartlar = [...$("birim-listesi").querySelectorAll(".birim")];
  const sira = hedef ? kartlar.findIndex((k) => k.contains(hedef)) + 1 : veri.birimler.length + 1;
  const yer = hedef ? `Birim ${sira} · ${birimAdi ? "birim adı" : "tanım"} (sonuna eklenir)` : `Yeni birim (Birim ${sira}) · tanım`;
  return {
    ...ortak, satirlar: [yer, yazi],
    ozet: `${yer}: ${yazi}`,
    uygula: async () => {
      let kutu = hedef && hedef.isConnected ? hedef : null;
      if (!kutu) {
        birimEkle();
        const tanimlar = $("birim-listesi").querySelectorAll(".birim textarea");
        kutu = tanimlar[tanimlar.length - 1];
      }
      if (!kutu) return false;
      const once = kutu.value;
      kutu.value = once + (once && !/\s$/.test(once) ? " " : "") + yazi;
      kutu.dispatchEvent(new Event("input", { bubbles: true }));
      sesSonTanimKutusu = kutu;
      return true;
    },
  };
}

const SES_YORUMLAYICILAR = { spt: sesSptYorumu, tcr: sesKayaYorumu, tanim: sesTanimYorumu };

sesiKur();
