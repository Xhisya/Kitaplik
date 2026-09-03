/* ============================================================
   Kitaplık · yerel depo (IndexedDB)
   kitaplar : üst bilgi        {id, ad, yazar, tur, sayfaSayisi, ...}
   dosyalar : ikili veriler    {id, pdf: Blob, kapak: Blob}
   metinler : yazılan sayfalar {id, sayfalar: [metin]}
   gruplar  : kitap kümeleri  {id, ad, renk, kitaplar: [kitapId], sira}
   ============================================================ */
window.KT = window.KT || {};

(function (KT) {
  'use strict';

  var AD = 'kitaplik';
  var SURUM = 3;
  var vt = null;

  function ac() {
    if (vt) return Promise.resolve(vt);
    return new Promise(function (coz, red) {
      var istek = indexedDB.open(AD, SURUM);
      istek.onupgradeneeded = function (e) {
        var db = e.target.result;
        if (!db.objectStoreNames.contains('kitaplar')) {
          var s = db.createObjectStore('kitaplar', { keyPath: 'id' });
          s.createIndex('olusturma', 'olusturma');
        }
        if (!db.objectStoreNames.contains('dosyalar')) db.createObjectStore('dosyalar', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('metinler')) db.createObjectStore('metinler', { keyPath: 'id' });
        /* v2: yazılan kitaplara eklenen görseller */
        if (!db.objectStoreNames.contains('gorseller')) {
          var g = db.createObjectStore('gorseller', { keyPath: 'id' });
          g.createIndex('kitapId', 'kitapId');
        }
        /* v3: kitap grupları. Yalnız YENİ bir depo eklenir — var olan
           depolara dokunulmaz, hiçbir kayıt silinmez ya da dönüştürülmez.
           Üyelik kitabın üstünde DEĞİL grubun üstünde durur: senk.js
           sunucudan gelen kitabı sıfırdan kurduğu için kitaba yazılan
           bir grup alanı ilk eşitlemede silinirdi. */
        if (!db.objectStoreNames.contains('gruplar')) {
          db.createObjectStore('gruplar', { keyPath: 'id' });
        }
      };
      istek.onsuccess = function () { vt = istek.result; coz(vt); };
      istek.onerror = function () { red(istek.error || new Error('Veritabanı açılamadı')); };
    });
  }

  function islem(depo, kip, isf) {
    return ac().then(function (db) {
      return new Promise(function (coz, red) {
        var t = db.transaction(depo, kip);
        var s = t.objectStore(depo);
        var sonuc;
        try { sonuc = isf(s); } catch (h) { red(h); return; }
        /* isf bir IDBRequest döndürdüyse değerini çöz; düz değer döndürdüyse olduğu gibi ver.
           (Kayıt yoksa request.result undefined olur — request nesnesinin kendisi dönmemeli.) */
        t.oncomplete = function () { coz(sonuc instanceof IDBRequest ? sonuc.result : sonuc); };
        t.onerror = function () { red(t.error); };
        t.onabort = function () { red(t.error || new Error('İşlem yarıda kesildi')); };
      });
    });
  }


  /* Kitap değiştiğinde hesap eşitlemesine haber verir. senk.js yoksa
     (ya da giriş yapılmamışsa) hiçbir şey olmaz — çevrimdışı kullanım
     bu yüzden eskisi gibi çalışmayı sürdürür. */
  function degisimiDuyur(id) {
    try {
      if (KT.senk && KT.senk.degisti) KT.senk.degisti(id);
    } catch (h) {}
  }

  /* Eşitleme alanlarını yazarken duyuru yapılmaz: yoksa gönderim →
     damgalama → yeniden gönderim döngüsü oluşur. */
  function sessizYaz(kitap) {
    return islem('kitaplar', 'readwrite', function (s) { s.put(kitap); return kitap; });
  }

  var depo = {

    /* ---------- üst bilgi ---------- */
    tumKitaplar: function () {
      return islem('kitaplar', 'readonly', function (s) { return s.getAll(); })
        .then(function (liste) {
          return (liste || []).sort(function (a, b) { return (b.olusturma || 0) - (a.olusturma || 0); });
        });
    },

    kitap: function (id) {
      return islem('kitaplar', 'readonly', function (s) { return s.get(id); });
    },

    kaydet: function (kitap) {
      kitap.guncelleme = Date.now();
      if (!kitap.olusturma) kitap.olusturma = kitap.guncelleme;
      /* Oturum açıkken oluşturulan kitap doğrudan hesaba yazılır. Bu alan
         yalnız yerel görünürlük içindir; sahiplik denetimi sunucudadır. */
      if (kitap.sahip === undefined || kitap.sahip === null) {
        var s = (KT.hesap && KT.hesap.kullaniciId) ? KT.hesap.kullaniciId() : null;
        if (s) kitap.sahip = s;
      }
      return islem("kitaplar", "readwrite", function (s) { s.put(kitap); return kitap; })
        .then(function () { degisimiDuyur(kitap.id); return kitap; });
    },

    yamala: function (id, degisim) {
      return depo.kitap(id).then(function (k) {
        if (!k) throw new Error('Kitap bulunamadı');
        Object.keys(degisim).forEach(function (a) { k[a] = degisim[a]; });
        return depo.kaydet(k);
      });
    },

    sil: function (id) {
      return depo.kitapGorselleri(id).then(function (liste) {
        return Promise.all(liste.map(function (g) { return depo.gorselSil(g.id); }));
      }).catch(function () {}).then(function () {
        return Promise.all([
          islem('kitaplar', 'readwrite', function (s) { s.delete(id); }),
          islem('dosyalar', 'readwrite', function (s) { s.delete(id); }),
          islem('metinler', 'readwrite', function (s) { s.delete(id); })
        ]).then(function () {
          /* Silinen kitap gruplarda asılı kalmasın. */
          return depo.gruptanCikar(id).catch(function () {});
        }).then(function () {
          /* Silme de eşitlenmeli: başka cihaz kitabı düşürebilsin. */
          if (KT.senk && KT.senk.silindi) KT.senk.silindi(id);
        });
      });
    },

    /* ---------- ikili veriler ---------- */
    dosya: function (id) {
      return islem('dosyalar', 'readonly', function (s) { return s.get(id); });
    },

    dosyaYaz: function (id, alanlar) {
      return depo.dosya(id).then(function (mevcut) {
        var d = mevcut || { id: id };
        Object.keys(alanlar).forEach(function (a) { d[a] = alanlar[a]; });
        return islem("dosyalar", "readwrite", function (s) { s.put(d); return d; });
      });
    },

    /* ---------- yazılan metin ---------- */
    metin: function (id) {
      return islem('metinler', 'readonly', function (s) { return s.get(id); })
        .then(function (m) { return (m && m.sayfalar) ? m.sayfalar : null; });
    },

    /** Metinle birlikte sayfa biçimleri ve görsel yerleşimleri. */
    icerik: function (id) {
      return islem('metinler', 'readonly', function (s) { return s.get(id); })
        .then(function (m) {
          return {
            sayfalar: (m && m.sayfalar) || null,
            bicimler: (m && m.bicimler) || [],
            gorseller: (m && m.gorseller) || [],
            renkler: (m && m.renkler) || [],
            stickerlar: (m && m.stickerlar) || [],
            kutular: (m && m.kutular) || []
          };
        });
    },

    metinYaz: function (id, sayfalar, ek) {
      var kayit = { id: id, sayfalar: sayfalar };
      if (ek) {
        if (ek.bicimler) kayit.bicimler = ek.bicimler;
        if (ek.gorseller) kayit.gorseller = ek.gorseller;
        if (ek.renkler) kayit.renkler = ek.renkler;
        if (ek.stickerlar) kayit.stickerlar = ek.stickerlar;
        if (ek.kutular) kayit.kutular = ek.kutular;
      }
      return islem('metinler', 'readwrite', function (s) { s.put(kayit); })
        .then(function () { degisimiDuyur(id); });
    },

    /* ---------- kitaba eklenen görseller ---------- */
    gorselYaz: function (kayit) {
      return islem('gorseller', 'readwrite', function (s) { s.put(kayit); return kayit; });
    },

    gorsel: function (id) {
      return islem('gorseller', 'readonly', function (s) { return s.get(id); });
    },

    kitapGorselleri: function (kitapId) {
      return islem('gorseller', 'readonly', function (s) {
        return s.index('kitapId').getAll(kitapId);
      }).then(function (liste) { return liste || []; });
    },

    gorselSil: function (id) {
      return islem('gorseller', 'readwrite', function (s) { s.delete(id); });
    },

    /* ---------- hesap sahipliği ----------
       Kitap kaydına eklenen alanlar (hepsi isteğe bağlı, eski kayıtlar
       olduğu gibi çalışmayı sürdürür):
         sahip     : hesabın sunucu kimliği; yoksa "yalnız bu cihazda"
         senkDamga : sunucuya en son gönderilen sürümün zamanı
         senkSurum : sunucudaki revision değeri
       Sahiplik yalnız yerel görünürlüğü belirler; asıl sahiplik denetimi
       sunucuda, oturumdan gelen kullanıcı kimliğiyle yapılır. */

    /** Bu hesabın görebileceği kitaplar: kendi kitapları + cihaza ait
        (henüz hiçbir hesaba aktarılmamış) kitaplar. */
    gorunenKitaplar: function (sahip) {
      return depo.tumKitaplar().then(function (liste) {
        return liste.filter(function (k) {
          if (!k.sahip) return true;
          return sahip ? k.sahip === sahip : false;
        });
      });
    },

    /** Henüz bir hesaba bağlanmamış kitaplar (aktarım teklifi için). */
    sahipsizler: function () {
      return depo.tumKitaplar().then(function (liste) {
        return liste.filter(function (k) { return !k.sahip; });
      });
    },

    /** Verilen kitapları hesaba bağlar. Veri silinmez, yalnız alan eklenir.
        Duyuru yapılmaz: gönderimi aktarım akışı kendisi yönetiyor. */
    sahipAta: function (idler, sahip) {
      return Promise.all((idler || []).map(function (id) {
        return depo.kitap(id).then(function (k) {
          if (!k) return null;
          k.sahip = sahip;
          return sessizYaz(k);
        }).catch(function () { return null; });
      }));
    },

    /** Aktarım yarıda kalırsa geri alma: kitaplar yine cihaza ait olur. */
    sahipKaldir: function (idler) {
      return Promise.all((idler || []).map(function (id) {
        return depo.kitap(id).then(function (k) {
          if (!k) return null;
          k.sahip = null;
          return sessizYaz(k);
        }).catch(function () { return null; });
      }));
    },

    /** Elle sıralamanın sonucunu yazar. Duyuru yapılmaz: sıra değişikliği
        kitabın dosyalarını yeniden yüklemeyi hak etmiyor; sunucuya tek bir
        küçük istekle senk.siraGonder üzerinden gidiyor. */

    /* ---------- gruplar ----------
       Grup, kitap kimliklerinden oluşan adlandırılmış bir kümedir. Kitap
       kaydına dokunulmaz; bir kitap silinince grup listesinden de düşer
       (bkz. depo.sil). Bir kitap yalnız tek gruba girer. */
    gruplar: function () {
      return islem('gruplar', 'readonly', function (s) { return s.getAll(); })
        .then(function (liste) {
          return (liste || []).sort(function (a, b) {
            var f = (a.sira || 0) - (b.sira || 0);
            return f || (a.olusturma || 0) - (b.olusturma || 0);
          });
        });
    },

    grup: function (id) {
      return islem('gruplar', 'readonly', function (s) { return s.get(id); });
    },

    grupYaz: function (grup) {
      var kayit = {
        id: grup.id, ad: grup.ad, renk: grup.renk,
        kitaplar: (grup.kitaplar || []).slice(),
        sira: grup.sira || 0,
        olusturma: grup.olusturma || Date.now(),
        guncelleme: Date.now()
      };
      return islem('gruplar', 'readwrite', function (s) { s.put(kayit); return kayit; });
    },

    grupSil: function (id) {
      return islem('gruplar', 'readwrite', function (s) { s.delete(id); return id; });
    },

    /** Bir kitabı gruptan çıkarır; hangi gruptaysa oradan düşer. */
    gruptanCikar: function (kitapId) {
      return depo.gruplar().then(function (liste) {
        var etkilenen = liste.filter(function (g) {
          return (g.kitaplar || []).indexOf(kitapId) >= 0;
        });
        return Promise.all(etkilenen.map(function (g) {
          g.kitaplar = g.kitaplar.filter(function (x) { return x !== kitapId; });
          return depo.grupYaz(g);
        }));
      });
    },
    siraYaz: function (ciftler) {
      return Promise.all((ciftler || []).map(function (c) {
        return depo.kitap(c.id).then(function (k) {
          if (!k) return null;
          k.sira = c.sira;
          return sessizYaz(k);
        }).catch(function () { return null; });
      }));
    },

    /** Senkron sonrası damga. guncelleme alanına dokunmaz. */
    senkDamgala: function (id, damga, surum) {
      return depo.kitap(id).then(function (k) {
        if (!k) return null;
        k.senkDamga = damga || Date.now();
        if (surum) k.senkSurum = surum;
        return sessizYaz(k);
      });
    },

    /* ---------- kullanım ---------- */
    kullanim: function () {
      if (navigator.storage && navigator.storage.estimate) return navigator.storage.estimate();
      return Promise.resolve({ usage: 0, quota: 0 });
    }
  };

  KT.depo = depo;

})(window.KT);
