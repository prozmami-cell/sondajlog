// ---------- Sesli giriş — Aşama 1: dokun-başlat / dokun-durdur ve yazıya dökme ----------
// Ses tanıma telefonun içinde, Vosk (vosk-browser) ile yapılır; ses hiçbir yere gönderilmez. Motor ve Türkçe model
// uygulamanın kendi sitesinden (motor/) gelir; model ilk kullanımda bir kez indirilir, özeti denetlenir, sonra
// Vosk onu telefonun deposunda (IndexedDB) açık tutar ve internet gerekmez.
// Bu aşamada söylenen yalnızca ekranda gösterilir: hiçbir alana yazılmaz, hiçbir şey kaydedilmez.

const SES_SEKMELERI = ["manevra", "spt", "tcr", "tanim"];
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

  const tanima = new sesModeli.KaldiRecognizer(baglam.sampleRate);
  tanima.setWords(true);
  const dinleme = { akis, baglam, tanima, baslangic: performance.now(), parcalar: [], kelimeler: [], bitti: null };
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
  sesMetni("Dinliyorum… bitince düğmeye yeniden dokunun.");
}

function sesMetniniGoster(dinleme, ara) {
  const kutu = $("ses-metin");
  kutu.textContent = "";
  kutu.classList.toggle("bos", !dinleme.parcalar.length && !ara);
  if (dinleme.parcalar.length) kutu.append(dinleme.parcalar.join(" "));
  if (ara) kutu.append(Object.assign(document.createElement("span"), { className: "ses-ara", textContent: (dinleme.parcalar.length ? " " : "") + ara }));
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
  sesMetni(metin ? "Anlaşılan (hiçbir yere yazılmadı):" : "Bir şey anlaşılamadı. Yeniden deneyin.");
  if (metin) {
    const satir = Object.assign(document.createElement("li"), { textContent: metin });
    if (guven !== null) satir.append(Object.assign(document.createElement("span"), { className: "ses-guven", textContent: ` · güven %${guven}` }));
    $("ses-gecmis").prepend(satir);
    while ($("ses-gecmis").children.length > 5) $("ses-gecmis").lastElementChild.remove();
  }
}

function sesiKur() {
  $("ses-dugme").addEventListener("click", sesDugmesineDokunuldu);
  $("ses-kapat").addEventListener("click", sesPaneliniKapat);
  sesSekmeDegisti(aktifSekme);
  // uygulama arka plana geçerse mikrofon açık kalmasın
  document.addEventListener("visibilitychange", () => { if (document.hidden && sesDinleme) sesDurdur(); });
}

sesiKur();
