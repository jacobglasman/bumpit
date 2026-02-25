const SESSION_TOKEN_KEY = "bumpit-session-token";
const ACTIVE_TAB_KEY = "bumpit-active-tab";
const VALID_TABS = new Set(["feed", "explore", "people", "profile", "create"]);

const authCard = document.getElementById("authCard");
const appCard = document.getElementById("appCard");
const welcomeText = document.getElementById("welcomeText");
const autoplayHint = document.getElementById("autoplayHint");

const authForm = document.getElementById("authForm");
const displayNameInput = document.getElementById("displayNameInput");
const usernameInput = document.getElementById("usernameInput");
const passwordInput = document.getElementById("passwordInput");
const signInBtn = document.getElementById("signInBtn");
const createAccountBtn = document.getElementById("createAccountBtn");
const authStatus = document.getElementById("authStatus");
const signOutBtn = document.getElementById("signOutBtn");

const feedPanel = document.getElementById("feedPanel");
const explorePanel = document.getElementById("explorePanel");
const peoplePanel = document.getElementById("peoplePanel");
const profilePanel = document.getElementById("profilePanel");
const createPanel = document.getElementById("createPanel");

const postForm = document.getElementById("postForm");
const platformInput = document.getElementById("platformInput");
const songUrlInput = document.getElementById("songUrlInput");
const captionInput = document.getElementById("captionInput");
const postFromAppleMusicBtn = document.getElementById("postFromAppleMusicBtn");
const pickerStatus = document.getElementById("pickerStatus");

const postTemplate = document.getElementById("postTemplate");
const userTemplate = document.getElementById("userTemplate");

const urlParams = new URLSearchParams(window.location.search);
const apiBaseFromQuery = urlParams.get("apiBase") || "";
let apiBase = "";
let lastAuthAction = "login";

const state = {
  sessionToken: localStorage.getItem(SESSION_TOKEN_KEY) || "",
  currentUser: null,
  users: [],
  usersById: new Map(),
  feedPosts: [],
  explorePosts: [],
  profilePosts: [],
  viewedProfileId: null,
  viewedProfile: null,
  activeTab: VALID_TABS.has(localStorage.getItem(ACTIVE_TAB_KEY)) ? localStorage.getItem(ACTIVE_TAB_KEY) : "feed",
  autoplayEnabled: false,
  activeAudio: null,
  observer: null,
  appleTracks: [],
  pendingAppleTrack: null,
  isRefreshing: false,
};

const toastHost = document.createElement("section");
toastHost.id = "toastHost";
document.body.appendChild(toastHost);

const applePickerModal = document.createElement("section");
applePickerModal.className = "modal hidden";
applePickerModal.innerHTML = `
  <div class="modal-backdrop" data-close-picker="1"></div>
  <article class="card-soft modal-card">
    <div class="modal-head">
      <h3>Post from Apple Music</h3>
      <button id="closeApplePickerBtn" class="btn btn-ghost" type="button">Close</button>
    </div>
    <p class="hint">Pick a song, then add a caption.</p>
    <div class="quick-share-actions">
      <input id="appleSearchInput" type="text" placeholder="Search Apple Music" />
      <button id="appleSearchBtn" class="btn btn-primary" type="button">Search</button>
      <button id="appleTopBtn" class="btn btn-ghost" type="button">Top Songs</button>
    </div>
    <p id="applePickerStatus" class="hint">Loading songs...</p>
    <section id="applePickerTracks" class="picker-tracks"></section>
  </article>
`;
document.body.appendChild(applePickerModal);

const appleCaptionModal = document.createElement("section");
appleCaptionModal.className = "modal hidden";
appleCaptionModal.innerHTML = `
  <div class="modal-backdrop" data-close-caption="1"></div>
  <article class="card-soft modal-card">
    <div class="modal-head">
      <h3>Add a Caption</h3>
      <button id="closeAppleCaptionBtn" class="btn btn-ghost" type="button">Close</button>
    </div>
    <p id="appleCaptionMeta" class="hint"></p>
    <label>
      Caption
      <textarea id="appleCaptionInput" maxlength="180" placeholder="Say something about this song"></textarea>
    </label>
    <div class="quick-share-actions">
      <button id="submitAppleCaptionBtn" class="btn btn-primary" type="button">Post Song</button>
    </div>
  </article>
`;
document.body.appendChild(appleCaptionModal);

