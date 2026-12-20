// ---------- Sesli giriş: dokun-başlat / dokun-durdur, yazıya dökme (Aşama 1) ve sekmelere göre doldurma (Aşama 3) ----------
// Ses tanıma telefonun içinde, Vosk (vosk-browser) ile yapılır; ses hiçbir yere gönderilmez. Motor ve Türkçe model
// uygulamanın kendi sitesinden (motor/) gelir; model ilk kullanımda bir kez indirilir, özeti denetlenir, sonra
// Vosk onu telefonun deposunda (IndexedDB) açık tutar ve internet gerekmez.
// Söylenen önce ONAY KARTINDA gösterilir; Kaydet'e basılmadan hiçbir şey kaydedilmez. Kaydet, sekmenin kendi düğmesini
// (Manevrayı Ekle, Değerleri Kaydet, Hesapla ve Kaydet) çağırır: doğrulamalar elle girişle aynıdır. Kaydedilen her
// girişin söylenen asıl metni kuyunun "ses_kayitlari" listesinde saklanır.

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
  $("ses-kart").hidden = true;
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
  sesKartiniAc(metin, dinleme.sekme);
}

function sesiKur() {
  $("ses-dugme").addEventListener("click", sesDugmesineDokunuldu);
  $("ses-kapat").addEventListener("click", sesPaneliniKapat);
  $("ses-kaydet").addEventListener("click", sesKartiKaydet);
  $("ses-duzelt").addEventListener("click", sesKartiDuzelt);
  $("ses-iptal").addEventListener("click", sesKartiKapat);
  $("ses-duzelt-kutu").addEventListener("input", () => sesKartiniCiz($("ses-duzelt-kutu").value, 0));
  // Tanım: mikrofona dokununca kutu odağı kaybeder; en son yazılan kutu hatırlanır
  $("birim-listesi").addEventListener("focusin", (olay) => { sesSonTanimKutusu = olay.target; });
  sesSekmeDegisti(aktifSekme);
  // uygulama arka plana geçerse mikrofon açık kalmasın
  document.addEventListener("visibilitychange", () => { if (document.hidden && sesDinleme) sesDurdur(); });
}

// =====================================================================================================
// Aşama 3: sekmeye göre yorum ve onay kartı
// =====================================================================================================
const SES_SAYI_SEKMELERI = ["manevra", "spt", "tcr"];
const SES_SAYI_GRAMERI = [
  "sıfır", "bir", "iki", "üç", "dört", "beş", "altı", "yedi", "sekiz", "dokuz",
  "on", "yirmi", "otuz", "kırk", "elli", "altmış", "yetmiş", "seksen", "doksan", "yüz", "bin",
  "virgül", "nokta", "buçuk", "bölü", "metre", "santim", "santimetre", "tire", "ile", "[unk]",
];
const SES_IPUCLARI = {
  manevra: "Dinliyorum… manevraları söyleyin: \u201Cbir elli, bir doksan beş …\u201D",
  spt: "Dinliyorum… \u201CSPT bir: üç, dört, beş\u201D (refü: \u201Celli bölü beş\u201D)",
  tcr: "Dinliyorum… \u201Cdört elli, altı: TCR kırk santim, SCR otuz santim, RQD on santim\u201D",
  tanim: "Dinliyorum… tanımı söyleyin; son yazdığınız kutuya eklenir.",
};
const SES_SEKME_ADLARI = { manevra: "Manevralar", spt: "SPT", tcr: "Kaya Özellikleri", tanim: "Log Tanımlama" };

let sesSonTanimKutusu = null;
let sesKart = null;  // { sekme, soylenen, metin, aday, yorum }

const sesGorunen = (metin) => String(metin).replace(/\[unk\]/g, "…").replace(/\s+/g, " ").trim();
const sesYazi = (sayi) => yaziya(r2(sayi));

function sesKartiniAc(metin, sekme) {
  sesKart = { sekme, soylenen: metin };
  $("ses-duzelt-kutu").hidden = true;
  $("ses-duzelt-kutu").value = sesGorunen(metin).replace(/…/g, "").replace(/\s+/g, " ").trim();
  sesKartiniCiz(metin, 0);
}

