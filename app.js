// Load YouTube IFrame API secara asinkron
const tag = document.createElement('script');
tag.src = "https://www.youtube.com/iframe_api";
const firstScriptTag = document.getElementsByTagName('script')[0];
firstScriptTag.parentNode.insertBefore(tag, firstScriptTag);

let player;
let isPlaying = false;
let currentPlaylist = []; // Menyimpan daftar lagu dari hasil pencarian
let currentIndex = -1;    // Melacak lagu nomor berapa yang sedang diputar
let isRepeat = false;     // Melacak status fitur repeat
let isShuffle = false;    // Melacak status fitur shuffle
let progressInterval;     // Menyimpan interval untuk slider waktu
let notificationTimeout;  // Menyimpan timeout notifikasi
let favorites = JSON.parse(localStorage.getItem('savedFavorites')) || []; // Menyimpan daftar lagu favorit
let playQueue = [];       // Menyimpan daftar antrean putar selanjutnya
let userVolume = 100;     // Menyimpan preferensi volume user
let isFadingOut = false;  // Status efek fade out aktif
let fadeInterval;         // Interval khusus animasi fade out
let activeSearchFilter = ''; // Menyimpan imbuhan teks dari Tab filter

// Status Pengaturan (Dimuat dari memori lokal)
let isLightMode = localStorage.getItem('isLightMode') === 'true';
let isNotificationsEnabled = localStorage.getItem('isNotificationsEnabled') !== 'false'; // Default true
let isAutoPlayEnabled = localStorage.getItem('isAutoPlayEnabled') !== 'false'; // Default true

if (isLightMode) document.body.classList.add('light-mode'); // Terapkan tema diawal

// Fungsi untuk mengatur tombol navigasi sidebar aktif
function setActiveNav(activeId) {
  document.querySelectorAll('.nav-btn').forEach(btn => btn.classList.remove('active'));
  const activeBtn = document.getElementById(activeId);
  if (activeBtn) activeBtn.classList.add('active');

  // Tutup sidebar di versi mobile setelah menu diklik
  if (window.innerWidth <= 768) {
    document.querySelector('.sidebar').classList.remove('mobile-open');
  }
}

// Fungsi untuk menampilkan notifikasi
function showNotification(message) {
  if (!isNotificationsEnabled) return; // Batalkan jika dimatikan
  
  const notifEl = document.getElementById('notification');
  notifEl.innerText = message;
  notifEl.classList.add('show');
  
  clearTimeout(notificationTimeout);
  notificationTimeout = setTimeout(() => {
    notifEl.classList.remove('show');
  }, 3000); // Tampil selama 3 detik
}

// Fungsi ini otomatis dipanggil oleh YouTube API ketika siap
function onYouTubeIframeAPIReady() {
  player = new YT.Player('ytplayer', {
    height: '100%',
    width: '100%',
    videoId: 'K4DyBUG242c', // WAJIB ada ID valid agar sistem tombol pencarian bisa menyala
    playerVars: { 'playsinline': 1 },
    events: {
      'onReady': onPlayerReady,
      'onStateChange': onPlayerStateChange
    }
  });
}

