import crypto from "node:crypto";
import path from "node:path";
import express from "express";
import cors from "cors";
import dotenv from "dotenv";
import Database from "better-sqlite3";

dotenv.config();

const app = express();
const port = Number(process.env.PORT || 8787);
const frontendOrigin = process.env.FRONTEND_ORIGIN || "http://localhost:4173";

const spotifyClientId = process.env.SPOTIFY_CLIENT_ID || "";
const spotifyClientSecret = process.env.SPOTIFY_CLIENT_SECRET || "";
const spotifyRedirectUri = process.env.SPOTIFY_REDIRECT_URI || `http://localhost:${port}/api/auth/spotify/callback`;

const appleDeveloperToken = process.env.APPLE_MUSIC_DEVELOPER_TOKEN || "";
const appleStorefront = process.env.APPLE_MUSIC_STOREFRONT || "us";
const sessionTtlDays = Number(process.env.SESSION_TTL_DAYS || 30);
const encryptionSecret = process.env.TOKEN_ENCRYPTION_KEY || "";
const dbPath = path.resolve(process.cwd(), process.env.DB_PATH || "data/bumpit.db");

const db = new Database(dbPath);
db.pragma("journal_mode = WAL");
db.exec(`
CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  external_user_id TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL,
  display_name TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS posts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  platform TEXT NOT NULL,
  song_url TEXT NOT NULL,
  song_title TEXT NOT NULL,
  artist TEXT NOT NULL,
  preview_url TEXT,
  caption TEXT,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS bumps (
  post_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (post_id, user_id),
  FOREIGN KEY (post_id) REFERENCES posts(id),
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS follows (
  follower_id TEXT NOT NULL,
  followee_id TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (follower_id, followee_id),
  FOREIGN KEY (follower_id) REFERENCES users(id),
  FOREIGN KEY (followee_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS oauth_states (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  origin TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS spotify_tokens (
  user_id TEXT PRIMARY KEY,
  access_token_enc TEXT NOT NULL,
  refresh_token_enc TEXT,
  expires_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE TABLE IF NOT EXISTS apple_tokens (
  user_id TEXT PRIMARY KEY,
  music_user_token_enc TEXT NOT NULL,
  storefront TEXT NOT NULL,
  updated_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id)
);
CREATE INDEX IF NOT EXISTS idx_sessions_token_hash ON sessions(token_hash);
CREATE INDEX IF NOT EXISTS idx_oauth_states_expires_at ON oauth_states(expires_at);
CREATE INDEX IF NOT EXISTS idx_posts_created_at ON posts(created_at DESC);
CREATE INDEX IF NOT EXISTS idx_posts_user_id ON posts(user_id);
CREATE INDEX IF NOT EXISTS idx_follows_follower ON follows(follower_id);
CREATE INDEX IF NOT EXISTS idx_follows_followee ON follows(followee_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_username_ci ON users(lower(username));
`);

function ensureUsersColumn(columnName, columnDef) {
  const columns = db.prepare("PRAGMA table_info(users)").all();
  if (columns.some((column) => column.name === columnName)) return;
  db.exec(`ALTER TABLE users ADD COLUMN ${columnName} ${columnDef}`);
}

ensureUsersColumn("avatar_url", "TEXT");
ensureUsersColumn("bio", "TEXT");
ensureUsersColumn("genre_focus", "TEXT");
ensureUsersColumn("password_hash", "TEXT");

const upsertUserStmt = db.prepare(`
INSERT INTO users (id, external_user_id, username, display_name, created_at, updated_at)
VALUES (@id, @externalUserId, @username, @displayName, @now, @now)
ON CONFLICT(external_user_id)
DO UPDATE SET username=excluded.username, display_name=excluded.display_name, updated_at=excluded.updated_at
`);
const getUserByExternalStmt = db.prepare("SELECT * FROM users WHERE external_user_id = ?");
const getUserByIdStmt = db.prepare("SELECT * FROM users WHERE id = ?");
const getUserByUsernameStmt = db.prepare("SELECT * FROM users WHERE lower(username) = lower(?)");
const insertLocalUserStmt = db.prepare(`
INSERT INTO users (
  id, external_user_id, username, display_name, avatar_url, bio, genre_focus, password_hash, created_at, updated_at
) VALUES (
  @id, @externalUserId, @username, @displayName, @avatarUrl, @bio, @genreFocus, @passwordHash, @now, @now
)
`);
const updateProfileStmt = db.prepare(`
UPDATE users
SET display_name = @displayName,
    avatar_url = @avatarUrl,
    bio = @bio,
    genre_focus = @genreFocus,
    updated_at = @now
WHERE id = @id
`);