function sesKartiniCiz(metin, aday) {
  if (!sesKart) return;
  sesKart.metin = metin;
  sesKart.aday = aday;
  let yorum;
  try {
    yorum = SES_YORUMLAYICILAR[sesKart.sekme](metin, aday);
  } catch (hata) {
    yorum = { baslik: "Anlaşılamadı", satirlar: [], hata: String(hata?.message || hata) };
  }
  sesKart.yorum = yorum;
  $("ses-kart").hidden = false;
  sesMetni(`${SES_SEKME_ADLARI[sesKart.sekme]} · onaylayın`);
  $("ses-kart-baslik").textContent = yorum.baslik;
  const liste = $("ses-kart-satirlar");
  liste.textContent = "";
  for (const satir of yorum.satirlar) liste.append(Object.assign(document.createElement("li"), { textContent: satir }));
  const uyarilar = [...(yorum.uyarilar || [])];
  $("ses-kart-uyari").textContent = [yorum.hata, ...uyarilar].filter(Boolean).join("\n");
  $("ses-kart-uyari").classList.toggle("hata", !!yorum.hata);
  $("ses-kart-uyari").hidden = !yorum.hata && !uyarilar.length;
  // çözücü emin değilse öbür okunuşlar sorulur
  const adaylar = $("ses-kart-adaylar");
  adaylar.textContent = "";
  if (yorum.adaylar && yorum.adaylar.length > 1 && !yorum.guvenli) {
    adaylar.append(Object.assign(document.createElement("div"), { className: "ses-aday-baslik", textContent: "Emin değilim. Hangisini söylediniz?" }));
    yorum.adaylar.forEach((ad, i) => {
      const dugme = Object.assign(document.createElement("button"), { className: i === aday ? "secili" : "", textContent: ad });
      dugme.onclick = () => sesKartiniCiz(sesKart.metin, i);
      adaylar.append(dugme);
    });
  }
  $("ses-kaydet").disabled = !!yorum.hata || !yorum.uygula;
}

function sesKartiKapat() {
  sesKart = null;
  $("ses-kart").hidden = true;
  sesMetni("İptal edildi; hiçbir şey kaydedilmedi.");
}

function sesKartiDuzelt() {
  const kutu = $("ses-duzelt-kutu");
  kutu.hidden = false;
  kutu.focus();
  kutu.setSelectionRange(kutu.value.length, kutu.value.length);
}

async function sesKartiKaydet() {
  const kart = sesKart;
  if (!kart?.yorum?.uygula) return;
  $("ses-kaydet").disabled = true;
  const basarili = await kart.yorum.uygula();
  if (!basarili) {
    // uygulamanın kendi uyarısı (hatalı giriş vb.) gösterildi; kart açık kalır, düzeltilip yeniden denenebilir
    $("ses-kaydet").disabled = false;
    sesMetni("Kaydedilemedi; uyarıya bakıp düzeltin.");
    return;
  }
  veri.ses_kayitlari = Array.isArray(veri.ses_kayitlari) ? veri.ses_kayitlari : [];
  const kayit = { zaman: simdiYerel(), sekme: kart.sekme, soylenen: kart.soylenen, yazilan: kart.yorum.ozet };
  if (sesGorunen(kart.metin) !== sesGorunen(kart.soylenen)) kayit.duzeltilen = kart.metin;
  veri.ses_kayitlari.push(kayit);
  kaydet();
  sesKart = null;
  $("ses-kart").hidden = true;
  sesMetni(`Kaydedildi: ${kart.yorum.ozet}`);
}

// ---- yorumlayıcılar: metin → { baslik, satirlar, uyarilar, hata, adaylar, guvenli, ozet, uygula } ----
function sesOlcuOzeti(ogeler) {
  return ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu").map((o) => SesSayi.yazi(o)).join(" · ") || "(sayı yok)";
}