function onPlayerReady(event) {
  // Fungsionalitas Tombol Play / Pause
  const playBtn = document.getElementById('togglePlay');
  playBtn.onclick = () => {
    if (!player.getVideoData().video_id) return; // Abaikan jika belum ada lagu yang dipilih
    if (isPlaying) {
      player.pauseVideo();
      showNotification('Musik Dijeda ⏸️');
    } else {
      player.playVideo();
      showNotification('Musik Diputar ▶️');
    }
  };

  // Fungsionalitas Tombol Repeat
  const repeatBtn = document.getElementById('repeatBtn');
  repeatBtn.onclick = () => {
    isRepeat = !isRepeat;
    repeatBtn.style.color = isRepeat ? '#1DB954' : 'black'; // Ubah warna ikon jadi hijau saat aktif
    showNotification(isRepeat ? 'Mode Ulangi: Aktif 🔁' : 'Mode Ulangi: Nonaktif');
  };

  // Fungsionalitas Tombol Shuffle
  const shuffleBtn = document.getElementById('shuffleBtn');
  shuffleBtn.onclick = () => {
    isShuffle = !isShuffle;
    shuffleBtn.style.color = isShuffle ? '#1DB954' : 'black'; // Ubah warna ikon jadi hijau saat aktif
    showNotification(isShuffle ? 'Mode Acak: Aktif 🔀' : 'Mode Acak: Nonaktif');
  };

  // Fungsionalitas Tombol Previous
  const prevBtn = document.getElementById('prevBtn');
  prevBtn.onclick = () => {
    if (currentIndex > 0) {
      playTrack(currentPlaylist[currentIndex - 1], currentIndex - 1);
    }
  };

  // Fungsionalitas Tombol Next
  const nextBtn = document.getElementById('nextBtn');
  nextBtn.onclick = () => {
    if (playNextTrack()) return; // Prioritaskan antrean manual

    if (currentPlaylist.length === 0) return;

    if (isShuffle) {
      let randomIndex;
      do {
        randomIndex = Math.floor(Math.random() * currentPlaylist.length);
      } while (currentPlaylist.length > 1 && randomIndex === currentIndex);
      playTrack(currentPlaylist[randomIndex], randomIndex);
    } else if (currentIndex !== -1 && currentIndex + 1 < currentPlaylist.length) {
      playTrack(currentPlaylist[currentIndex + 1], currentIndex + 1);
    }
  };

  // Fungsionalitas Slider Volume
  const volumeSlider = document.getElementById('volumeSlider');
  volumeSlider.oninput = (e) => {
    userVolume = e.target.value;
    if (!isFadingOut) {
      player.setVolume(userVolume);
    }
  };

  // Fungsionalitas Pengaturan Volume dengan Scroll Mouse di Area Player
  const playerBar = document.querySelector('.player-bar');
  playerBar.addEventListener('wheel', (e) => {
    e.preventDefault(); // Mencegah halaman ikut terguling (scroll)
    
    const step = 5; // Besaran perubahan volume per setiap putaran scroll
    if (e.deltaY < 0) {
      // Scroll mouse ke atas = Volume naik
      userVolume = Math.min(100, Number(userVolume) + step);
    } else {
      // Scroll mouse ke bawah = Volume turun
      userVolume = Math.max(0, Number(userVolume) - step);
    }
    
    volumeSlider.value = userVolume; // Perbarui posisi titik di slider volume UI
    if (!isFadingOut && player && typeof player.setVolume === 'function') {
      player.setVolume(userVolume); // Terapkan volume ke pemutar YouTube
    }
  }, { passive: false }); // Memerlukan passive: false agar preventDefault() dapat bekerja

  // Fungsionalitas Play/Pause dengan Spasi (Spacebar)
  document.addEventListener('keydown', (e) => {
    // Abaikan pintasan jika pengguna sedang mengetik di kotak pencarian
    if (e.target.tagName.toLowerCase() === 'input' && e.target.type === 'text') return;
    
    if (e.code === 'Space') {
      e.preventDefault(); // Mencegah halaman scroll ke bawah
      document.getElementById('togglePlay').click(); // Simulasikan klik tombol Play/Pause
    }
  });

  // Fungsionalitas Tombol Menu (Sidebar Toggle)
  const menuBtn = document.getElementById('menuBtn');
  const sidebar = document.querySelector('.sidebar');
  const mainContent = document.querySelector('.main-content');
  menuBtn.onclick = () => {
    if (window.innerWidth <= 768) {
      sidebar.classList.toggle('mobile-open'); // Tampil untuk HP
    } else {
      sidebar.classList.toggle('hidden');      // Sembunyi untuk Desktop
      mainContent.classList.toggle('expanded');
    }
  };

  // Fungsionalitas Pencarian
  const searchBtn = document.getElementById('searchBtn');
  const searchInput = document.getElementById('searchInput');

  // Fungsionalitas Progress Bar (Slider Durasi)
  const progressBar = document.getElementById('progressBar');
  progressBar.addEventListener('input', (e) => {
    const newTime = e.target.value;
    player.seekTo(newTime, true);
    document.getElementById('currentTime').innerText = formatTime(newTime);
  });

  searchBtn.onclick = () => performSearch(searchInput.value);
  searchInput.onkeypress = (e) => { if (e.key === 'Enter') performSearch(searchInput.value); };

  // Fungsionalitas Saran Artis
  const artistChips = document.querySelectorAll('.artist-chip');
  artistChips.forEach(chip => {
    chip.onclick = () => {
      const artistName = chip.innerText;
      document.getElementById('searchInput').value = artistName;
      performSearch(artistName);
    };
  });

  // Fungsionalitas Tab Filter Pencarian
  const tabAll = document.getElementById('tabAll');
  const tabLyric = document.getElementById('tabLyric');

  function updateSearchTabs(selectedBtn, filterText) {
    [tabAll, tabLyric].forEach(btn => btn.classList.remove('active'));
    selectedBtn.classList.add('active');
    activeSearchFilter = filterText;
  }

  tabAll.onclick = () => updateSearchTabs(tabAll, '');
  tabLyric.onclick = () => updateSearchTabs(tabLyric, ' lirik');

  // Fungsionalitas Tombol Beranda
  const homeBtn = document.getElementById('homeBtn');
  homeBtn.onclick = () => {
    setActiveNav('homeBtn');
    document.getElementById('searchInput').focus();
  };

  // Fungsionalitas Tombol Clear Playlist
  const clearPlaylistBtn = document.getElementById('clearPlaylistBtn');
  clearPlaylistBtn.onclick = () => {
    currentPlaylist = [];
    playQueue = []; // Bersihkan juga antrean
    localStorage.removeItem('savedPlaylist');
    localStorage.removeItem('savedIndex');
    document.getElementById('results').innerHTML = '';
    showNotification('Playlist berhasil dihapus 🗑️');
    setActiveNav('homeBtn');
  };

  // Fungsionalitas Tampilkan Favorit
  const showFavoritesBtn = document.getElementById('showFavoritesBtn');
  showFavoritesBtn.onclick = () => {
    if (favorites.length === 0) {
      showNotification('Belum ada lagu favorit 🥺');
      return;
    }
    currentPlaylist = favorites;
    localStorage.setItem('savedPlaylist', JSON.stringify(currentPlaylist));
    renderPlaylist(currentPlaylist);
    showNotification('Menampilkan daftar favorit 💖');
    setActiveNav('showFavoritesBtn');
  };

  // Fungsionalitas Tampilkan Antrean
  const showQueueBtn = document.getElementById('showQueueBtn');
  showQueueBtn.onclick = () => {
    renderPlaylist(playQueue, true);
    if (playQueue.length === 0) {
      showNotification('Antrean masih kosong 🥺');
    } else {
      showNotification('Menampilkan antrean 📝');
    }
    setActiveNav('showQueueBtn');
  };

  // Fungsionalitas Tombol Favorit (Hati)
  const favoriteBtn = document.getElementById('favoriteBtn');
  favoriteBtn.onclick = () => {
    if (currentIndex === -1 || !currentPlaylist[currentIndex]) {
      showNotification('Pilih lagu terlebih dahulu!');
      return;
    }
    const currentVideo = currentPlaylist[currentIndex];
    const isFavorited = favorites.some(v => v.videoId === currentVideo.videoId);
    
    if (isFavorited) {
      favorites = favorites.filter(v => v.videoId !== currentVideo.videoId);
      showNotification('Dihapus dari favorit 💔');
    } else {
      favorites.push(currentVideo);
      showNotification('Ditambahkan ke favorit ❤️');
    }
    localStorage.setItem('savedFavorites', JSON.stringify(favorites));
    document.getElementById('favoriteBtn').innerText = isFavorited ? '🤍' : '❤️';
  };

  // Fungsionalitas Tombol Lirik
  const lyricsBtn = document.getElementById('lyricsBtn');
  const lyricsPanel = document.getElementById('lyrics-panel');
  const closeLyricsBtn = document.querySelector('.close-lyrics');

  lyricsBtn.onclick = () => {
    lyricsPanel.style.display = 'flex';
  };
  closeLyricsBtn.onclick = () => {
    lyricsPanel.style.display = 'none';
  };

  // Fungsionalitas Tombol Download
  const downloadBtn = document.getElementById('downloadBtn');
  downloadBtn.onclick = () => {
    if (currentIndex === -1 || !currentPlaylist[currentIndex]) {
      showNotification('Pilih lagu terlebih dahulu!');
      return;
    }
    const videoId = currentPlaylist[currentIndex].videoId;
    showNotification('Mempersiapkan unduhan... ⏳');
    window.location.href = `http://localhost:3000/download?videoId=${videoId}`;
  };

  // Fungsionalitas Tombol Mode Audio / Video
  const btnAudio = document.getElementById('btnAudio');
  const btnVideo = document.getElementById('btnVideo');
  const videoWrapper = document.getElementById('video-wrapper');

  btnAudio.onclick = () => {
    btnAudio.classList.add('active');
    btnVideo.classList.remove('active');
    videoWrapper.classList.remove('show-video');

    // Otomatis ubah ke Hemat Kuota (144p) saat mode audio
    document.getElementById('qualitySelect').value = 'small';
    if (player && typeof player.setPlaybackQuality === 'function') {
      player.setPlaybackQuality('small');
    }
  };

  btnVideo.onclick = () => {
    btnVideo.classList.add('active');
    btnAudio.classList.remove('active');
    videoWrapper.classList.add('show-video');

    // Otomatis kembalikan ke Auto saat mode video
    document.getElementById('qualitySelect').value = 'default';
    if (player && typeof player.setPlaybackQuality === 'function') {
      player.setPlaybackQuality('default');
    }
  };

  // Fungsionalitas Kualitas Video
  const qualitySelect = document.getElementById('qualitySelect');
  qualitySelect.addEventListener('change', (e) => {
    if (player && typeof player.setPlaybackQuality === 'function') {
      player.setPlaybackQuality(e.target.value);
      showNotification(`Kualitas diubah: ${e.target.options[e.target.selectedIndex].text.split(' (')[0]} ⚙️`);
    }
  });

  // Inisialisasi dan Fungsionalitas Menu Pengaturan
  document.getElementById('themeToggle').checked = isLightMode;
  document.getElementById('notifToggle').checked = isNotificationsEnabled;
  document.getElementById('autoplayToggle').checked = isAutoPlayEnabled;

  document.getElementById('themeToggle').onchange = (e) => {
    isLightMode = e.target.checked;
    localStorage.setItem('isLightMode', isLightMode);
    if (isLightMode) document.body.classList.add('light-mode');
    else document.body.classList.remove('light-mode');
  };

  document.getElementById('notifToggle').onchange = (e) => {
    isNotificationsEnabled = e.target.checked;
    localStorage.setItem('isNotificationsEnabled', isNotificationsEnabled);
  };

  document.getElementById('autoplayToggle').onchange = (e) => {
    isAutoPlayEnabled = e.target.checked;
    localStorage.setItem('isAutoPlayEnabled', isAutoPlayEnabled);
  };

  const showSettingsBtn = document.getElementById('showSettingsBtn');
  const settingsPanel = document.getElementById('settings-panel');
  const closeSettingsBtn = document.querySelector('.close-settings');

  showSettingsBtn.onclick = () => {
    settingsPanel.style.display = 'flex';
    setActiveNav('showSettingsBtn');
  };
  closeSettingsBtn.onclick = () => {
    settingsPanel.style.display = 'none';
  };

  // Memuat playlist terakhir dari localStorage
  const savedPlaylist = localStorage.getItem('savedPlaylist');
  const savedIndex = localStorage.getItem('savedIndex');
  
  if (savedPlaylist) {
    currentPlaylist = JSON.parse(savedPlaylist);
    renderPlaylist(currentPlaylist);
    
    if (savedIndex !== null) {
      currentIndex = parseInt(savedIndex, 10);
      if (currentIndex >= 0 && currentIndex < currentPlaylist.length) {
        const lastVideo = currentPlaylist[currentIndex];
        player.cueVideoById(lastVideo.videoId); // Gunakan cue agar tidak otomatis diputar saat refresh
        
        document.getElementById('track-name').innerText = lastVideo.title;
        document.getElementById('current-cover').src = lastVideo.thumbnail;
        document.getElementById('track-status').innerText = 'Playlist terakhir dimuat';
        document.getElementById('dynamic-bg').style.backgroundImage = `url('${lastVideo.thumbnail}')`;
        updateMarquee();
      }
    }
  }
}

