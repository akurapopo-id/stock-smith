# StockSmith

> Generate, check, and ship vector, illustration & motion assets for stock sites with Claude.

Aplikasi web lokal untuk membuat **vektor SVG**, **ilustrasi**, dan **motion graphic** dengan Claude (akun Pro kamu), mengeceknya terhadap aturan Adobe Stock, lalu mengirimnya ke Adobe Stock.

## Menjalankan

Klik dua kali **`Mulai Stock Studio.command`**, atau jalankan di Terminal:

```bash
npm run dev
```

Lalu buka http://localhost:3210.

### Sekali saja: login Claude Code

```bash
~/.local/bin/claude
```

Ketik `/login`, pilih akun Claude (Pro), lalu keluar dengan `/exit`.

### Opsional: SFTP Adobe Stock

Salin `.env.local.example` menjadi `.env.local`, lalu isi `ADOBE_SFTP_USER` dan `ADOBE_SFTP_PASSWORD` dari Contributor Portal (Upload › Learn More). Opsi SFTP hanya ada untuk sebagian akun. Kalau tidak ada, pakai tombol **Siapkan folder + CSV**.

## Alur kerja

1. **Batch baru**: pilih jenis aset, tulis tema, tentukan jumlah, lalu Generate.
2. Claude menulis kode desain dan metadata. Aplikasi merender:
   - Vektor menjadi SVG dengan artboard ≥15 MP.
   - Ilustrasi menjadi JPEG ≥15 MP.
   - Motion menjadi MP4 H.264 Full HD atau 4K berdurasi 5–30 detik.
3. Pengecekan otomatis mencakup:
   - Judul maksimal 70 karakter tanpa koma, dan keyword maksimal 49.
   - Merek, nama seniman, dan istilah AI yang terlarang.
   - Resolusi dan durasi.
   - Elemen SVG yang tidak diizinkan.
   - Kemiripan dengan aset lain.
4. **Review**: edit judul, keyword, atau kategori, lalu pilih Approve, Reject, atau Regenerate dengan catatan revisi.
5. **Kirim**: pilih *Siapkan folder + CSV* (drag-and-drop ke portal) atau *Upload via SFTP*.
6. Di portal Adobe:
   - Upload `metadata.csv`.
   - Centang **"Created using generative AI tools"**.
   - Klik **Submit**.

### Ilustrasi dari Google Flow

Pilih jenis **Flow** di Batch baru. Google Flow tidak punya API resmi, jadi alurnya setengah manual:

1. Claude menulis prompt dan metadata untuk tiap aset.
2. Klik **Salin prompt**, lalu **Buka Google Flow**. Set rasio, tempel prompt, generate, dan download gambar terbaik (2K/4K kalau ada).
3. Tarik gambar ke kartunya, atau pakai **Impor gambar** untuk banyak file sekaligus. File dipasang ke aset yang menunggu sesuai urutan nama file.
4. Aplikasi mengubahnya jadi JPEG sRGB minimal ~4,4 MP (gambar kecil di-upscale) lalu menjalankan pengecekan.
5. Klik **Metadata dari gambar**. Claude melihat gambarnya, menulis ulang judul dan keyword, dan mencatat cacat visual seperti teks, logo, atau anatomi aneh.
6. Saat submit, gambar Flow wajib ditandai **Illustration** dan **"Created using generative AI tools"**.

Mode **Demo tanpa Claude** di pilihan model berguna untuk menguji pipeline tanpa memakai kuota.

## Struktur

- `src/lib/prompts.ts`: instruksi untuk Claude (gaya, aturan Adobe, format output).
- `src/lib/render-svg.ts`, `src/lib/render-motion.ts`: render ke file final.
- `src/lib/compliance.ts`: pengecekan aturan Adobe dan daftar kata terlarang.
- `src/lib/deliver.ts`: penanaman metadata (exiftool), CSV, dan SFTP.
- `data/`: database dan file aset (lokal, tidak di-commit).
- `exports/`: folder siap kirim.

## Aplikasi desktop

**Stock Studio.app** ada di folder Applications. Buka dari Launchpad atau Spotlight, atau tarik ke Dock.

- Aplikasi ini menjalankan kode langsung dari folder proyek.
- **Cara update:** ubah kodenya (minta ke Claude Code di folder ini), lalu tutup aplikasinya (⌘Q) dan buka lagi. Tidak perlu build ulang.
- **Jangan memindah atau mengganti nama folder proyek.** Kalau terpaksa, jalankan ulang perintah ini dari lokasi barunya:

  ```bash
  desktop/make-app.sh
  ```

- Menu **Folder** berisi pintasan ke folder ekspor, folder proyek, dan log aplikasi (`data/desktop.log`).

## Lisensi

[MIT](LICENSE).

StockSmith adalah proyek independen dan tidak berafiliasi dengan, didukung, atau disponsori oleh Adobe. "Adobe" dan "Adobe Stock" adalah merek dagang milik Adobe Inc.