const listUsersForViewerStmt = db.prepare(`
SELECT
  u.id,
  u.username,
  u.display_name,
  u.avatar_url,
  u.bio,
  u.genre_focus,
  (SELECT COUNT(*) FROM follows f WHERE f.followee_id = u.id) AS follower_count,
  (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
  EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = @viewerId AND f.followee_id = u.id) AS is_following
FROM users u
ORDER BY u.display_name COLLATE NOCASE ASC
`);
const getUserSummaryStmt = db.prepare(`
SELECT
  u.id,
  u.username,
  u.display_name,
  u.avatar_url,
  u.bio,
  u.genre_focus,
  (SELECT COUNT(*) FROM follows f WHERE f.followee_id = u.id) AS follower_count,
  (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
  (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id) AS post_count,
  EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = @viewerId AND f.followee_id = u.id) AS is_following
FROM users u
WHERE u.id = @targetId
`);

const followExistsStmt = db.prepare("SELECT 1 FROM follows WHERE follower_id = ? AND followee_id = ?");
const insertFollowStmt = db.prepare("INSERT INTO follows (follower_id, followee_id, created_at) VALUES (?, ?, ?)");
const deleteFollowStmt = db.prepare("DELETE FROM follows WHERE follower_id = ? AND followee_id = ?");

const insertPostStmt = db.prepare(`
INSERT INTO posts (id, user_id, platform, song_url, song_title, artist, preview_url, caption, created_at)
VALUES (@id, @userId, @platform, @songUrl, @songTitle, @artist, @previewUrl, @caption, @createdAt)
`);
const deletePostStmt = db.prepare("DELETE FROM posts WHERE id = ? AND user_id = ?");
const deleteBumpsForPostStmt = db.prepare("DELETE FROM bumps WHERE post_id = ?");
const getPostOwnerStmt = db.prepare("SELECT user_id FROM posts WHERE id = ?");
const listPostsStmt = db.prepare(`
SELECT
  p.id,
  p.user_id,
  p.platform,
  p.song_url,
  p.song_title,
  p.artist,
  p.preview_url,
  p.caption,
  p.created_at,
  u.username,
  u.display_name,
  u.avatar_url,
  (SELECT COUNT(*) FROM bumps b WHERE b.post_id = p.id) AS bump_count,
  EXISTS(SELECT 1 FROM bumps b WHERE b.post_id = p.id AND b.user_id = @viewerId) AS bumped_by_viewer
FROM posts p
JOIN users u ON u.id = p.user_id
WHERE (@scope = 'explore')
   OR (@scope = 'user' AND p.user_id = @targetUserId)
   OR (
      @scope = 'feed'
      AND (p.user_id = @viewerId OR EXISTS(
        SELECT 1 FROM follows f WHERE f.follower_id = @viewerId AND f.followee_id = p.user_id
      ))
   )
ORDER BY p.created_at DESC
LIMIT 300
`);
const insertBumpStmt = db.prepare("INSERT OR IGNORE INTO bumps (post_id, user_id, created_at) VALUES (?, ?, ?)");
const deleteBumpStmt = db.prepare("DELETE FROM bumps WHERE post_id = ? AND user_id = ?");
const hasBumpStmt = db.prepare("SELECT 1 FROM bumps WHERE post_id = ? AND user_id = ?");
const getBumpCountStmt = db.prepare("SELECT COUNT(*) AS count FROM bumps WHERE post_id = ?");

const insertSessionStmt = db.prepare(
  "INSERT INTO sessions (id, user_id, token_hash, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
);
const getSessionByHashStmt = db.prepare("SELECT * FROM sessions WHERE token_hash = ?");
const deleteSessionByHashStmt = db.prepare("DELETE FROM sessions WHERE token_hash = ?");
const cleanupSessionsStmt = db.prepare("DELETE FROM sessions WHERE expires_at <= ?");