async function performSearch(query) {
  if (!query) return;
  setActiveNav('homeBtn');
  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = '<div class="spinner"></div>'; // Tampilkan spinner

  try {
    // Gabungkan teks input asli dengan filter tab (misal: "Tulus" + " lirik")
    const finalQuery = query + activeSearchFilter;
    
    const response = await fetch(`http://localhost:3000/search?q=${encodeURIComponent(finalQuery)}`);
    
    if (!response.ok) {
      throw new Error('Server error');
    }

    const videos = await response.json();
    
    if (!videos || videos.length === 0) {
      resultsDiv.innerHTML = '<p style="color: #b3b3b3; margin-top: 20px;">Lagu tidak ditemukan di YouTube.</p>';
      return;
    }

    currentPlaylist = videos; // Simpan hasil pencarian ke dalam playlist sementara
    localStorage.setItem('savedPlaylist', JSON.stringify(currentPlaylist)); // Simpan ke localStorage
    
    renderPlaylist(currentPlaylist);
  } catch (error) {
    console.error(error);
    resultsDiv.innerHTML = '<p style="color: #FF0000; margin-top: 20px;">Gagal mencari lagu. Pastikan server berjalan (node server.js).</p>';
  }
}

// Fungsi untuk mengecek dan memutar dari antrean manual
function playNextTrack() {
  if (playQueue.length > 0) {
    const nextVideo = playQueue.shift(); // Ambil lagu antrean pertama
    if (currentIndex !== -1) {
      // Menyisipkan lagu tepat setelah lagu yang saat ini diputar pada playlist berjalan
      currentPlaylist.splice(currentIndex + 1, 0, nextVideo);
      playTrack(nextVideo, currentIndex + 1);
      localStorage.setItem('savedPlaylist', JSON.stringify(currentPlaylist));
    } else {
      currentPlaylist = [nextVideo];
      playTrack(nextVideo, 0);
    }
    return true;
  }
  return false;
}

