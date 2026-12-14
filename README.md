# Operatör Quiz — canlı quiz uygulaması

İki ekran var:
- **Sunucu ekranı** (projeksiyon / büyük ekran): `<adres>/host` — her sınıf açılışta kendi ekibini seçer (Ekip 1–4). QR kod, sorular, cevap grafiği, sıralama, podyum.
- **Oyuncu ekranı** (operatörlerin telefonu): `<adres>/` — ekip butonu → ad → karakter seçimi → cevap butonları → Doğru/Yanlış, puan ve sıra. Projeksiyondaki QR doğrudan o ekibe götürür.
- **Genel sonuçlar**: `<adres>/sonuclar` — 4 ekibin hepsi tek listede: genel ilk 3 ("Kazananları açıkla" ile 3→2→1 açılır), her ekibin ilk 3'ü, tüm katılımcılar ve tek Excel dosyası.

4 ekip aynı anda, birbirinden bağımsız oynar. Ekip sayısı `TEAMS` ortam değişkeniyle değiştirilebilir (varsayılan 4).

## Kurulum (5 dakika)
1. Bilgisayara Node.js kurun (https://nodejs.org, LTS sürümü).
2. Bu klasörde terminal açıp:
   ```
   npm install
   npm start
   ```
3. Terminalde yazan adresi (ör. `http://192.168.1.25:3000/host`) projeksiyondaki tarayıcıda açın.
4. Operatörler **aynı Wi-Fi ağına** bağlanıp ekrandaki QR kodu okutur veya adresi yazıp kendi ekibini seçer.
5. Herkes katılınca **Başlat** (ya da Boşluk tuşu). Her sorudan sonra **Sıralama ▶** → **Sonraki soru ▶**.
6. Sonunda **Sonuçları indir (Excel)** ile kim hangi soruya ne cevap verdi CSV olarak iner.

> Windows'ta güvenlik duvarı "Node.js'e izin verilsin mi?" diye sorarsa **Özel ağlar** için izin verin, yoksa telefonlar bağlanamaz.
> Şirket Wi-Fi'ı cihazların birbirini görmesini engelliyorsa (client isolation), bilgisayarın telefon hotspot'u ile de çalışır ya da uygulamayı Render/Railway gibi bir yere yükleyebilirsiniz (`PORT` ortam değişkenini otomatik kullanır).

## Soruları girme
**Yol 1 — Excel (en kolay):** Excel'de şu sütunlarla tablo yapın ve *Farklı Kaydet → CSV UTF-8* ile `questions.csv` adıyla bu klasöre kaydedin (örnek: `questions.example.csv`):

| soru | A | B | C | D | dogru | sure |
|---|---|---|---|---|---|---|
| Acil durdurma butonu hangi renktedir? | Yeşil | Mavi | Kırmızı | Sarı | C | 15 |
| KKE yalnızca denetimde takılır. | Doğru | Yanlış | | | B | 10 |

- `dogru`: A/B/C/D. Birden fazla doğru varsa `A,C`.
- `sure`: saniye (boş bırakılırsa 20).
- 2, 3 veya 4 şık olabilir.
- `questions.csv` varsa o kullanılır, yoksa `questions.json`.

**Yol 2 — JSON:** `questions.json` dosyasını düzenleyin (`title` quiz başlığıdır; `correct` 0'dan başlar: 0=A, 1=B…; isteğe bağlı `image` ile resim URL'si).

Soruları değiştirdikten sonra sunucu ekranında **Yeni oyun**'a basmanız yeterli (yeniden başlatmaya gerek yok).

## Puanlama
Doğru cevap: hızına göre 500–1000 puan. Üst üste doğrularda seri bonusu (+100, en fazla +500). Yanlış/boş: 0.

## Diğer
- Telefon kilitlenir/sayfa yenilenirse oyuncu kaldığı yerden otomatik devam eder.
- Lobide bir ismin üstüne tıklayarak o katılımcıyı çıkarabilirsiniz.
- Sunucu ekranını şifrelemek için: `HOST_KEY=gizli npm start` (Windows PowerShell: `$env:HOST_KEY="gizli"; npm start`).

## Müzik
Projeksiyon ekranında arka plan müziği çalar: lobi, her soruda farklı bir müzik (6 parça sırayla döner, son 5 saniyede tik-tak), cevap gongu, sıralama davulu, podyum fanfarı. Tarayıcılar sesi ancak bir tıklamadan sonra açar, bu yüzden sunucu ekranında herhangi bir yere bir kez tıklayın. Klavyedeki **M** tuşu müziği açıp kapatır.
Kendi (telifsiz) müziğinizi kullanmak isterseniz `public/music/` klasörüne `lobby.mp3`, `q0.mp3` … `q5.mp3` (sorular sırayla), `end.mp3` koyun; varsa onlar çalar.

## Sonuçların kalıcı kaydı (Firebase)
Render'ın ücretsiz planında sunucu uyuyunca/yeniden başlayınca hafızadaki oyunlar silinir. Firebase bağlanırsa
her soru sonunda ve oyun bitince sonuçlar Firestore'daki `quizSonuclari` koleksiyonuna yazılır; sunucu açılınca
her ekibin **en son oyunu** geri yüklenir ve `/sonuclar` sayfasında görünür.

1. https://console.firebase.google.com → **Proje ekle** (Analytics gerekmez).
2. Sol menü **Build → Firestore Database → Create database** (konum: `eur3` veya yakın bir bölge, *production mode*).
3. ⚙ **Proje ayarları → Hizmet hesapları → Yeni özel anahtar oluştur** → bir `.json` dosyası iner.
4. Render → servis → **Environment → Secret Files → Add Secret File**: dosya adı `firebase.json`, içerik: inen dosyanın tamamı → **Save**.
5. Render yeniden başlar; logda `Kayıt: Firebase / Firestore (...)` görünmelidir.

Bu anahtar dosyası gizlidir: GitHub'a yüklemeyin, kimseyle paylaşmayın.
Firebase bağlı değilse kayıt yerel `data/sonuclar.json` dosyasına yapılır (kendi bilgisayarında çalıştırırken kalıcıdır).