const closeApplePickerBtn = document.getElementById("closeApplePickerBtn");
const appleSearchInput = document.getElementById("appleSearchInput");
const appleSearchBtn = document.getElementById("appleSearchBtn");
const appleTopBtn = document.getElementById("appleTopBtn");
const applePickerStatus = document.getElementById("applePickerStatus");
const applePickerTracksEl = document.getElementById("applePickerTracks");

const closeAppleCaptionBtn = document.getElementById("closeAppleCaptionBtn");
const submitAppleCaptionBtn = document.getElementById("submitAppleCaptionBtn");
const appleCaptionMeta = document.getElementById("appleCaptionMeta");
const appleCaptionInput = document.getElementById("appleCaptionInput");

function setPickerStatus(message, isError = false) {
  pickerStatus.textContent = message;
  pickerStatus.style.color = isError ? "#b73636" : "";
}

function setAuthStatus(message, isError = false) {
  if (!authStatus) return;
  authStatus.textContent = message;
  authStatus.style.color = isError ? "#b73636" : "";
}

function setApplePickerStatus(message, isError = false) {
  applePickerStatus.textContent = message;
  applePickerStatus.style.color = isError ? "#b73636" : "";
}

function showToast(message, variant = "info") {
  const toast = document.createElement("article");
  toast.className = `toast toast-${variant}`;
  toast.textContent = message;
  toastHost.appendChild(toast);
  requestAnimationFrame(() => toast.classList.add("is-visible"));
  window.setTimeout(() => {
    toast.classList.remove("is-visible");
    window.setTimeout(() => toast.remove(), 220);
  }, 2400);
}

function setBusy(button, busyText = "Working...") {
  if (!button) return () => {};
  const originalText = button.textContent;
  button.disabled = true;
  button.textContent = busyText;
  return () => {
    button.disabled = false;
    button.textContent = originalText;
  };
}

function setPanelsLoading(isLoading) {
  state.isRefreshing = Boolean(isLoading);
  [feedPanel, explorePanel, peoplePanel, profilePanel, createPanel].forEach((panel) => {
    panel.classList.toggle("is-loading", state.isRefreshing);
  });
}

function persistSessionToken(token) {
  state.sessionToken = token || "";
  if (state.sessionToken) localStorage.setItem(SESSION_TOKEN_KEY, state.sessionToken);
  else localStorage.removeItem(SESSION_TOKEN_KEY);
}

function getAuthHeaders() {
  return state.sessionToken ? { Authorization: `Bearer ${state.sessionToken}` } : {};
}