// Fungsi pembantu untuk me-render daftar lagu ke HTML
function renderPlaylist(videos, isQueueMode = false) {
  const resultsDiv = document.getElementById('results');
  resultsDiv.innerHTML = '';

  if (videos.length === 0 && isQueueMode) {
    resultsDiv.innerHTML = '<p style="color: #b3b3b3; margin-top: 20px;">Belum ada lagu di antrean.</p>';
    return;
  }

  videos.forEach((video, index) => {
    const item = document.createElement('div');
    item.className = 'result-item';
    item.innerHTML = `
      <img src="${video.thumbnail}" alt="Thumbnail">
      <div class="result-info" style="flex: 1;">
        <div class="result-title">${video.title}</div>
        <div class="result-author">${video.author.name}</div>
      </div>
      ${!isQueueMode ? 
        `<button class="queue-btn" style="background:none; border:none; font-size:24px; cursor:pointer; padding:5px; outline:none;" title="Tambahkan ke Antrean">➕</button>` : 
        `<button class="remove-queue-btn" style="background:none; border:none; font-size:20px; cursor:pointer; padding:5px; outline:none;" title="Hapus dari Antrean">❌</button>`}
    `;
    
    if (!isQueueMode) {
      item.onclick = () => playTrack(video, index);
      const queueBtn = item.querySelector('.queue-btn');
      queueBtn.onclick = (e) => {
        e.stopPropagation(); // Mencegah lagu langsung diputar saat nambah ke antrean
        playQueue.push(video);
        showNotification('Ditambahkan ke antrean 📝');
      };
    } else {
      item.onclick = () => {
        // Langsung putar dan hapus dari antrean jika diklik
        playQueue.splice(index, 1);
        if (currentIndex !== -1) {
          currentPlaylist.splice(currentIndex + 1, 0, video);
          playTrack(video, currentIndex + 1);
          localStorage.setItem('savedPlaylist', JSON.stringify(currentPlaylist));
        } else {
          currentPlaylist = [video];
          playTrack(video, 0);
        }
        renderPlaylist(playQueue, true); // Refresh daftar antrean
      };
      const removeBtn = item.querySelector('.remove-queue-btn');
      removeBtn.onclick = (e) => {
        e.stopPropagation();
        playQueue.splice(index, 1);
        renderPlaylist(playQueue, true);
        showNotification('Dihapus dari antrean ❌');
      };
    }

    item.style.animationDelay = `${index * 0.1}s`; // Memberikan efek berurutan pada animasi
    resultsDiv.appendChild(item);
  });
}