const insertOauthStateStmt = db.prepare(
  "INSERT INTO oauth_states (id, user_id, origin, expires_at, created_at) VALUES (?, ?, ?, ?, ?)",
);
const getOauthStateStmt = db.prepare("SELECT * FROM oauth_states WHERE id = ?");
const deleteOauthStateStmt = db.prepare("DELETE FROM oauth_states WHERE id = ?");
const cleanupOauthStatesStmt = db.prepare("DELETE FROM oauth_states WHERE expires_at <= ?");

const upsertSpotifyTokenStmt = db.prepare(`
INSERT INTO spotify_tokens (user_id, access_token_enc, refresh_token_enc, expires_at, updated_at)
VALUES (@userId, @accessTokenEnc, @refreshTokenEnc, @expiresAt, @now)
ON CONFLICT(user_id)
DO UPDATE SET
  access_token_enc=excluded.access_token_enc,
  refresh_token_enc=COALESCE(excluded.refresh_token_enc, spotify_tokens.refresh_token_enc),
  expires_at=excluded.expires_at,
  updated_at=excluded.updated_at
`);
const getSpotifyTokenStmt = db.prepare("SELECT * FROM spotify_tokens WHERE user_id = ?");

const upsertAppleTokenStmt = db.prepare(`
INSERT INTO apple_tokens (user_id, music_user_token_enc, storefront, updated_at)
VALUES (@userId, @musicUserTokenEnc, @storefront, @now)
ON CONFLICT(user_id)
DO UPDATE SET
  music_user_token_enc=excluded.music_user_token_enc,
  storefront=excluded.storefront,
  updated_at=excluded.updated_at
`);
const getAppleTokenStmt = db.prepare("SELECT * FROM apple_tokens WHERE user_id = ?");

app.use(cors({ origin: true, credentials: false }));
app.use(express.json({ limit: "10mb" }));

function nowMs() {
  return Date.now();
}

function hashToken(token) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

function verifyPassword(password, hash) {
  const [salt, expected] = String(hash || "").split(":");
  if (!salt || !expected) return false;
  const actual = crypto.scryptSync(password, salt, 64).toString("hex");
  return crypto.timingSafeEqual(Buffer.from(actual), Buffer.from(expected));
}

function defaultAvatarFor(username) {
  return `https://api.dicebear.com/9.x/thumbs/svg?seed=${encodeURIComponent(username || "listener")}`;
}

function normalizeProfileText(value, fallback) {
  const trimmed = String(value || "").trim();
  return trimmed || fallback;
}

function serializeUser(userRow) {
  return {
    id: userRow.id,
    username: userRow.username,
    displayName: userRow.display_name,
    avatarUrl: userRow.avatar_url || defaultAvatarFor(userRow.username),
    bio: userRow.bio || "No bio yet.",
    genreFocus: userRow.genre_focus || "Open format",
  };
}

function serializePost(postRow) {
  return {
    id: postRow.id,
    userId: postRow.user_id,
    platform: postRow.platform,
    songUrl: postRow.song_url,
    songTitle: postRow.song_title,
    artist: postRow.artist,
    previewUrl: postRow.preview_url || "",
    caption: postRow.caption || "",
    createdAt: postRow.created_at,
    bumpCount: Number(postRow.bump_count || 0),
    bumpedByViewer: Boolean(postRow.bumped_by_viewer),
    user: {
      id: postRow.user_id,
      username: postRow.username,
      displayName: postRow.display_name,
      avatarUrl: postRow.avatar_url || defaultAvatarFor(postRow.username),
    },
  };
}

function requireEncryptionKey() {
  if (!encryptionSecret) {
    throw new Error("TOKEN_ENCRYPTION_KEY is missing.");
  }
  return crypto.createHash("sha256").update(encryptionSecret).digest();
}