async function api(path, { method = "GET", body = null, auth = true } = {}) {
  const headers = {
    ...(body ? { "Content-Type": "application/json" } : {}),
    ...(auth ? getAuthHeaders() : {}),
  };

  const candidates = [];
  if (apiBaseFromQuery) candidates.push(apiBaseFromQuery);
  if (apiBase) candidates.push(apiBase);
  if (window.location.protocol === "http:" || window.location.protocol === "https:") {
    candidates.push(window.location.origin);
  }
  candidates.push("http://127.0.0.1:4173", "http://localhost:4173", "http://127.0.0.1:8787", "http://localhost:8787");

  const uniqueBases = [...new Set(candidates.filter((entry) => entry && entry !== "null"))];

  async function runFetch(base) {
    const response = await fetch(`${base}${path}`, {
      method,
      headers,
      body: body ? JSON.stringify(body) : undefined,
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(payload.error || `Request failed (${response.status})`);
    return payload;
  }

  let lastError = null;
  for (const base of uniqueBases) {
    try {
      const result = await runFetch(base);
      apiBase = base;
      return result;
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError || new Error("Failed to fetch");
}

function relativeTime(ts) {
  const minutes = Math.floor((Date.now() - Number(ts || 0)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.floor(hours / 24)}d ago`;
}

function escapeHtml(value) {
  return String(value || "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizePlatformFromUrl(url) {
  if (url.includes("spotify.com")) return "spotify";
  if (url.includes("music.apple.com") || url.includes("itunes.apple.com")) return "apple";
  return null;
}

function parseAppleSongId(songUrl) {
  try {
    const parsed = new URL(songUrl);
    return (
      parsed.searchParams.get("i") ||
      parsed.pathname.match(/\/song\/[^/]+\/(\d+)/)?.[1] ||
      parsed.pathname.match(/\/song\/(\d+)/)?.[1] ||
      ""
    );
  } catch {
    return "";
  }
}

async function lookupAppleTrackByUrl(songUrl) {
  const songId = parseAppleSongId(songUrl);
  if (!songId) return null;

  const response = await fetch(`https://itunes.apple.com/lookup?id=${encodeURIComponent(songId)}&entity=song`);
  if (!response.ok) return null;

  const payload = await response.json();
  const row = (payload.results || []).find((entry) => entry.wrapperType === "track") || payload.results?.[0];
  if (!row) return null;

  return {
    songUrl: row.trackViewUrl || songUrl,
    songTitle: row.trackName || "Apple Music song",
    artist: row.artistName || "Unknown Artist",
    previewUrl: row.previewUrl || "",
  };
}

async function searchAppleTracks(term) {
  const response = await fetch(
    `https://itunes.apple.com/search?media=music&entity=song&limit=30&term=${encodeURIComponent(term)}`,
  );
  if (!response.ok) throw new Error("Apple Music search failed.");
  const payload = await response.json();

  return (payload.results || [])
    .map((row) => ({
      title: row.trackName,
      artist: row.artistName,
      url: row.trackViewUrl || row.collectionViewUrl,
      previewUrl: row.previewUrl || "",
    }))
    .filter((row) => row.title && row.artist && row.url);
}

function teardownObserver() {
  if (state.observer) {
    state.observer.disconnect();
    state.observer = null;
  }
}

function pauseAllAudio(except = null) {
  document.querySelectorAll("audio.song-preview").forEach((audio) => {
    if (audio !== except) audio.pause();
  });
}

function setupScrollAutoplay() {
  teardownObserver();

  state.observer = new IntersectionObserver(
    (entries) => {
      if (!state.autoplayEnabled) return;
      const top = entries.filter((entry) => entry.isIntersecting).sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
      if (!top) return;

      const audio = top.target.querySelector("audio.song-preview");
      if (!audio || !audio.src) return;

      pauseAllAudio(audio);
      audio
        .play()
        .then(() => {
          state.activeAudio = audio;
        })
        .catch(() => {
          state.autoplayEnabled = false;
          autoplayHint.classList.remove("hidden");
        });
    },
    { threshold: [0.6], rootMargin: "0px 0px -12% 0px" },
  );

  document.querySelectorAll(".post").forEach((post) => state.observer.observe(post));
}

async function loadCoreData() {
  const [usersPayload, feedPayload, explorePayload] = await Promise.all([
    api("/api/users"),
    api("/api/posts?scope=feed"),
    api("/api/posts?scope=explore"),
  ]);

  state.users = usersPayload.users || [];
  state.usersById = new Map(state.users.map((user) => [user.id, user]));
  state.feedPosts = feedPayload.posts || [];
  state.explorePosts = explorePayload.posts || [];
}

async function loadViewedProfile() {
  const targetId = state.viewedProfileId || state.currentUser?.id;
  if (!targetId) return;

  const [profilePayload, postsPayload] = await Promise.all([
    api(`/api/users/${encodeURIComponent(targetId)}`),
    api(`/api/posts?scope=user&userId=${encodeURIComponent(targetId)}`),
  ]);

  state.viewedProfile = profilePayload.user || null;
  state.profilePosts = postsPayload.posts || [];
}

function setActiveTab(tab) {
  state.activeTab = VALID_TABS.has(tab) ? tab : "feed";
  localStorage.setItem(ACTIVE_TAB_KEY, state.activeTab);
  document.querySelectorAll(".tab").forEach((button) => {
    button.classList.toggle("is-active", button.dataset.tab === state.activeTab);
  });

  feedPanel.classList.toggle("hidden", state.activeTab !== "feed");
  explorePanel.classList.toggle("hidden", state.activeTab !== "explore");
  peoplePanel.classList.toggle("hidden", state.activeTab !== "people");
  profilePanel.classList.toggle("hidden", state.activeTab !== "profile");
  createPanel.classList.toggle("hidden", state.activeTab !== "create");

  if (state.activeTab !== "feed" && state.activeAudio) {
    state.activeAudio.pause();
    state.activeAudio = null;
  }
}

function renderPost(panel, post) {
  const node = postTemplate.content.firstElementChild.cloneNode(true);

  const authorBtn = node.querySelector(".author-link");
  authorBtn.textContent = `${post.user.displayName} @${post.user.username}`;
  authorBtn.addEventListener("click", async () => {
    state.viewedProfileId = post.user.id;
    setActiveTab("profile");
    await refreshAndRender();
  });

  const avatar = node.querySelector(".avatar-sm");
  avatar.src = post.user.avatarUrl;
  avatar.alt = `${post.user.displayName} profile picture`;

  node.querySelector(".meta").textContent = relativeTime(post.createdAt);
  node.querySelector(".platform").textContent = post.platform === "spotify" ? "Spotify" : "Apple Music";

  const link = node.querySelector(".song-link");
  link.href = post.songUrl;
  link.textContent = `${post.songTitle} - ${post.artist}`;

  const caption = node.querySelector(".caption");
  caption.textContent = post.caption || "";
  if (!post.caption) caption.classList.add("hidden");

  const bumpBtn = node.querySelector(".btn-bump");
  const bumpCount = node.querySelector(".bump-count");
  const postActions = node.querySelector(".post-actions");

  bumpBtn.textContent = post.bumpedByViewer ? "Bumped It" : "Bump";
  bumpBtn.classList.toggle("is-bumped", Boolean(post.bumpedByViewer));
  bumpCount.textContent = `${post.bumpCount} ${post.bumpCount === 1 ? "Bump" : "Bumps"}`;

  bumpBtn.addEventListener("click", async () => {
    const clearBusy = setBusy(bumpBtn, "...");
    try {
      await api(`/api/posts/${encodeURIComponent(post.id)}/bump`, { method: "POST" });
      await refreshAndRender();
      showToast(post.bumpedByViewer ? "Removed bump." : "Bumped It.", "success");
    } catch (error) {
      setPickerStatus(error.message, true);
      showToast(String(error?.message || "Could not bump post."), "error");
    } finally {
      clearBusy();
    }
  });

  const copyBtn = document.createElement("button");
  copyBtn.type = "button";
  copyBtn.className = "btn btn-ghost";
  copyBtn.textContent = "Copy Link";
  copyBtn.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(post.songUrl);
      showToast("Song link copied.", "success");
    } catch {
      showToast("Could not copy link.", "error");
    }
  });
  postActions.appendChild(copyBtn);

  if (post.userId === state.currentUser?.id) {
    const deleteBtn = document.createElement("button");
    deleteBtn.type = "button";
    deleteBtn.className = "btn btn-ghost";
    deleteBtn.textContent = "Delete";
    deleteBtn.addEventListener("click", async () => {
      if (!window.confirm("Delete this post?")) return;
      const clearBusy = setBusy(deleteBtn, "Deleting...");
      try {
        await api(`/api/posts/${encodeURIComponent(post.id)}`, { method: "DELETE" });
        await refreshAndRender();
        showToast("Post deleted.", "success");
      } catch (error) {
        setPickerStatus(error.message, true);
        showToast(String(error?.message || "Could not delete post."), "error");
      } finally {
        clearBusy();
      }
    });
    postActions.appendChild(deleteBtn);
  }

  const audio = node.querySelector(".song-preview");
  const previewNote = node.querySelector(".preview-note");

  if (post.previewUrl) {
    audio.src = post.previewUrl;
    audio.controls = true;
    audio.preload = "none";
    audio.addEventListener("play", () => {
      pauseAllAudio(audio);
      state.activeAudio = audio;
    });
  } else {
    audio.classList.add("hidden");
    previewNote.classList.remove("hidden");
    previewNote.textContent =
      post.platform === "spotify"
        ? "Spotify previews are limited. Open the song link to listen."
        : "No preview available for this song.";
  }

  panel.appendChild(node);
}

function renderFeed() {
  feedPanel.innerHTML = "";
  if (!state.feedPosts.length) {
    const empty = document.createElement("article");
    empty.className = "card-soft";
    empty.innerHTML =
      '<p>No posts yet from people you follow.</p><div class="quick-share-actions"><button class="btn btn-primary" type="button">Find People</button><button class="btn btn-ghost" type="button">Create Post</button></div>';
    const [findPeopleBtn, createPostBtn] = empty.querySelectorAll("button");
    findPeopleBtn.addEventListener("click", () => setActiveTab("people"));
    createPostBtn.addEventListener("click", () => setActiveTab("create"));
    feedPanel.appendChild(empty);
    return;
  }
  state.feedPosts.forEach((post) => renderPost(feedPanel, post));
}

function renderExplore() {
  explorePanel.innerHTML = "";
  if (!state.explorePosts.length) {
    const empty = document.createElement("article");
    empty.className = "card-soft";
    empty.innerHTML = '<p>No songs posted yet.</p><button class="btn btn-primary" type="button">Create First Post</button>';
    empty.querySelector("button").addEventListener("click", () => setActiveTab("create"));
    explorePanel.appendChild(empty);
    return;
  }
  state.explorePosts.forEach((post) => renderPost(explorePanel, post));
}

function renderPeople() {
  peoplePanel.innerHTML = "";

  const meCard = document.createElement("article");
  meCard.className = "card-soft";
  meCard.innerHTML = `<div class="post-actions"><span>See everyone on BumpIt</span><button class="btn btn-ghost" type="button">View My Profile</button></div>`;
  meCard.querySelector("button").addEventListener("click", async () => {
    state.viewedProfileId = state.currentUser.id;
    setActiveTab("profile");
    await refreshAndRender();
  });
  peoplePanel.appendChild(meCard);

  state.users
    .filter((user) => user.id !== state.currentUser.id)
    .forEach((user) => {
      const node = userTemplate.content.firstElementChild.cloneNode(true);
      node.querySelector(".author").textContent = `${user.displayName} @${user.username}`;

      const avatar = node.querySelector(".avatar-sm");
      avatar.src = user.avatarUrl;
      avatar.alt = `${user.displayName} profile picture`;

      node.querySelector(".meta").textContent = `${user.followerCount} follower${user.followerCount === 1 ? "" : "s"}`;

      node.querySelector(".view-profile").addEventListener("click", async () => {
        state.viewedProfileId = user.id;
        setActiveTab("profile");
        await refreshAndRender();
      });

      const followBtn = node.querySelector(".follow-toggle");
      followBtn.textContent = user.isFollowing ? "Unfollow" : "Follow";
      followBtn.addEventListener("click", async () => {
        const clearBusy = setBusy(followBtn, "...");
        try {
          await api(`/api/users/${encodeURIComponent(user.id)}/follow`, { method: "POST" });
          await refreshAndRender();
          showToast(user.isFollowing ? `Unfollowed @${user.username}` : `Following @${user.username}`, "success");
        } catch (error) {
          setPickerStatus(error.message, true);
          showToast(String(error?.message || "Could not update follow status."), "error");
        } finally {
          clearBusy();
        }
      });

      peoplePanel.appendChild(node);
    });
}

function renderProfile() {
  const user = state.viewedProfile || state.currentUser;
  if (!user) return;

  const isSelf = user.id === state.currentUser.id;
  profilePanel.innerHTML = "";

  const card = document.createElement("article");
  card.className = "card-soft profile-card";
  card.innerHTML = `
    <div class="profile-header">
      <div class="author-wrap">
        <img class="avatar-lg" src="${user.avatarUrl}" alt="${user.displayName} profile picture" />
        <div>
          <h2 class="profile-name">${user.displayName}</h2>
          <p class="muted">@${user.username}</p>
        </div>
      </div>
      ${isSelf ? '<span class="pill">Your Profile</span>' : '<span class="pill">Creator</span>'}
    </div>
    <p>${user.bio || "No bio yet."}</p>
    <p><strong>Genre Focus:</strong> ${user.genreFocus || "Open format"}</p>
    <div class="profile-stats">
      <span class="stat-pill">${user.postCount || 0} posts</span>
      <span class="stat-pill">${user.followerCount || 0} followers</span>
      <span class="stat-pill">${user.followingCount || 0} following</span>
    </div>
  `;
  profilePanel.appendChild(card);

  if (!isSelf) {
    const followCard = document.createElement("article");
    followCard.className = "card-soft";
    followCard.innerHTML = `<button class="btn btn-primary" type="button">${user.isFollowing ? "Unfollow" : "Follow"}</button>`;
    const profileFollowBtn = followCard.querySelector("button");
    profileFollowBtn.addEventListener("click", async () => {
      const clearBusy = setBusy(profileFollowBtn, "...");
      try {
        await api(`/api/users/${encodeURIComponent(user.id)}/follow`, { method: "POST" });
        await refreshAndRender();
        showToast(user.isFollowing ? `Unfollowed @${user.username}` : `Following @${user.username}`, "success");
      } catch (error) {
        showToast(String(error?.message || "Could not update follow status."), "error");
      } finally {
        clearBusy();
      }
    });
    profilePanel.appendChild(followCard);
  } else {
    const editCard = document.createElement("article");
    editCard.className = "card-soft";
    editCard.innerHTML = `
    <h3>Edit Profile</h3>
    <form id="profileForm" class="stack">
      <label>
        Choose from Photo Library
        <input id="profilePhotoFile" type="file" accept="image/*" />
      </label>
      <img id="profilePhotoPreview" class="avatar-lg" src="${escapeHtml(state.currentUser.avatarUrl)}" alt="Selected profile picture preview" />
      <label>Profile Picture URL<input name="avatarUrl" type="url" value="${escapeHtml(state.currentUser.avatarUrl)}" /></label>
      <label>Display Name<input name="displayName" maxlength="40" value="${escapeHtml(state.currentUser.displayName)}" /></label>
      <label>Bio<textarea name="bio" maxlength="200">${escapeHtml(state.currentUser.bio || "")}</textarea></label>
      <label>Genre Focus<input name="genreFocus" maxlength="60" value="${escapeHtml(state.currentUser.genreFocus || "")}" /></label>
      <button class="btn btn-primary" type="submit">Save Profile</button>
    </form>
    <p id="profileStatus" class="hint"></p>
  `;

    let selectedPhotoDataUrl = "";
    const profileForm = editCard.querySelector("#profileForm");
    const photoInput = editCard.querySelector("#profilePhotoFile");
    const photoPreview = editCard.querySelector("#profilePhotoPreview");
    const profileStatus = editCard.querySelector("#profileStatus");
    const saveBtn = profileForm.querySelector('button[type="submit"]');

    function setProfileStatus(message, isError = false) {
      profileStatus.textContent = message;
      profileStatus.style.color = isError ? "#b73636" : "";
    }

    photoInput.addEventListener("change", () => {
      const file = photoInput.files?.[0];
      if (!file || !file.type.startsWith("image/")) return;
      if (file.size > 8 * 1024 * 1024) {
        setProfileStatus("Image too large. Use an image under 8MB.", true);
        photoInput.value = "";
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        selectedPhotoDataUrl = String(reader.result || "");
        if (selectedPhotoDataUrl) photoPreview.src = selectedPhotoDataUrl;
      };
      reader.readAsDataURL(file);
    });

    profileForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(profileForm);
      saveBtn.disabled = true;
      setProfileStatus("Saving profile...");
      try {
        await api("/api/profile", {
          method: "PATCH",
          body: {
            displayName: String(data.get("displayName") || "").trim(),
            avatarUrl: selectedPhotoDataUrl || String(data.get("avatarUrl") || "").trim(),
            bio: String(data.get("bio") || "").trim(),
            genreFocus: String(data.get("genreFocus") || "").trim(),
          },
        });
        setProfileStatus("Profile saved.");
        showToast("Profile updated.", "success");
        await refreshAndRender();
      } catch (error) {
        setProfileStatus(String(error?.message || "Could not save profile."), true);
        showToast(String(error?.message || "Could not save profile."), "error");
      } finally {
        saveBtn.disabled = false;
      }
    });

    profilePanel.appendChild(editCard);
  }

  const postsCard = document.createElement("article");
  postsCard.className = "card-soft";
  postsCard.innerHTML = `<h3>${isSelf ? "Your Posts" : "Posts"}</h3><section id="profilePostsList" class="panel"></section>`;
  profilePanel.appendChild(postsCard);

  const list = postsCard.querySelector("#profilePostsList");
  if (!state.profilePosts.length) {
    list.innerHTML = '<article class="card-soft">No posts yet.</article>';
  } else {
    state.profilePosts.forEach((post) => renderPost(list, post));
  }
}