// Fungsi untuk mengatur efek teks berjalan (marquee)
function updateMarquee() {
  const trackName = document.getElementById('track-name');
  const wrapper = document.getElementById('track-name-wrapper');
  trackName.classList.remove('marquee'); // Reset kelas
  
  setTimeout(() => {
    const overflowWidth = trackName.scrollWidth - wrapper.clientWidth;
    if (overflowWidth > 0) {
      trackName.style.setProperty('--scroll-amount', `-${overflowWidth + 10}px`);
      trackName.classList.add('marquee');
    }
  }, 50);
}

// Fungsi untuk memutar lagu dan memperbarui UI
function playTrack(video, index) {
  clearInterval(fadeInterval);
  isFadingOut = false;
  if (player && typeof player.setVolume === 'function') player.setVolume(userVolume); // Kembalikan volume ke awal
  
  currentIndex = index; // Perbarui posisi lagu saat ini
  localStorage.setItem('savedIndex', currentIndex.toString()); // Simpan indeks lagu yang sedang diputar
  player.loadVideoById(video.videoId);
  fetchLyrics(video.title); // Otomatis cari lirik saat lagu diputar
  showNotification('Memutar: ' + video.title);
  
  // Update Cover, Judul, dan Tombol Play di Player Bar bawah
  document.getElementById('track-name').innerText = video.title;
  document.getElementById('current-cover').src = video.thumbnail;
  document.getElementById('togglePlay').innerText = '⏸';
  document.getElementById('togglePlay').style.paddingLeft = '0'; // Rapikan ikon pause
  document.getElementById('dynamic-bg').style.backgroundImage = `url('${video.thumbnail}')`;

  updateMarquee();

  // Update status Ikon Hati saat lagu diputar
  const isFavorited = favorites.some(v => v.videoId === video.videoId);
  document.getElementById('favoriteBtn').innerText = isFavorited ? '❤️' : '🤍';
}