function encryptSecret(plainText) {
  const key = requireEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(String(plainText), "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("base64url")}.${tag.toString("base64url")}.${encrypted.toString("base64url")}`;
}

function decryptSecret(payload) {
  const key = requireEncryptionKey();
  const [ivRaw, tagRaw, cipherRaw] = String(payload || "").split(".");
  if (!ivRaw || !tagRaw || !cipherRaw) throw new Error("Encrypted token payload is malformed.");

  const iv = Buffer.from(ivRaw, "base64url");
  const tag = Buffer.from(tagRaw, "base64url");
  const cipherText = Buffer.from(cipherRaw, "base64url");
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
  decipher.setAuthTag(tag);
  const decrypted = Buffer.concat([decipher.update(cipherText), decipher.final()]);
  return decrypted.toString("utf8");
}

function createSession(userId) {
  cleanupSessionsStmt.run(nowMs());
  const token = crypto.randomBytes(32).toString("base64url");
  const tokenHash = hashToken(token);
  const sessionId = crypto.randomUUID();
  const createdAt = nowMs();
  const expiresAt = createdAt + sessionTtlDays * 24 * 60 * 60 * 1000;

  insertSessionStmt.run(sessionId, userId, tokenHash, expiresAt, createdAt);
  return token;
}

function authMiddleware(req, res, next) {
  try {
    cleanupSessionsStmt.run(nowMs());

    const authHeader = req.headers.authorization || "";
    const [scheme, token] = authHeader.split(" ");
    if (scheme !== "Bearer" || !token) {
      res.status(401).json({ error: "Missing Bearer token." });
      return;
    }

    const session = getSessionByHashStmt.get(hashToken(token));
    if (!session || session.expires_at <= nowMs()) {
      res.status(401).json({ error: "Session expired. Sign in again." });
      return;
    }

    const user = getUserByIdStmt.get(session.user_id);
    if (!user) {
      res.status(401).json({ error: "Session user not found." });
      return;
    }

    req.auth = { tokenHash: hashToken(token), session, user };
    next();
  } catch (error) {
    res.status(401).json({ error: error.message || "Unauthorized" });
  }
}

function userFromSessionToken(sessionToken) {
  if (!sessionToken) return null;
  cleanupSessionsStmt.run(nowMs());
  const session = getSessionByHashStmt.get(hashToken(sessionToken));
  if (!session || session.expires_at <= nowMs()) return null;
  const user = getUserByIdStmt.get(session.user_id);
  if (!user) return null;
  return { session, user };
}

function simplifySpotifyItems(items) {
  const seen = new Set();
  const tracks = [];

  items.forEach((item) => {
    const track = item.track || item;
    if (!track?.id || seen.has(track.id)) return;
    seen.add(track.id);

    tracks.push({
      id: track.id,
      title: track.name,
      artist: (track.artists || []).map((a) => a.name).join(", "),
      url: track.external_urls?.spotify || `https://open.spotify.com/track/${track.id}`,
    });
  });

  return tracks;
}

function simplifyAppleSongs(items) {
  return (items || [])
    .map((entry) => {
      const attributes = entry.attributes || {};
      return {
        id: entry.id,
        title: attributes.name,
        artist: attributes.artistName,
        url: attributes.url,
      };
    })
    .filter((song) => song.title && song.artist && song.url);
}

async function spotifyTokenRequest(bodyParams) {
  const response = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${Buffer.from(`${spotifyClientId}:${spotifyClientSecret}`).toString("base64")}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(bodyParams),
  });

  const data = await response.json();
  if (!response.ok) {
    throw new Error(data.error_description || data.error || `Spotify token error ${response.status}`);
  }

  return {
    accessToken: data.access_token,
    refreshToken: data.refresh_token,
    expiresAt: nowMs() + Number(data.expires_in || 3600) * 1000,
  };
}

function storeSpotifyToken(userId, tokenData) {
  upsertSpotifyTokenStmt.run({
    userId,
    accessTokenEnc: encryptSecret(tokenData.accessToken),
    refreshTokenEnc: tokenData.refreshToken ? encryptSecret(tokenData.refreshToken) : null,
    expiresAt: tokenData.expiresAt,
    now: nowMs(),
  });
}