function renderUI() {
  if (!state.currentUser) {
    authCard.classList.remove("hidden");
    appCard.classList.add("hidden");
    return;
  }

  authCard.classList.add("hidden");
  appCard.classList.remove("hidden");
  setAuthStatus("");
  welcomeText.textContent = `${state.currentUser.displayName} @${state.currentUser.username}`;

  renderFeed();
  renderExplore();
  renderPeople();
  renderProfile();
  setActiveTab(state.activeTab);
  setupScrollAutoplay();
}

async function refreshAndRender() {
  if (!state.currentUser) return;
  setPanelsLoading(true);
  try {
    await loadCoreData();
    await loadViewedProfile();
    const freshCurrent = state.usersById.get(state.currentUser.id);
    if (freshCurrent) state.currentUser = { ...state.currentUser, ...freshCurrent };
    renderUI();
  } catch (error) {
    setPickerStatus(error.message || "Could not refresh data.", true);
    showToast(String(error?.message || "Could not refresh data."), "error");
  } finally {
    setPanelsLoading(false);
  }
}

async function tryRestoreSession() {
  if (!state.sessionToken) return;

  try {
    const me = await api("/api/session/me");
    state.currentUser = me.user;
    state.viewedProfileId = me.user.id;
    await refreshAndRender();
  } catch {
    persistSessionToken("");
    state.currentUser = null;
    renderUI();
  }
}