// Fungsi untuk mengambil lirik dari backend
async function fetchLyrics(title) {
  const lyricsContent = document.querySelector('.lyrics-content');
  lyricsContent.innerText = 'Mencari lirik...';

  // Parser sederhana untuk memisahkan artis dan judul lagu
  // Format yang didukung: "Artis - Judul Lagu" atau "Artis | Judul Lagu"
  let artist = '';
  let song = title.replace(/(\(.*\)|\[.*\])/g, '').trim(); // Defaultkan seluruh judul YouTube sebagai judul lagu
  const separators = [' - ', ' | ', ' – ']; // Tambahkan garis hubung panjang (en dash)

  for (const sep of separators) {
    if (title.includes(sep)) {
      const parts = title.split(sep);
      artist = parts[0].trim();
      // Hapus embel-embel seperti (Official Video), [Lyrics], dll.
      song = parts[1].replace(/(\(.*\)|\[.*\])/g, '').trim();
      break;
    }
  }

  try {
    const response = await fetch(`http://localhost:3000/lyrics?artist=${encodeURIComponent(artist)}&song=${encodeURIComponent(song)}`);
    const data = await response.json();
    lyricsContent.innerText = data.lyrics;
  } catch (error) {
    lyricsContent.innerText = 'Terjadi kesalahan saat mengambil lirik.';
  }
}

// Fungsi mengubah detik menjadi format menit:detik (contoh 03:05)
function formatTime(time) {
  if (isNaN(time)) return "0:00";
  const minutes = Math.floor(time / 60);
  const seconds = Math.floor(time % 60);
  return `${minutes}:${seconds < 10 ? '0' : ''}${seconds}`;
}

// Fungsi memperbarui indikator slider dan waktu teks
function updateProgressBar() {
  if (player && player.getCurrentTime && player.getDuration) {
    const currentTime = player.getCurrentTime();
    const duration = player.getDuration();
    
    document.getElementById('currentTime').innerText = formatTime(currentTime);
    document.getElementById('totalTime').innerText = formatTime(duration);
    
    const progressBar = document.getElementById('progressBar');
    progressBar.max = duration || 0;
    progressBar.value = currentTime || 0;

    // Picu Fade Out di 4 detik terakhir
    const timeLeft = duration - currentTime;
    if (timeLeft <= 4 && timeLeft > 0.5 && !isFadingOut && isPlaying) {
      startFadeOut();
    }
  }
}