async function getValidSpotifyAccessToken(userId) {
  const row = getSpotifyTokenStmt.get(userId);
  if (!row) throw new Error("Spotify account is not connected.");

  const existingAccessToken = decryptSecret(row.access_token_enc);
  if (row.expires_at > nowMs() + 60_000) {
    return existingAccessToken;
  }

  if (!row.refresh_token_enc) {
    throw new Error("Spotify session expired. Reconnect Spotify.");
  }

  const refreshed = await spotifyTokenRequest({
    grant_type: "refresh_token",
    refresh_token: decryptSecret(row.refresh_token_enc),
  });

  storeSpotifyToken(userId, {
    accessToken: refreshed.accessToken,
    refreshToken: refreshed.refreshToken || decryptSecret(row.refresh_token_enc),
    expiresAt: refreshed.expiresAt,
  });

  return refreshed.accessToken;
}

async function spotifyApiGet(userId, url) {
  const accessToken = await getValidSpotifyAccessToken(userId);
  const response = await fetch(url, {
    headers: { Authorization: `Bearer ${accessToken}` },
  });

  if (response.status === 204) {
    return { status: 204, data: null };
  }

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error?.message || `Spotify API error ${response.status}`);
  }

  return { status: response.status, data };
}

app.get("/health", (_req, res) => {
  res.json({ ok: true });
});

app.post("/api/session/ensure", (req, res) => {
  try {
    const externalUserId = String(req.body.externalUserId || "").trim();
    const username = String(req.body.username || "").trim();
    const displayName = String(req.body.displayName || "").trim();

    if (!externalUserId || !username || !displayName) {
      res.status(400).json({ error: "externalUserId, username, and displayName are required." });
      return;
    }

    const existing = getUserByExternalStmt.get(externalUserId);
    const userId = existing?.id || crypto.randomUUID();

    upsertUserStmt.run({
      id: userId,
      externalUserId,
      username,
      displayName,
      now: nowMs(),
    });

    const user = getUserByExternalStmt.get(externalUserId);
    const sessionToken = createSession(user.id);

    res.json({
      sessionToken,
      user: {
        id: user.id,
        externalUserId: user.external_user_id,
        username: user.username,
        displayName: user.display_name,
      },
    });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not ensure session." });
  }
});

app.post("/api/session/logout", authMiddleware, (req, res) => {
  deleteSessionByHashStmt.run(req.auth.tokenHash);
  res.json({ ok: true });
});

app.get("/api/session/me", authMiddleware, (req, res) => {
  res.json({ user: serializeUser(req.auth.user) });
});