function renderAppleTracks() {
  applePickerTracksEl.innerHTML = "";

  if (!state.appleTracks.length) {
    applePickerTracksEl.innerHTML = '<article class="card-soft">No songs found.</article>';
    return;
  }

  state.appleTracks.forEach((track) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "track-pick";
    btn.innerHTML = `<div class="track-pick-title">${track.title}</div><div class="track-pick-meta">${track.artist}</div>`;
    btn.addEventListener("click", () => {
      state.pendingAppleTrack = track;
      appleCaptionMeta.textContent = `${track.title} - ${track.artist}`;
      appleCaptionInput.value = captionInput.value.trim();
      applePickerModal.classList.add("hidden");
      appleCaptionModal.classList.remove("hidden");
      appleCaptionInput.focus();
    });
    applePickerTracksEl.appendChild(btn);
  });
}

async function loadAppleTopTracks() {
  setApplePickerStatus("Loading songs...");
  try {
    state.appleTracks = await searchAppleTracks("top songs");
    renderAppleTracks();
    setApplePickerStatus("Pick a song, then add a caption.");
  } catch (error) {
    setApplePickerStatus(error.message || "Could not load songs.", true);
  }
}

async function runAppleSearch() {
  const term = appleSearchInput.value.trim();
  if (!term) {
    setApplePickerStatus("Type an artist or song first.", true);
    return;
  }

  setApplePickerStatus("Searching Apple Music...");
  try {
    state.appleTracks = await searchAppleTracks(term);
    renderAppleTracks();
    setApplePickerStatus("Pick a song, then add a caption.");
  } catch (error) {
    setApplePickerStatus(error.message || "Search failed.", true);
  }
}

authForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const action = event.submitter?.value || lastAuthAction || "login";
  const username = usernameInput.value.trim();
  const password = passwordInput.value;
  const displayName = displayNameInput.value.trim();
  const resetSignInBusy = setBusy(signInBtn, "Working...");
  const resetCreateBusy = setBusy(createAccountBtn, "Working...");
  setAuthStatus(action === "register" ? "Creating account..." : "Signing in...");

  try {
    const payload =
      action === "register"
        ? await api("/api/auth/register", {
            method: "POST",
            auth: false,
            body: {
              username,
              password,
              displayName: displayName || username,
            },
          })
        : await api("/api/auth/login", {
            method: "POST",
            auth: false,
            body: { username, password },
          });

    persistSessionToken(payload.sessionToken);
    state.currentUser = payload.user;
    state.viewedProfileId = payload.user.id;
    authForm.reset();
    setAuthStatus("Signed in.");
    setPickerStatus("Signed in.");
    showToast(`Welcome, ${payload.user.displayName}.`, "success");
    await refreshAndRender();
  } catch (error) {
    const message = String(error?.message || "Sign in failed.");
    const friendly =
      message.toLowerCase().includes("failed to fetch")
        ? "Cannot reach BumpIt backend. Start the server and refresh."
        : message;
    setAuthStatus(friendly, true);
    setPickerStatus(friendly, true);
    showToast(friendly, "error");
  } finally {
    resetSignInBusy();
    resetCreateBusy();
  }
});

