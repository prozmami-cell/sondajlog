// ---------- Sesli giriş — Aşama 2: Türkçe sayı ve birim çözücü (arayüzsüz) ----------
// Ses tanımanın yazdığı metni ölçülere ayırır:
//   "kırk beş virgül beş metre" → 45,5 m      "on iki buçuk" → 12,5      "yüzde doksan" → %90
//   "otuz santim" → 30 cm (0,30 m)           "bir elli" → 1,50          "elli bölü beş" → 50/5 (refü)
//   "45,5 metre" (rakamla yazılmışsa da)      "bir elli bir doksan beş" → 1,50 ve 1,95
// Ses tanıma noktalama koymaz; art arda söylenen sayıların nerede ayrıldığı birden çok biçimde okunabilir
// ("dört elli altı": 4,56 mı, 4,50 ve 6 mı?). Çözücü bütün okunuşları sıralar, en olasısını seçer ve emin
// değilse bunu söyler (guvenli: false); beklenen ölçü sayısı (adet) verilirse belirsizlik çoğu zaman kalkar.
// Hiçbir şey kaydetmez, ekranı bilmez; ses.js (Aşama 3) kullanır, testler/test_ses_sayi.py dener.
(function (kok) {
  "use strict";

  const BIRLER = { "sıfır": 0, "bir": 1, "iki": 2, "üç": 3, "dört": 4, "beş": 5, "altı": 6, "yedi": 7, "sekiz": 8, "dokuz": 9 };
  const ONLAR = { "on": 10, "yirmi": 20, "otuz": 30, "kırk": 40, "elli": 50, "altmış": 60, "yetmiş": 70, "seksen": 80, "doksan": 90 };

  // ses tanımanın sık yaptığı yazım kaymaları ve eş anlamlılar → tek biçim
  const DUZELT = {
    "eli": "elli", "elle": "elli", "atmış": "altmış", "altmis": "altmış", "yetmis": "yetmiş", "kirk": "kırk",
    "uc": "üç", "dort": "dört", "bes": "beş", "alti": "altı", "sifir": "sıfır", "yuz": "yüz", "yuzde": "yüzde",
    "santim": "santim", "santi": "santim", "santimetre": "santim", "santimetrede": "santim", "santime": "santim", "cm": "santim",
    "metre": "metre", "metrede": "metre", "metreden": "metre", "metreye": "metre", "m": "metre",
    "bucuk": "buçuk", "virgul": "virgül", "bolu": "bölü", "%": "yüzde", "/": "bölü",
    "-": "tire", "–": "tire", "—": "tire",
  };
  const AYRACLAR = new Set(["tire", "ile", "kadar"]);

  // ---------- sözcüklere ayırma ----------
  function belirteclereAyir(metin) {
    const kucuk = String(metin || "").toLocaleLowerCase("tr-TR").replace(/[’']/g, " ");
    const parcalar = kucuk.match(/\d+(?:[.,]\d+)?|[a-zçğıöşüâîû]+|[%/\-–—]/g) || [];
    return parcalar.map((parca) => {
      if (/^\d/.test(parca)) {
        const ondalik = /[.,]/.test(parca);
        const [tam, kesir = ""] = parca.split(/[.,]/);
        return { tur: "rakam", deger: Number(tam + (ondalik ? "." + kesir : "")), basamak: kesir.length, uzunluk: tam.length, ondalik, metin: parca };
      }
      const sozcuk = DUZELT[parca] || parca;
      if (sozcuk in BIRLER) return { tur: "birler", deger: BIRLER[sozcuk], metin: sozcuk };
      if (sozcuk in ONLAR) return { tur: "onlar", deger: ONLAR[sozcuk], metin: sozcuk };
      if (sozcuk === "yüz" || sozcuk === "bin") return { tur: sozcuk, metin: sozcuk };
      if (sozcuk === "virgül" || sozcuk === "nokta") return { tur: "ondalik", metin: sozcuk };
      if (sozcuk === "buçuk" || sozcuk === "yüzde" || sozcuk === "bölü") return { tur: sozcuk, metin: sozcuk };
      if (sozcuk === "metre") return { tur: "birim", birim: "m", metin: sozcuk };
      if (sozcuk === "santim") return { tur: "birim", birim: "cm", metin: sozcuk };
      if (AYRACLAR.has(sozcuk)) return { tur: "ayrac", metin: sozcuk };
      return { tur: "kelime", metin: sozcuk };
    });
  }

  const SAYI_TURLERI = new Set(["rakam", "birler", "onlar", "yüz", "bin", "ondalik", "buçuk", "yüzde", "bölü", "birim"]);

  // ---------- tam sayı: b[i..j) kurallı bir Türkçe tam sayı mı? ----------
  // Sıra: [birler≥2] bin, [birler≥2] yüz, onlar, birler (her biri en çok bir kez). "sıfır" yalnız başına.
  function tamSayi(b, i, j) {
    if (j <= i) return null;
    if (j - i === 1 && b[i].tur === "rakam") return b[i].ondalik ? null : { deger: b[i].deger, iki_basamak: b[i].uzunluk === 2 };
    if (j - i === 1 && b[i].tur === "birler" && b[i].deger === 0) return { deger: 0, sifir: true };
    let k = i, deger = 0;
    for (const [carpan, ad] of [[1000, "bin"], [100, "yüz"]]) {
      if (k < j && b[k].tur === "birler" && b[k].deger >= 2 && k + 1 < j && b[k + 1].tur === ad) {
        deger += b[k].deger * carpan; k += 2;
      } else if (k < j && b[k].tur === ad) {
        deger += carpan; k += 1;
      }
    }
    if (k < j && b[k].tur === "onlar") { deger += b[k].deger; k += 1; }
    if (k < j && b[k].tur === "birler" && b[k].deger > 0) { deger += b[k].deger; k += 1; }
    if (k !== j) return null;
    return { deger, onlarli: b.slice(i, j).some((x) => x.tur === "onlar") && deger < 100 };
  }

  // santim / ondalık kısmı: "elli" (50), "kırk beş" (45), "sıfır beş" (05) → iki basamak; "beş" → bir basamak
  function kesirKismi(b, i, j, birBasamaga) {
    if (j - i === 1 && b[i].tur === "rakam" && !b[i].ondalik) return { deger: b[i].deger, basamak: b[i].uzunluk };
    if (j - i === 2 && b[i].tur === "birler" && b[i].deger === 0 && b[i + 1].tur === "birler") return { deger: b[i + 1].deger, basamak: 2 };
    const sayi = tamSayi(b, i, j);
    if (!sayi || sayi.deger > 99) return null;
    if (sayi.onlarli) return { deger: sayi.deger, basamak: 2 };
    if (birBasamaga && sayi.deger < 10) return { deger: sayi.deger, basamak: 1 };
    return null;
  }

  // ---------- tek ölçü: b[i..j) bir ölçü olarak okunabiliyorsa öğe(ler) ----------
  function olcuOkunuslari(b, i, j, tamsayiKipi) {
    const sonuc = [];
    const kaynak = b.slice(i, j).map((x) => x.metin).join(" ");
    let son = j, birim = null;
    if (b[j - 1].tur === "birim") { birim = b[j - 1].birim; son = j - 1; }
    if (son <= i) return sonuc;
    const ekle = (deger, basamak, ek = {}) => sonuc.push({ tur: "olcu", deger, birim, basamak, kaynak, ...ek });

    // yüzde doksan · yüzde kırk beş virgül beş
    if (b[i].tur === "yüzde") {
      if (birim) return sonuc;
      const tam = tamSayi(b, i + 1, son);
      if (tam) { sonuc.push({ tur: "olcu", deger: tam.deger, birim: "%", basamak: 0, kaynak }); return sonuc; }
      for (let v = i + 2; v < son; v++) {
        if (b[v].tur !== "ondalik") continue;
        const t = tamSayi(b, i + 1, v), k = kesirKismi(b, v + 1, son, true);
        if (t && k) sonuc.push({ tur: "olcu", deger: t.deger + k.deger / 10 ** k.basamak, birim: "%", basamak: k.basamak, kaynak });
      }
      return sonuc;
    }
    // rakamla ondalık: 45,5 · 1.50
    if (son - i === 1 && b[i].tur === "rakam" && b[i].ondalik) { ekle(b[i].deger, b[i].basamak); return sonuc; }
    // tam sayı: üç · yüz yirmi santim
    const tam = tamSayi(b, i, son);
    if (tam) ekle(tam.deger, 0);
    // elli bölü beş (refü: darbe / cm)
    for (let v = i + 1; v < son - 1; v++) {
      if (b[v].tur !== "bölü" || birim) continue;
      const darbe = tamSayi(b, i, v), cm = tamSayi(b, v + 1, son);
      if (darbe && cm) sonuc.push({ tur: "refu", darbe: darbe.deger, cm: cm.deger, kaynak });
    }
    // on iki buçuk
    if (b[son - 1].tur === "buçuk") {
      const t = tamSayi(b, i, son - 1);
      if (t) ekle(t.deger + 0.5, 1);
    }
    // kırk beş virgül beş
    for (let v = i + 1; v < son - 1; v++) {
      if (b[v].tur !== "ondalik") continue;
      const t = tamSayi(b, i, v), k = kesirKismi(b, v + 1, son, true);
      if (t && k) ekle(t.deger + k.deger / 10 ** k.basamak, k.basamak);
    }
    // bir elli · üç kırk beş · on iki sıfır beş (metre + santim); santimle söylenen ölçüde, tam sayı kipinde olmaz
    if (!tamsayiKipi && birim !== "cm") {
      for (let v = i + 1; v < son; v++) {
        const t = tamSayi(b, i, v), k = kesirKismi(b, v, son, false);
        if (t && k && k.basamak === 2 && !t.sifir) ekle(t.deger + k.deger / 100, 2, { ciftli: true });
      }
    }
    return sonuc;
  }

  // ---------- bir sayı öbeğini ölçülere bölmenin bütün yolları ----------
  const EN_COK_OKUNUS = 4000;
  const EN_UZUN_OLCU = 9;

  function obekOkunuslari(b, bas, bit, tamsayiKipi) {
    const hafiza = new Map();
    const gez = (i) => {
      if (i === bit) return [[]];
      if (hafiza.has(i)) return hafiza.get(i);
      const sonuc = [];
      for (let j = i + 1; j <= Math.min(bit, i + EN_UZUN_OLCU); j++) {
        const okunuslar = olcuOkunuslari(b, i, j, tamsayiKipi);
        if (!okunuslar.length) continue;
        const kalanlar = gez(j);
        for (const oge of okunuslar) {
          for (const kalan of kalanlar) {
            sonuc.push([oge, ...kalan]);
            if (sonuc.length >= EN_COK_OKUNUS) break;
          }
        }
      }
      // hiçbir ölçüye girmeyen sözcük (ör. tek başına "virgül") anlaşılmayan olarak kalır
      if (!sonuc.length) for (const kalan of gez(i + 1)) sonuc.push([{ tur: "kelime", metin: b[i].metin, anlasilmadi: true }, ...kalan]);
      hafiza.set(i, sonuc);
      return sonuc;
    };
    return gez(bas);
  }

  // aralık listesi (manevralar: "bir elli bir doksan beş bir doksan beş üç"): ölçüler çift sayıda, her aralıkta
  // bitiş başlangıçtan büyük, bir aralığın başı öncekinin sonuna eşit (bitişik). Her uymayan yer bir ceza puanı.
  // Aralık en çok EN_UZUN_ARALIK metre olabilir ("dört elli altı" 4-56 değil 4,50-6).
  const EN_UZUN_ARALIK = 10;
  // oncekiBitis verilirse (son manevranın bitişi): tek sayıda ölçü söylendiyse ilk aralığın başı odur ("üç kırk beş" →
  // önceki bitiş – 3,45); çift sayıda söylendiyse ilk başlangıcın ona eşit olması beklenir.
  function aralikCezasi(degerler, oncekiBitis) {
    let ceza = 0;
    if (oncekiBitis !== undefined && oncekiBitis !== null) {
      if (degerler.length % 2) degerler = [oncekiBitis, ...degerler];
      else if (degerler.length && Math.abs(degerler[0] - oncekiBitis) > 1e-9) ceza += 1;
    }
    ceza += degerler.length % 2;
    for (let k = 0; k + 1 < degerler.length; k += 2) {
      if (degerler[k + 1] <= degerler[k] + 1e-9) ceza += 1;
      if (degerler[k + 1] - degerler[k] > EN_UZUN_ARALIK) ceza += 1;
      if (k >= 2 && Math.abs(degerler[k] - degerler[k - 1]) > 1e-9) ceza += 1;
    }
    return ceza;
  }

  // ---------- okunuşların puanı (küçük olan daha olası) ----------
  // 1) anlaşılmayan sözcük sayısı  2) birim karışması: araya sözcük girmeden yan yana iki ölçünün birimi farklı
  // ("yüz yirmi santim" 100 + 20 cm değil 120 cm; "yüzde kırk beş virgül beş" %40 + 5,5 değil %45,5)
  // 3) beklenen adetten sapma  4) derinliklerde geri gidiş sayısı  5) aralık cezası (secenek.araliklar)
  // 6) ölçü sayısı (az olan; "üç kırk beş" 3,40 + 5 değil 3,45)
  // 7) toplam ilerleme (küçük olan; "bir elli bir doksan beş" 1,51 + 95 değil 1,50 + 1,95)
  // İlk beş ölçüt kural, son ikisi tahmindir: en iyi iki okunuş ilk beşinde eşitse sonuç "emin değil" sayılır.
  const KURAL_OLCUTU = 5;
  const olcuTuru = (o) => (o.tur === "refu" ? "refu" : o.birim === "%" ? "%" : o.birim === "cm" ? "cm" : "m");
  function puan(ogeler, secenek) {
    const olculer = ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu");
    const anlasilmayan = ogeler.filter((o) => o.anlasilmadi).length;
    let karisma = 0;
    for (let k = 1; k < ogeler.length; k++) {
      const [a, b] = [ogeler[k - 1], ogeler[k]];
      if ((a.tur === "olcu" || a.tur === "refu") && (b.tur === "olcu" || b.tur === "refu") && olcuTuru(a) !== olcuTuru(b)) karisma += 1;
    }
    const sapma = secenek.adet ? Math.abs(olculer.length - secenek.adet) : 0;
    let geri = 0, ilerleme = 0;
    const derinlikler = olculer.filter((o) => o.tur === "olcu" && (o.birim === null || o.birim === "m")).map((o) => o.deger);
    for (let k = 1; k < derinlikler.length; k++) {
      const fark = derinlikler[k] - derinlikler[k - 1];
      if (fark < -1e-9) geri += 1; else ilerleme += fark;
    }
    if (secenek.tamsayi) { geri = 0; ilerleme = 0; }
    const ceza = secenek.araliklar ? aralikCezasi(derinlikler, secenek.oncekiBitis) + (derinlikler.length !== olculer.length ? 1 : 0) : 0;
    return [anlasilmayan, karisma, sapma, geri, ceza, olculer.length, Math.round(ilerleme * 100)];
  }

  function karsilastir(a, b) {
    for (let k = 0; k < a.length; k++) if (a[k] !== b[k]) return a[k] - b[k];
    return 0;
  }

  const ozet = (ogeler) => ogeler.map((o) => (o.tur === "olcu" ? `${o.deger}${o.birim || ""}` : o.tur === "refu" ? `${o.darbe}/${o.cm}` : o.metin)).join("|");

  // ---------- dışa açık ----------
  // coz(metin, { adet, tamsayi }) → { ogeler, adaylar, guvenli }
  //   ogeler: [{ tur: "olcu", deger, birim: "m"|"cm"|"%"|null, basamak, kaynak } | { tur: "refu", darbe, cm }
  //            | { tur: "kelime", metin } | { tur: "ayrac", metin }]
  //   adaylar: en olası 3 farklı okunuş (ilki ogeler)
  //   guvenli: en iyi okunuş kurallarla (anlaşılmayan, adet, geri gidiş, aralık) öbürlerinden ayrılıyorsa true; yalnız
  //            tahminle (ölçü sayısı, ilerleme) seçildiyse false: arayüz kullanıcıya adaylar arasından sordurur
  //   adet: beklenen ölçü sayısı (ör. tek derinlik için 1, aralık için 2)
  //   tamsayi: true ise "bir elli" gibi metre+santim birleştirilmez (SPT darbeleri)
  //   araliklar: true ise ölçüler bitişik aralık listesi olarak okunur (manevralar)
  //   oncekiBitis: aralık listesinde son manevranın bitişi (yalnız bitiş söylenebilir: "üç kırk beş")
  function coz(metin, secenek = {}) {
    const b = belirteclereAyir(metin);
    let adaylar = [[]];
    let i = 0;
    while (i < b.length) {
      if (!SAYI_TURLERI.has(b[i].tur)) {
        const oge = { tur: b[i].tur === "ayrac" ? "ayrac" : "kelime", metin: b[i].metin };
        adaylar = adaylar.map((a) => [...a, oge]);
        i += 1;
        continue;
      }
      let j = i;
      while (j < b.length && SAYI_TURLERI.has(b[j].tur)) j += 1;
      const okunuslar = obekOkunuslari(b, i, j, !!secenek.tamsayi);
      const yeni = [];
      for (const a of adaylar) for (const o of okunuslar) yeni.push([...a, ...o]);
      // ara budama: öbekler birleşince okunuş sayısı patlamasın
      yeni.sort((x, y) => karsilastir(puan(x, { ...secenek, adet: 0 }), puan(y, { ...secenek, adet: 0 })));
      // (budama adetsiz puanla yapılır; beklenen adede uyan okunuşlar elenmesin diye geniş tutulur)
      adaylar = yeni.slice(0, 300);
      i = j;
    }
    const puanli = adaylar.map((ogeler) => ({ ogeler, puan: puan(ogeler, secenek) }));
    puanli.sort((x, y) => karsilastir(x.puan, y.puan));
    const farkli = [];
    for (const aday of puanli) {
      if (!farkli.some((f) => ozet(f.ogeler) === ozet(aday.ogeler))) farkli.push(aday);
      if (farkli.length === 3) break;
    }
    const [ilk, ikinci] = farkli;
    const guvenli = !ikinci || karsilastir(ilk.puan.slice(0, KURAL_OLCUTU), ikinci.puan.slice(0, KURAL_OLCUTU)) !== 0;
    return { ogeler: ilk ? ilk.ogeler : [], adaylar: farkli.map((f) => f.ogeler), guvenli };
  }

  // yalnız ölçüler (sayılar): coz(...).ogeler'den
  function olculer(metin, secenek = {}) {
    return coz(metin, secenek).ogeler.filter((o) => o.tur === "olcu" || o.tur === "refu");
  }

  // ölçünün metre karşılığı: "otuz santim" → 0.3; birimsiz ölçü metre sayılır; yüzde / refü → null
  function metre(oge) {
    if (!oge || oge.tur !== "olcu" || oge.birim === "%") return null;
    return oge.birim === "cm" ? Math.round(oge.deger * 100) / 10000 : oge.deger;
  }

  // ekranda gösterim: virgüllü; söylendiği kadar ondalık (bir elli → 1,50; on iki buçuk → 12,5)
  function yazi(oge, ondalik = null) {
    if (!oge) return "";
    if (oge.tur === "refu") return `${oge.darbe}/${oge.cm}`;
    const basamak = ondalik ?? oge.basamak ?? 0;
    const sayi = oge.deger.toFixed(basamak).replace(".", ",");
    return oge.birim === "%" ? `%${sayi}` : oge.birim ? `${sayi} ${oge.birim}` : sayi;
  }

  const SesSayi = { coz, olculer, metre, yazi, belirteclereAyir };
  kok.SesSayi = SesSayi;
  if (typeof module === "object" && module.exports) module.exports = SesSayi;
})(typeof self !== "undefined" ? self : globalThis);