// Fungsi animasi Fade Out volume
function startFadeOut() {
  isFadingOut = true;
  let currentVol = player.getVolume();
  const step = currentVol / 30; // Turun perlahan dalam 30 langkah (~3 detik)
  
  clearInterval(fadeInterval);
  fadeInterval = setInterval(() => {
    currentVol -= step;
    if (currentVol <= 0) {
      currentVol = 0;
      clearInterval(fadeInterval);
    }
    player.setVolume(currentVol);
  }, 100);
}

function onPlayerStateChange(event) {
  const playBtn = document.getElementById('togglePlay');
  const statusText = document.getElementById('track-status');
  const visualizer = document.querySelector('.visualizer');
  
  if (event.data === YT.PlayerState.PLAYING) {
    isPlaying = true;
    playBtn.innerText = '⏸';
    playBtn.style.paddingLeft = '0';
    statusText.innerText = 'Sedang diputar';
    statusText.style.display = 'none'; // Sembunyikan teks status
    visualizer.classList.add('playing'); // Tampilkan visualizer
    
    // Terapkan kualitas yang dipilih (Penting untuk mode audio hemat kuota)
    const selectedQuality = document.getElementById('qualitySelect').value;
    if (typeof player.setPlaybackQuality === 'function') {
      player.setPlaybackQuality(selectedQuality);
    }

    // Mulai gerakkan progress bar lebih mulus (setiap 0.1 detik)
    updateProgressBar();
    progressInterval = setInterval(updateProgressBar, 100);
  } else if (event.data === YT.PlayerState.PAUSED) {
    isPlaying = false;
    playBtn.innerText = '▶';
    playBtn.style.paddingLeft = '4px';
    statusText.style.display = 'block'; // Tampilkan lagi teks status
    statusText.innerText = 'Dijeda';
    visualizer.classList.remove('playing'); // Sembunyikan visualizer
    
    clearInterval(progressInterval); // Hentikan progress bar
    clearInterval(fadeInterval); // Hentikan fade out jika di-pause
    isFadingOut = false;
    player.setVolume(userVolume); // Kembalikan volume jika di-pause
  } else if (event.data === YT.PlayerState.ENDED) {
    clearInterval(progressInterval);
    clearInterval(fadeInterval);
    isFadingOut = false;
    player.setVolume(userVolume); // Kembalikan volume normal
    if (isRepeat) {
      // Ulangi lagu yang sama
      player.seekTo(0);
      player.playVideo();
    } else if (playNextTrack()) {
      statusText.innerText = 'Memutar dari antrean...';
    } else if (isShuffle) {
      let randomIndex;
      do {
        randomIndex = Math.floor(Math.random() * currentPlaylist.length);
      } while (currentPlaylist.length > 1 && randomIndex === currentIndex);
      statusText.innerText = 'Memutar lagu acak...';
      playTrack(currentPlaylist[randomIndex], randomIndex);
    } else if (currentIndex !== -1 && currentIndex + 1 < currentPlaylist.length) {
      if (isAutoPlayEnabled) {
        // Cek apakah ada lagu selanjutnya di playlist kita
        const nextTrack = currentPlaylist[currentIndex + 1];
        statusText.innerText = 'Memutar lagu selanjutnya...';
        playTrack(nextTrack, currentIndex + 1); // Putar otomatis
      } else {
        // Jika Autoplay dimatikan
        isPlaying = false;
        playBtn.innerText = '▶';
        playBtn.style.paddingLeft = '4px';
        statusText.style.display = 'block';
        statusText.innerText = 'Berhenti (Auto-play nonaktif)';
        visualizer.classList.remove('playing');
      }
    } else {
      isPlaying = false;
      playBtn.innerText = '▶';
      playBtn.style.paddingLeft = '4px';
      statusText.style.display = 'block';
      statusText.innerText = 'Playlist selesai';
      visualizer.classList.remove('playing');
    }
  }
}