signInBtn?.addEventListener("click", () => {
  lastAuthAction = "login";
});

createAccountBtn?.addEventListener("click", () => {
  lastAuthAction = "register";
});

signOutBtn.addEventListener("click", async () => {
  const clearBusy = setBusy(signOutBtn, "Signing out...");
  try {
    if (state.sessionToken) {
      await api("/api/session/logout", { method: "POST" });
    }
  } catch {
    // ignore logout API errors during local sign-out
  }

  persistSessionToken("");
  state.currentUser = null;
  state.viewedProfile = null;
  state.viewedProfileId = null;
  state.feedPosts = [];
  state.explorePosts = [];
  state.profilePosts = [];
  renderUI();
  showToast("Signed out.", "info");
  clearBusy();
});

postForm.addEventListener("submit", async (event) => {
  event.preventDefault();

  const songUrl = songUrlInput.value.trim();
  const manualPlatform = platformInput.value;
  const detectedPlatform = normalizePlatformFromUrl(songUrl);

  if (!songUrl) {
    setPickerStatus("Paste a song link first.", true);
    return;
  }

  const submitBtn = postForm.querySelector('button[type="submit"]');
  const clearBusy = setBusy(submitBtn, "Posting...");

  try {
    let postBody = {
      platform: detectedPlatform || manualPlatform,
      songUrl,
      songTitle: songUrl,
      artist: "Unknown Artist",
      previewUrl: "",
      caption: captionInput.value.trim(),
    };

    if ((detectedPlatform === "apple" || manualPlatform === "apple") && songUrl.includes("music.apple.com")) {
      const apple = await lookupAppleTrackByUrl(songUrl);
      if (apple) {
        postBody = {
          ...postBody,
          platform: "apple",
          ...apple,
          caption: captionInput.value.trim(),
        };
      }
    }

    await api("/api/posts", { method: "POST", body: postBody });
    postForm.reset();
    setPickerStatus("Song posted.");
    state.activeTab = "feed";
    await refreshAndRender();
    showToast("Song posted to your feed.", "success");
  } catch (error) {
    setPickerStatus(error.message, true);
    showToast(String(error?.message || "Could not post song."), "error");
  } finally {
    clearBusy();
  }
});