function sesManevraYorumu(metin, aday) {
  const son = veri.manevralar[veri.manevralar.length - 1];
  const onceki = son ? sayiya(son[1]) : (sayiya(oneri.baslangic) ?? 0);
  // boş kuyuda ilk manevra her derinlikten başlayabilir (ör. 1,50); önceki bitiş yalnız kayıtlı manevra varken bağlar
  const cozum = SesSayi.coz(metin, son ? { araliklar: true, oncekiBitis: onceki } : { araliklar: true });
  const olcusu = (ogeler) => ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu");
  // sorulacak okunuşlar: her aralığı ileri giden ve 10 m'yi aşmayanlar
  const gecerli = (ogeler) => {
    let d = olcusu(ogeler).map((o) => SesSayi.metre(o));
    if (!d.length || d.some((x) => x === null)) return false;
    if (d.length % 2) d = [onceki, ...d];
    for (let k = 0; k < d.length; k += 2) if (!(d[k + 1] > d[k] && d[k + 1] - d[k] <= 10)) return false;
    return true;
  };
  let okunuslar = cozum.adaylar.filter(gecerli);
  if (!okunuslar.length) okunuslar = [cozum.ogeler];
  const ogeler = okunuslar[aday] || okunuslar[0];
  const olculer = olcusu(ogeler);
  const ortak = { baslik: "Eklenecek manevralar", adaylar: okunuslar.map(sesOlcuOzeti), guvenli: cozum.guvenli || okunuslar.length === 1, satirlar: [] };
  if (olculer.some((o) => o.tur === "refu" || o.birim === "%")) return { ...ortak, hata: "Manevrada yalnız derinlik söylenir (ör. \u201Cbir elli, bir doksan beş\u201D)." };
  let degerler = olculer.map((o) => r2(SesSayi.metre(o)));
  if (!degerler.length) return { ...ortak, hata: "Derinlik anlaşılamadı. Anlayamadım, tekrar söyler misin?" };
  const uyarilar = [];
  if (degerler.length % 2) {
    degerler = [onceki, ...degerler];
    uyarilar.push(son ? `Yalnız bitiş söylendi; başlangıç son manevranın bitişi (${sesYazi(onceki)} m).` : `Yalnız bitiş söylendi; başlangıç ${sesYazi(onceki)} m alındı.`);
  }
  const ciftler = [];
  for (let k = 0; k < degerler.length; k += 2) ciftler.push([degerler[k], degerler[k + 1]]);
  const satirlar = ciftler.map(([bas, bit]) => {
    const uzunluk = r2(bit - bas);
    const tip = uzunluk <= 0 ? "hatalı" : uzunluk === sptBoyu() ? "SPT" : uzunluk === udBoyu() ? "UD" : uzunluk < sptBoyu() ? "refü SPT mi? (sorulacak)" : "K";
    return `${sesYazi(bas)} – ${sesYazi(bit)} m · ${tip}`;
  });
  const hatali = ciftler.find(([bas, bit]) => r2(bit - bas) <= 0);
  if (hatali) return { ...ortak, satirlar, uyarilar, hata: `${sesYazi(hatali[0])} – ${sesYazi(hatali[1])}: bitiş başlangıçtan büyük olmalı.` };
  if (son && Math.abs(ciftler[0][0] - onceki) > 1e-9) uyarilar.push(`Son manevra ${sesYazi(onceki)} m'de bitiyor; bu manevra ${sesYazi(ciftler[0][0])} m'den başlıyor.`);
  for (let k = 1; k < ciftler.length; k++) {
    if (Math.abs(ciftler[k][0] - ciftler[k - 1][1]) > 1e-9) uyarilar.push(`${sesYazi(ciftler[k - 1][1])} ile ${sesYazi(ciftler[k][0])} arası boş kalıyor.`);
  }
  return {
    ...ortak, satirlar, uyarilar,
    ozet: ciftler.map(([a, b]) => `${sesYazi(a)}-${sesYazi(b)}`).join(", "),
    uygula: async () => {
      for (const [bas, bit] of ciftler) {
        $("giris-baslangic").value = sesYazi(bas);
        $("giris-bitis").value = sesYazi(bit);
        const once = veri.manevralar.length;
        await manevraEkle();
        if (veri.manevralar.length === once) return false;
      }
      return true;
    },
  };
}

function sesSptYorumu(metin, aday) {
  const cozum = SesSayi.coz(metin, { tamsayi: true });
  const ogeler = cozum.adaylar[aday] || cozum.ogeler;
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
  const uyarilar = veri.spt_degerleri[hedef] ? [`${hedef}'in kayıtlı değerleri (${veri.spt_degerleri[hedef].slice(0, 3).join(" / ")}) değişecek.`] : [];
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

function sesKayaYorumu(metin, aday) {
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
  const ogeler = okunuslar[aday] || okunuslar[0];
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
  if (veri.tcr_sonuclari.some((s) => s[0] === aralik)) uyarilar.push(`${aralik} için kayıtlı sonuç değişecek.`);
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
  let yazi = sesGorunen(metin).replace(/…/g, "").replace(/\s+/g, " ").trim();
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
    ...ortak, satirlar: [yer, yazi], uyarilar: ["Serbest konuşmada yanlış sözcük olabilir: Düzelt ile metni değiştirebilirsiniz."],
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

const SES_YORUMLAYICILAR = { manevra: sesManevraYorumu, spt: sesSptYorumu, tcr: sesKayaYorumu, tanim: sesTanimYorumu };

sesiKur();
