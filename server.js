const http = require('http');
const os = require('os');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const multer = require('multer');
const QRCode = require('qrcode');
const { Server } = require('socket.io');
const { isSupabaseEnabled } = require('./supabaseClient');
const storage = require('./storage');
const push = require('./push');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const TUNNEL_URL_FILE = path.join(__dirname, 'data', 'tunnel-url.txt');
const NGROK_CONFIG_FILE = path.join(__dirname, 'data', 'ngrok.json');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' },
  maxHttpBufferSize: 5e6,
  pingTimeout: 60000,
  pingInterval: 25000,
});

function getLanUrls(port) {
  const nets = os.networkInterfaces();
  const urls = [];
  for (const name of Object.keys(nets)) {
    for (const net of nets[name] || []) {
      const isIPv4 = net.family === 'IPv4' || net.family === 4;
      if (isIPv4 && !net.internal) {
        urls.push({ interface: name, url: `http://${net.address}:${port}` });
      }
    }
  }
  return urls;
}

function getCurrentTunnelUrl() {
  const envUrl = (process.env.PUBLIC_URL || process.env.RENDER_EXTERNAL_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/.+/i.test(envUrl)) return envUrl;
  try {
    if (fs.existsSync(TUNNEL_URL_FILE)) {
      const val = fs.readFileSync(TUNNEL_URL_FILE, 'utf8').trim();
      if (/^https:\/\/[a-z0-9.-]+$/i.test(val)) return val;
    }
    if (fs.existsSync(NGROK_CONFIG_FILE)) {
      const cfg = JSON.parse(fs.readFileSync(NGROK_CONFIG_FILE, 'utf8'));
      if (cfg && cfg.domain) {
        const cleaned = String(cfg.domain).trim().replace(/^https?:\/\//i, '').replace(/\/+$/, '');
        if (/^[a-z0-9.-]+$/i.test(cleaned)) return `https://${cleaned}`;
      }
    }
  } catch {
    // ignore
  }
  return null;
}

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, ngrok-skip-browser-warning');
  if (req.method === 'OPTIONS') {
    return res.sendStatus(204);
  }
  return next();
});

app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));
if (!isSupabaseEnabled()) {
  app.use('/uploads', express.static(storage.UPLOADS_DIR));
}

const uploadStorage = isSupabaseEnabled()
  ? multer.memoryStorage()
  : multer.diskStorage({
      destination: (_req, _file, cb) => {
        storage.ensureDirs();
        cb(null, storage.UPLOADS_DIR);
      },
      filename: (_req, file, cb) => {
        const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
        const safeExt = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext) ? ext : '.jpg';
        cb(null, `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`);
      },
    });

const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024, files: 6 },
  fileFilter: (_req, file, cb) => {
    if (file.mimetype && file.mimetype.startsWith('image/')) {
      cb(null, true);
    } else {
      cb(new Error('Chỉ hỗ trợ tải lên tệp hình ảnh (JPG, PNG, GIF, WEBP).'));
    }
  },
});

app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    onlineCount: onlineUsers.size,
    storage: isSupabaseEnabled() ? 'supabase' : 'local',
  });
});

app.get('/api/network-info', async (req, res) => {
  const lanUrls = process.env.RENDER ? [] : getLanUrls(PORT);
  const tunnelUrl = getCurrentTunnelUrl() || (req.headers.host ? `${req.protocol}://${req.headers.host}` : null);
  const primaryUrl = tunnelUrl || (lanUrls[0] && lanUrls[0].url) || `http://localhost:${PORT}`;
  let qrDataUrl = null;
  try {
    qrDataUrl = await QRCode.toDataURL(primaryUrl, { width: 220, margin: 1 });
  } catch {
    qrDataUrl = null;
  }
  res.json({
    port: PORT,
    lanUrls,
    tunnelUrl,
    primaryUrl,
    qrDataUrl,
  });
});

app.get('/api/entries', async (_req, res, next) => {
  try {
    const entries = await storage.listEntries();
    res.json({ entries });
  } catch (err) {
    next(err);
  }
});

app.get('/api/push/vapid-public-key', async (_req, res, next) => {
  try {
    const publicKey = await push.getPublicKey();
    res.json({ publicKey });
  } catch (err) {
    next(err);
  }
});

