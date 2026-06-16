require('dotenv').config(); // Memuat variabel dari file .env
const express = require('express');
const cors = require('cors');
const ytSearch = require('yt-search');
const axios = require('axios'); // Kita akan gunakan axios yang sudah ada
const ytdl = require('ytdl-core-discord');
 
const app = express();
app.use(cors());

// Menyajikan file index.html dan app.js
app.use(express.static(__dirname));

// Endpoint untuk mencari lagu di YouTube
app.get('/search', async (req, res) => {
  try {
    const query = req.query.q;
    if (!query) return res.status(400).json({ error: 'Query kosong' });
    
    // Mencari di YouTube dan mengambil 5 hasil teratas
    const result = await ytSearch(query);
    const videos = result.videos.slice(0, 5); 
    res.json(videos);
  } catch (error) {
    console.error('Error saat mencari:', error);
    res.status(500).json({ error: 'Gagal mencari lagu' });
  }
});

// Endpoint untuk mencari lirik (Menggunakan LRCLIB - Gratis & Penuh)
app.get('/lyrics', async (req, res) => {
  try {
    const artistName = req.query.artist || '';
    const trackName = req.query.song;
    
    if (!trackName) {
      return res.status(400).json({ lyrics: 'Judul lagu kosong.' });
    }

    // LRCLIB API tidak butuh API Key
    const searchQuery = encodeURIComponent(`${trackName} ${artistName}`.trim());
    const searchUrl = `https://lrclib.net/api/search?q=${searchQuery}`;
    
    const searchResponse = await axios.get(searchUrl);
    const tracks = searchResponse.data;

    if (!tracks || tracks.length === 0) {
      return res.json({ lyrics: `Lirik untuk "${trackName}" tidak ditemukan.` });
    }

    // Ambil plainLyrics (lirik mentah tanpa timestamp) dari hasil pertama yang cocok
    const lyrics = tracks[0].plainLyrics;

    if (!lyrics) {
       return res.json({ lyrics: 'Lirik tidak tersedia di database untuk lagu ini.' });
    }

    res.json({ lyrics: lyrics });
  } catch (error) {
    console.error('Error fetching lyrics:', error.message);
    res.json({ lyrics: 'Gagal mengambil lirik. Pastikan server terhubung ke internet.' });
  }
});

// Endpoint untuk mengunduh lagu sebagai MP3
app.get('/download', async (req, res) => {
  try {
    const videoId = req.query.videoId;
    if (!videoId || !ytdl.validateID(videoId)) {
      return res.status(400).send('Video ID tidak valid.');
    }

    const info = await ytdl.getInfo(videoId);
    // Hapus karakter non-ascii dan simbol yang bisa merusak header HTTP
    const title = info.videoDetails.title.replace(/[^\x00-\x7F]/g, "").replace(/["'/\\|]/g, "").trim(); 

    res.header('Content-Disposition', `attachment; filename="${title}.mp3"`);
    ytdl(videoId, { filter: 'audioonly', quality: 'highestaudio' }).pipe(res);
  } catch (error) {
    console.error('Error saat mengunduh:', error);
    res.status(500).send('Gagal memproses unduhan.');
  }
});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`Server YouTube Player berjalan di http://localhost:${PORT}`);
});