postFromAppleMusicBtn.addEventListener("click", () => {
  applePickerModal.classList.remove("hidden");
  setPickerStatus("Pick a song, then add your caption.");
  if (!state.appleTracks.length) loadAppleTopTracks();
});

closeApplePickerBtn.addEventListener("click", () => {
  applePickerModal.classList.add("hidden");
});

applePickerModal.addEventListener("click", (event) => {
  if (event.target?.dataset?.closePicker === "1") {
    applePickerModal.classList.add("hidden");
  }
});

appleSearchBtn.addEventListener("click", () => runAppleSearch());
appleTopBtn.addEventListener("click", () => loadAppleTopTracks());
songUrlInput.addEventListener("input", () => {
  const detected = normalizePlatformFromUrl(songUrlInput.value.trim());
  if (detected) {
    platformInput.value = detected;
  }
});
appleSearchInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    runAppleSearch();
  }
});

closeAppleCaptionBtn.addEventListener("click", () => {
  appleCaptionModal.classList.add("hidden");
});

appleCaptionModal.addEventListener("click", (event) => {
  if (event.target?.dataset?.closeCaption === "1") {
    appleCaptionModal.classList.add("hidden");
  }
});

submitAppleCaptionBtn.addEventListener("click", async () => {
  if (!state.pendingAppleTrack) return;
  const clearBusy = setBusy(submitAppleCaptionBtn, "Posting...");

  try {
    await api("/api/posts", {
      method: "POST",
      body: {
        platform: "apple",
        songUrl: state.pendingAppleTrack.url,
        songTitle: state.pendingAppleTrack.title,
        artist: state.pendingAppleTrack.artist,
        previewUrl: state.pendingAppleTrack.previewUrl || "",
        caption: appleCaptionInput.value.trim(),
      },
    });

    appleCaptionModal.classList.add("hidden");
    state.pendingAppleTrack = null;
    captionInput.value = appleCaptionInput.value.trim();
    setPickerStatus("Song posted.");
    state.activeTab = "feed";
    await refreshAndRender();
    showToast("Song posted to your feed.", "success");
  } catch (error) {
    setPickerStatus(error.message || "Could not post song.", true);
    showToast(String(error?.message || "Could not post song."), "error");
  } finally {
    clearBusy();
  }
});

document.querySelectorAll(".tab").forEach((tabButton) => {
  tabButton.addEventListener("click", async () => {
    state.activeTab = tabButton.dataset.tab;
    if (state.activeTab === "profile" && !state.viewedProfileId && state.currentUser) {
      state.viewedProfileId = state.currentUser.id;
    }
    await refreshAndRender();
  });
});

document.addEventListener(
  "pointerdown",
  () => {
    if (!state.autoplayEnabled) {
      state.autoplayEnabled = true;
      autoplayHint.classList.add("hidden");
    }
  },
  { once: true },
);

window.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    applePickerModal.classList.add("hidden");
    appleCaptionModal.classList.add("hidden");
  }
});

window.addEventListener("beforeunload", () => {
  teardownObserver();
});

renderUI();
tryRestoreSession();
