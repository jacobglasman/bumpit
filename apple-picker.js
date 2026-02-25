const params = new URLSearchParams(window.location.search);
const API_BASE = params.get("apiBase") || "http://localhost:8787";
const FALLBACK_ONLY = params.get("fallback") === "1";
const STORAGE_KEY = "bumpit-v1";

const connectBtn = document.getElementById("connectBtn");
const recentBtn = document.getElementById("recentBtn");
const searchBtn = document.getElementById("searchBtn");
const searchInput = document.getElementById("searchInput");
const statusEl = document.getElementById("status");
const tracksEl = document.getElementById("tracks");

let musicKitLoader = null;
let appleAuth = { userToken: null, storefront: "us" };

function setStatus(msg, isError = false) {
  statusEl.textContent = msg;
  statusEl.style.color = isError ? "#b73636" : "#26613f";
}

function getSessionToken() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  const state = JSON.parse(raw);
  const userId = state.currentUserId;
  if (!userId) return null;
  return state.serverSessions?.[userId] || null;
}

async function api(path, options = {}) {
  if (FALLBACK_ONLY) {
    throw new Error("Backend mode disabled in fallback picker.");
  }
  const token = getSessionToken();
  if (!token) throw new Error("You need to sign in to BumpIt first.");

  const headers = new Headers(options.headers || {});
  headers.set("Authorization", `Bearer ${token}`);
  if (options.body && !headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json");
  }

  const response = await fetch(`${API_BASE}${path}`, { ...options, headers });
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(payload.error || `Request failed: ${response.status}`);
  return payload;
}

async function searchITunes(term) {
  const response = await fetch(
    `https://itunes.apple.com/search?media=music&entity=song&limit=30&term=${encodeURIComponent(term)}`,
  );
  const payload = await response.json();
  return (payload.results || [])
    .map((item) => ({
      title: item.trackName,
      artist: item.artistName,
      url: item.trackViewUrl || item.collectionViewUrl,
    }))
    .filter((track) => track.title && track.artist && track.url);
}

function loadMusicKitScript() {
  if (window.MusicKit) return Promise.resolve();
  if (musicKitLoader) return musicKitLoader;

  musicKitLoader = new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://js-cdn.music.apple.com/musickit/v3/musickit.js";
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => reject(new Error("Could not load MusicKit."));
    document.head.appendChild(script);
  });

  return musicKitLoader;
}

function getMusicKitInstanceSafe() {
  try {
    return window.MusicKit.getInstance();
  } catch {
    return null;
  }
}

function renderTracks(tracks) {
  tracksEl.innerHTML = "";
  if (!tracks.length) {
    tracksEl.innerHTML = "<p>No songs found.</p>";
    return;
  }

  tracks.forEach((track) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "track";
    btn.innerHTML = `<div class=\"title\">${track.title}</div><div class=\"meta\">${track.artist}</div>`;
    btn.addEventListener("click", () => {
      if (window.opener) {
        const targetOrigin = window.location.origin === "null" ? "*" : window.location.origin;
        window.opener.postMessage(
          {
            type: "bumpit-apple-pick",
            songUrl: track.url,
            title: track.title,
            artist: track.artist,
          },
          targetOrigin,
        );
      }
      window.close();
    });
    tracksEl.appendChild(btn);
  });
}

async function connectApple() {
  if (FALLBACK_ONLY) {
    setStatus("Using quick mode. Search below and click any song to post.");
    return;
  }

  setStatus("Connecting Apple Music...");
  try {
    await loadMusicKitScript();
    const config = await api("/api/apple/config");

    if (!getMusicKitInstanceSafe()) {
      window.MusicKit.configure({
        developerToken: config.developerToken,
        app: { name: "BumpIt", build: "1.0.0" },
        storefront: config.storefront || "us",
      });
    }

    const music = getMusicKitInstanceSafe();
    if (!music) throw new Error("Apple Music init failed.");

    const token = music.isAuthorized ? music.musicUserToken : await music.authorize();
    appleAuth = { userToken: token, storefront: music.storefrontId || "us" };

    await api("/api/apple/token", {
      method: "POST",
      body: JSON.stringify(appleAuth),
    });

    setStatus("Connected. Choose a song.");
  } catch (error) {
    setStatus(error.message || "Apple connect failed.", true);
  }
}

async function loadRecent() {
  if (FALLBACK_ONLY) {
    setStatus("Loading popular songs...");
    try {
      const tracks = await searchITunes("today top songs");
      renderTracks(tracks);
      setStatus("Click a song to post.");
    } catch (error) {
      setStatus(error.message || "Could not load songs.", true);
    }
    return;
  }

  setStatus("Loading recent songs...");
  try {
    const payload = await api("/api/apple/tracks/recent");
    renderTracks(payload.tracks || []);
    setStatus("Click a song to post.");
  } catch (error) {
    setStatus(error.message || "Could not load recent songs.", true);
  }
}

async function searchSongs() {
  const term = searchInput.value.trim();
  if (!term) {
    setStatus("Type a song or artist first.", true);
    return;
  }

  setStatus("Searching Apple Music...");
  try {
    if (FALLBACK_ONLY) {
      const tracks = await searchITunes(term);
      renderTracks(tracks);
      setStatus("Click a song to post.");
      return;
    }

    const payload = await api("/api/apple/tracks/search", {
      method: "POST",
      body: JSON.stringify({ term }),
    });
    renderTracks(payload.tracks || []);
    setStatus("Click a song to post.");
  } catch (error) {
    setStatus(error.message || "Apple search failed.", true);
  }
}

connectBtn.addEventListener("click", () => connectApple());
recentBtn.addEventListener("click", () => loadRecent());
searchBtn.addEventListener("click", () => searchSongs());
searchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    searchSongs();
  }
});

setStatus(FALLBACK_ONLY ? "Search and click a song to post instantly." : "Connect Apple Music, then click a song to post.");