app.post("/api/auth/register", (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const displayName = normalizeProfileText(req.body.displayName, username);
    const password = String(req.body.password || "");

    if (!username || !/^[a-zA-Z0-9_]{3,20}$/.test(username)) {
      res.status(400).json({ error: "Username must be 3-20 chars: letters, numbers, underscore." });
      return;
    }
    if (!password || password.length < 6) {
      res.status(400).json({ error: "Password must be at least 6 characters." });
      return;
    }
    if (getUserByUsernameStmt.get(username)) {
      res.status(409).json({ error: "Username already exists." });
      return;
    }

    const now = nowMs();
    const userId = crypto.randomUUID();
    insertLocalUserStmt.run({
      id: userId,
      externalUserId: `local:${username.toLowerCase()}`,
      username,
      displayName,
      avatarUrl: defaultAvatarFor(username),
      bio: "No bio yet.",
      genreFocus: "Open format",
      passwordHash: hashPassword(password),
      now,
    });

    const user = getUserByIdStmt.get(userId);
    const sessionToken = createSession(user.id);
    res.json({ sessionToken, user: serializeUser(user) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not register user." });
  }
});

app.post("/api/auth/login", (req, res) => {
  try {
    const username = String(req.body.username || "").trim();
    const password = String(req.body.password || "");
    const user = getUserByUsernameStmt.get(username);

    if (!user || !user.password_hash || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: "Invalid username or password." });
      return;
    }

    const sessionToken = createSession(user.id);
    res.json({ sessionToken, user: serializeUser(user) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not sign in." });
  }
});

app.patch("/api/profile", authMiddleware, (req, res) => {
  try {
    const user = req.auth.user;
    const displayName = normalizeProfileText(req.body.displayName, user.display_name);
    const avatarUrl = normalizeProfileText(req.body.avatarUrl, user.avatar_url || defaultAvatarFor(user.username));
    const bio = normalizeProfileText(req.body.bio, user.bio || "No bio yet.");
    const genreFocus = normalizeProfileText(req.body.genreFocus, user.genre_focus || "Open format");

    updateProfileStmt.run({
      id: user.id,
      displayName,
      avatarUrl,
      bio,
      genreFocus,
      now: nowMs(),
    });

    res.json({ user: serializeUser(getUserByIdStmt.get(user.id)) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not update profile." });
  }
});

app.get("/api/users", authMiddleware, (req, res) => {
  const users = listUsersForViewerStmt.all({ viewerId: req.auth.user.id }).map((row) => ({
    id: row.id,
    username: row.username,
    displayName: row.display_name,
    avatarUrl: row.avatar_url || defaultAvatarFor(row.username),
    bio: row.bio || "No bio yet.",
    genreFocus: row.genre_focus || "Open format",
    followerCount: Number(row.follower_count || 0),
    followingCount: Number(row.following_count || 0),
    isFollowing: Boolean(row.is_following),
  }));
  res.json({ users });
});

app.get("/api/users/:id", authMiddleware, (req, res) => {
  const row = getUserSummaryStmt.get({ viewerId: req.auth.user.id, targetId: String(req.params.id || "") });
  if (!row) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  res.json({
    user: {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      avatarUrl: row.avatar_url || defaultAvatarFor(row.username),
      bio: row.bio || "No bio yet.",
      genreFocus: row.genre_focus || "Open format",
      followerCount: Number(row.follower_count || 0),
      followingCount: Number(row.following_count || 0),
      postCount: Number(row.post_count || 0),
      isFollowing: Boolean(row.is_following),
    },
  });
});

app.post("/api/users/:id/follow", authMiddleware, (req, res) => {
  const followerId = req.auth.user.id;
  const followeeId = String(req.params.id || "");
  if (!followeeId || !getUserByIdStmt.get(followeeId)) {
    res.status(404).json({ error: "User not found." });
    return;
  }
  if (followerId === followeeId) {
    res.status(400).json({ error: "You cannot follow yourself." });
    return;
  }

  const already = Boolean(followExistsStmt.get(followerId, followeeId));
  if (already) deleteFollowStmt.run(followerId, followeeId);
  else insertFollowStmt.run(followerId, followeeId, nowMs());

  res.json({ isFollowing: !already });
});

app.get("/api/posts", authMiddleware, (req, res) => {
  const scope = String(req.query.scope || "feed");
  const targetUserId = String(req.query.userId || "");
  if (!["feed", "explore", "user"].includes(scope)) {
    res.status(400).json({ error: "Invalid scope." });
    return;
  }

  const posts = listPostsStmt
    .all({
      viewerId: req.auth.user.id,
      scope,
      targetUserId,
    })
    .map(serializePost);
  res.json({ posts });
});

app.post("/api/posts", authMiddleware, (req, res) => {
  try {
    const platform = String(req.body.platform || "").trim().toLowerCase();
    const songUrl = String(req.body.songUrl || "").trim();
    const songTitle = normalizeProfileText(req.body.songTitle, "Song");
    const artist = normalizeProfileText(req.body.artist, "Unknown Artist");
    const previewUrl = String(req.body.previewUrl || "").trim();
    const caption = String(req.body.caption || "").trim();

    if (!["spotify", "apple"].includes(platform)) {
      res.status(400).json({ error: "platform must be spotify or apple." });
      return;
    }
    if (!songUrl) {
      res.status(400).json({ error: "songUrl is required." });
      return;
    }

    const postId = crypto.randomUUID();
    insertPostStmt.run({
      id: postId,
      userId: req.auth.user.id,
      platform,
      songUrl,
      songTitle,
      artist,
      previewUrl,
      caption,
      createdAt: nowMs(),
    });

    const [post] = listPostsStmt
      .all({
        viewerId: req.auth.user.id,
        scope: "user",
        targetUserId: req.auth.user.id,
      })
      .filter((row) => row.id === postId);

    res.status(201).json({ post: serializePost(post) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not create post." });
  }
});

app.post("/api/posts/:id/bump", authMiddleware, (req, res) => {
  const postId = String(req.params.id || "");
  const owner = getPostOwnerStmt.get(postId);
  if (!owner) {
    res.status(404).json({ error: "Post not found." });
    return;
  }

  const hasBump = Boolean(hasBumpStmt.get(postId, req.auth.user.id));
  if (hasBump) deleteBumpStmt.run(postId, req.auth.user.id);
  else insertBumpStmt.run(postId, req.auth.user.id, nowMs());

  const bumpCount = Number(getBumpCountStmt.get(postId)?.count || 0);
  res.json({ bumped: !hasBump, bumpCount });
});

app.delete("/api/posts/:id", authMiddleware, (req, res) => {
  const postId = String(req.params.id || "");
  const owner = getPostOwnerStmt.get(postId);
  if (!owner || owner.user_id !== req.auth.user.id) {
    res.status(404).json({ error: "Post not found or not owned by you." });
    return;
  }

  deleteBumpsForPostStmt.run(postId);
  const info = deletePostStmt.run(postId, req.auth.user.id);
  if (!info.changes) {
    res.status(404).json({ error: "Post not found or not owned by you." });
    return;
  }
  res.json({ ok: true });
});

app.get("/api/auth/spotify/start", (req, res) => {
  if (!spotifyClientId || !spotifyClientSecret) {
    res.status(500).json({ error: "Spotify credentials are missing on server." });
    return;
  }

  const authHeader = req.headers.authorization || "";
  const [, bearerToken] = authHeader.split(" ");
  const querySessionToken = String(req.query.sessionToken || "").trim();
  const auth = userFromSessionToken(bearerToken || querySessionToken);
  if (!auth) {
    res.status(401).json({ error: "Session expired. Sign in again." });
    return;
  }

  cleanupOauthStatesStmt.run(nowMs());
  const state = crypto.randomBytes(24).toString("base64url");
  insertOauthStateStmt.run(
    state,
    auth.user.id,
    String(req.query.origin || frontendOrigin),
    nowMs() + 10 * 60 * 1000,
    nowMs(),
  );

  const params = new URLSearchParams({
    response_type: "code",
    client_id: spotifyClientId,
    redirect_uri: spotifyRedirectUri,
    scope: "user-read-recently-played user-top-read user-read-playback-state",
    state,
    show_dialog: "true",
  });

  res.redirect(`https://accounts.spotify.com/authorize?${params.toString()}`);
});

app.get("/api/auth/spotify/callback", async (req, res) => {
  const code = String(req.query.code || "");
  const stateId = String(req.query.state || "");

  if (!code || !stateId) {
    res.status(400).send("Missing Spotify callback parameters.");
    return;
  }

  cleanupOauthStatesStmt.run(nowMs());
  const state = getOauthStateStmt.get(stateId);
  if (!state || state.expires_at <= nowMs()) {
    res.status(400).send("OAuth state is missing or expired.");
    return;
  }

  deleteOauthStateStmt.run(stateId);

  try {
    const token = await spotifyTokenRequest({
      grant_type: "authorization_code",
      code,
      redirect_uri: spotifyRedirectUri,
    });

    storeSpotifyToken(state.user_id, token);

    res.type("html").send(`<!doctype html>
<html><body>
<script>
  const payload = { type: "bumpit-spotify-auth", ok: true };
  if (window.opener) {
    window.opener.postMessage(payload, ${JSON.stringify(state.origin)});
    window.close();
  }
</script>
Connected. You can close this window.
</body></html>`);
  } catch (error) {
    res.type("html").send(`<!doctype html>
<html><body>
<script>
  const payload = { type: "bumpit-spotify-auth", ok: false, error: ${JSON.stringify(error.message)} };
  if (window.opener) {
    window.opener.postMessage(payload, ${JSON.stringify(state.origin)});
  }
</script>
Spotify connection failed.
</body></html>`);
  }
});

app.get("/api/spotify/tracks/recent", authMiddleware, async (req, res) => {
  try {
    const result = await spotifyApiGet(req.auth.user.id, "https://api.spotify.com/v1/me/player/recently-played?limit=30");
    const items = result.data?.items || [];
    res.json({ tracks: simplifySpotifyItems(items) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/spotify/status", authMiddleware, (req, res) => {
  const row = getSpotifyTokenStmt.get(req.auth.user.id);
  res.json({ connected: Boolean(row) });
});

app.get("/api/spotify/tracks/now-playing", authMiddleware, async (req, res) => {
  try {
    const result = await spotifyApiGet(req.auth.user.id, "https://api.spotify.com/v1/me/player/currently-playing");
    if (result.status === 204 || !result.data?.item) {
      res.json({ track: null, isPlaying: false });
      return;
    }

    const track = simplifySpotifyItems([result.data.item])[0] || null;
    res.json({ track, isPlaying: Boolean(result.data?.is_playing) });
  } catch (error) {
    res.status(400).json({ error: error.message });
  }
});

app.get("/api/apple/config", authMiddleware, (_req, res) => {
  if (!appleDeveloperToken) {
    res.status(500).json({ error: "APPLE_MUSIC_DEVELOPER_TOKEN is not configured on server." });
    return;
  }
  res.json({ developerToken: appleDeveloperToken, storefront: appleStorefront });
});

app.post("/api/apple/token", authMiddleware, (req, res) => {
  if (!appleDeveloperToken) {
    res.status(500).json({ error: "APPLE_MUSIC_DEVELOPER_TOKEN is not configured on server." });
    return;
  }

  const userToken = String(req.body.userToken || "").trim();
  const storefront = String(req.body.storefront || appleStorefront).trim() || appleStorefront;

  if (!userToken) {
    res.status(400).json({ error: "Apple Music user token is required." });
    return;
  }

  try {
    upsertAppleTokenStmt.run({
      userId: req.auth.user.id,
      musicUserTokenEnc: encryptSecret(userToken),
      storefront,
      now: nowMs(),
    });
    res.json({ ok: true });
  } catch (error) {
    res.status(500).json({ error: error.message || "Could not save Apple Music token." });
  }
});

app.get("/api/apple/tracks/recent", authMiddleware, async (req, res) => {
  if (!appleDeveloperToken) {
    res.status(500).json({ error: "APPLE_MUSIC_DEVELOPER_TOKEN is not configured on server." });
    return;
  }

  const row = getAppleTokenStmt.get(req.auth.user.id);
  if (!row) {
    res.status(400).json({ error: "Apple Music is not connected." });
    return;
  }

  try {
    const response = await fetch("https://api.music.apple.com/v1/me/recent/played/tracks?limit=25", {
      headers: {
        Authorization: `Bearer ${appleDeveloperToken}`,
        "Music-User-Token": decryptSecret(row.music_user_token_enc),
      },
    });

    const data = await response.json();
    if (!response.ok) {
      res.status(response.status).json({ error: data.errors?.[0]?.detail || "Apple Music API error" });
      return;
    }

    res.json({ tracks: simplifyAppleSongs(data.data || []) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Apple Music request failed." });
  }
});

app.post("/api/apple/tracks/search", authMiddleware, async (req, res) => {
  if (!appleDeveloperToken) {
    res.status(500).json({ error: "APPLE_MUSIC_DEVELOPER_TOKEN is not configured on server." });
    return;
  }

  const term = String(req.body.term || "").trim();
  if (!term) {
    res.status(400).json({ error: "Search term is required." });
    return;
  }

  const row = getAppleTokenStmt.get(req.auth.user.id);
  const storefront = row?.storefront || appleStorefront;

  try {
    const query = new URLSearchParams({ types: "songs", term, limit: "25" }).toString();
    const response = await fetch(`https://api.music.apple.com/v1/catalog/${storefront}/search?${query}`, {
      headers: {
        Authorization: `Bearer ${appleDeveloperToken}`,
        ...(row ? { "Music-User-Token": decryptSecret(row.music_user_token_enc) } : {}),
      },
    });

    const data = await response.json();
    if (!response.ok) {
      res.status(response.status).json({ error: data.errors?.[0]?.detail || "Apple Music API error" });
      return;
    }

    const songs = data.results?.songs?.data || [];
    res.json({ tracks: simplifyAppleSongs(songs) });
  } catch (error) {
    res.status(500).json({ error: error.message || "Apple Music search failed." });
  }
});

const webRoot = path.resolve(process.cwd(), "..");
app.use(express.static(webRoot));
app.get("*", (req, res, next) => {
  if (req.path.startsWith("/api/")) {
    next();
    return;
  }
  res.sendFile(path.join(webRoot, "index.html"));
});

app.listen(port, "0.0.0.0", () => {
  console.log(`BumpIt server listening on http://localhost:${port}`);
});