app.post('/api/push/subscribe', async (req, res, next) => {
  try {
    const { subscription, userName } = req.body || {};
    if (!subscription || !subscription.endpoint) {
      return res.status(400).json({ error: 'Thiếu thông tin Push Subscription.' });
    }
    await push.saveSubscription(subscription, userName);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/push/unsubscribe', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    await push.removeSubscription(endpoint);
    return res.json({ ok: true });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/push/test', async (req, res, next) => {
  try {
    const { endpoint } = req.body || {};
    const count = await push.sendTestNotification(endpoint);
    if (count === 0) {
      return res.status(400).json({ error: 'Thiết bị chưa bật thông báo đẩy.' });
    }
    return res.json({ ok: true, count });
  } catch (err) {
    return next(err);
  }
});

app.post('/api/upload', upload.array('images', 6), async (req, res, next) => {
  try {
    const files = req.files || [];
    const urls = await Promise.all(files.map((f) => storage.uploadImageToCloud(f)));
    res.json({ urls });
  } catch (err) {
    next(err);
  }
});

app.use((err, _req, res, _next) => {
  if (err) {
    return res.status(400).json({ error: err.message || 'Lỗi tải ảnh lên.' });
  }
  return res.status(500).json({ error: 'Lỗi máy chủ.' });
});

// Track connected clients and live writing states
const onlineUsers = new Map();

function buildPresencePayload() {
  return Array.from(onlineUsers.values()).map((u) => ({
    socketId: u.socketId,
    name: u.name,
    color: u.color,
    isWriting: Boolean(u.isWriting),
  }));
}

io.on('connection', async (socket) => {
  const isNotifier = socket.handshake && socket.handshake.query && socket.handshake.query.mode === 'notifier';
  if (!isNotifier) {
    onlineUsers.set(socket.id, {
      socketId: socket.id,
      name: 'Khách',
      color: '#c06c5b',
      isWriting: false,
    });

    try {
      const entries = await storage.listEntries();
      socket.emit('diary:init', {
        entries,
        presence: buildPresencePayload(),
      });
    } catch (err) {
      console.error('diary:init error:', err);
      socket.emit('diary:init', {
        entries: [],
        presence: buildPresencePayload(),
      });
    }
  }

  socket.on('user:join', (payload = {}) => {
    const current = onlineUsers.get(socket.id) || {};
    onlineUsers.set(socket.id, {
      ...current,
      socketId: socket.id,
      name: String(payload.name || 'Khách').trim().slice(0, 40) || 'Khách',
      color: payload.color || current.color || '#c06c5b',
    });
    io.emit('presence:update', buildPresencePayload());
  });

  socket.on('diary:typing', (payload = {}) => {
    const user = onlineUsers.get(socket.id);
    if (!user) return;
    user.isWriting = Boolean(payload.isWriting);

    socket.broadcast.emit('diary:peer_typing', {
      socketId: socket.id,
      name: user.name,
      color: user.color,
      isWriting: Boolean(payload.isWriting),
      livePreviewEnabled: Boolean(payload.livePreviewEnabled),
      title: String(payload.title || '').slice(0, 140),
      content: String(payload.content || '').slice(0, 8000),
      mood: payload.mood || null,
      location: String(payload.location || '').slice(0, 80),
      updatedAt: Date.now(),
    });
    io.emit('presence:update', buildPresencePayload());
  });

  socket.on('diary:create', async (payload = {}, ack) => {
    if (!payload.content || !String(payload.content).trim()) {
      if (typeof ack === 'function') ack({ ok: false, error: 'Nội dung nhật ký không được để trống.' });
      return;
    }
    try {
      const entry = await storage.createEntry(payload);
      const user = onlineUsers.get(socket.id);
      if (user) {
        user.isWriting = false;
        socket.broadcast.emit('diary:peer_typing', {
          socketId: socket.id,
          name: user.name,
          color: user.color,
          isWriting: false,
        });
      }
      io.emit('diary:created', entry);
      io.emit('presence:update', buildPresencePayload());
      if (typeof ack === 'function') ack({ ok: true, entry });

      const snippet = entry.title
        ? `${entry.title}: ${entry.content}`
        : entry.content;
      push.notifyPeers({
        senderName: entry.authorName,
        senderEndpoint: payload.pushEndpoint,
        title: `📖 ${entry.authorName} vừa viết nhật ký mới`,
        body: snippet.slice(0, 120),
        tag: `diary-entry-${entry.id}`,
      }).catch((err) => console.error('Push notify error:', err));
    } catch (err) {
      console.error('diary:create error:', err);
      if (typeof ack === 'function') ack({ ok: false, error: 'Không lưu được bài nhật ký.' });
    }
  });

  socket.on('diary:update', async (payload = {}, ack) => {
    try {
      const updated = await storage.updateEntry(payload.id, payload);
      if (!updated) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Không tìm thấy bài nhật ký.' });
        return;
      }
      io.emit('diary:updated', updated);
      if (typeof ack === 'function') ack({ ok: true, entry: updated });
    } catch (err) {
      console.error('diary:update error:', err);
      if (typeof ack === 'function') ack({ ok: false, error: 'Lỗi cập nhật bài viết.' });
    }
  });

  socket.on('diary:delete', async (payload = {}, ack) => {
    try {
      const ok = await storage.deleteEntry(payload.id);
      if (!ok) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Không tìm thấy bài nhật ký.' });
        return;
      }
      io.emit('diary:deleted', { id: payload.id });
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('diary:delete error:', err);
      if (typeof ack === 'function') ack({ ok: false, error: 'Lỗi xóa bài viết.' });
    }
  });

  socket.on('diary:react', async (payload = {}, ack) => {
    try {
      const entry = await storage.toggleReaction(payload.entryId, payload.emoji, payload.userName);
      if (!entry) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }
      io.emit('diary:reacted', { entryId: entry.id, reactions: entry.reactions });
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('diary:react error:', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  socket.on('diary:comment', async (payload = {}, ack) => {
    try {
      const result = await storage.addComment(payload.entryId, payload);
      if (!result) {
        if (typeof ack === 'function') ack({ ok: false, error: 'Bình luận không hợp lệ.' });
        return;
      }
      io.emit('diary:commented', { entryId: result.entry.id, comment: result.comment });
      if (typeof ack === 'function') ack({ ok: true, comment: result.comment });

      push.notifyPeers({
        senderName: result.comment.authorName,
        senderEndpoint: payload.pushEndpoint,
        title: `💬 ${result.comment.authorName} vừa hồi âm`,
        body: result.comment.text.slice(0, 120),
        tag: `diary-comment-${result.entry.id}`,
      }).catch((err) => console.error('Push notify error:', err));
    } catch (err) {
      console.error('diary:comment error:', err);
      if (typeof ack === 'function') ack({ ok: false, error: 'Lỗi gửi hồi âm.' });
    }
  });

  socket.on('diary:delete_comment', async (payload = {}, ack) => {
    try {
      const entry = await storage.deleteComment(payload.entryId, payload.commentId);
      if (!entry) {
        if (typeof ack === 'function') ack({ ok: false });
        return;
      }
      io.emit('diary:comment_deleted', { entryId: entry.id, commentId: payload.commentId });
      if (typeof ack === 'function') ack({ ok: true });
    } catch (err) {
      console.error('diary:delete_comment error:', err);
      if (typeof ack === 'function') ack({ ok: false });
    }
  });

  socket.on('disconnect', () => {
    if (isNotifier) return;
    const user = onlineUsers.get(socket.id);
    onlineUsers.delete(socket.id);
    if (user && user.isWriting) {
      socket.broadcast.emit('diary:peer_typing', {
        socketId: socket.id,
        name: user.name,
        color: user.color,
        isWriting: false,
      });
    }
    io.emit('presence:update', buildPresencePayload());
  });
});

async function startServer() {
  await storage.initStorage();
  await push.initPush();
  server.listen(PORT, HOST, () => {
    console.log(`Shared Diary running at http://localhost:${PORT} (storage: ${isSupabaseEnabled() ? 'supabase' : 'local'})`);
    if (!process.env.RENDER) {
      for (const item of getLanUrls(PORT)) {
        console.log(`  LAN (${item.interface}): ${item.url}`);
      }
    }
  });
}

startServer().catch((err) => {
  console.error('Failed to start Shared Diary server:', err);
  process.exit(1);
});
