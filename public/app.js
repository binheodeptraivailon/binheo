const MOODS = [
  { key: 'peaceful', emoji: '🌿', label: 'Bình yên' },
  { key: 'happy', emoji: '☀️', label: 'Vui vẻ' },
  { key: 'missing', emoji: '💌', label: 'Nhớ nhung' },
  { key: 'thoughtful', emoji: '💭', label: 'Suy tư' },
  { key: 'excited', emoji: '✨', label: 'Hào hứng' },
  { key: 'grateful', emoji: '🫂', label: 'Biết ơn' },
  { key: 'melancholy', emoji: '🌧️', label: 'Trầm lắng' },
  { key: 'tired', emoji: '😴', label: 'Mệt mỏi' },
];

const REACTION_EMOJIS = ['❤️', '🤗', '✨', '🥹', '😂'];

const STORAGE_PROFILE_KEY = 'shared_diary_profile_v1';
const STORAGE_SOUND_KEY = 'shared_diary_sound_v1';

const state = {
  profile: loadProfile(),
  soundEnabled: localStorage.getItem(STORAGE_SOUND_KEY) !== 'false',
  entries: [],
  presence: [],
  peerDrafts: new Map(),
  selectedMood: MOODS[0],
  uploadedImages: [],
  editingId: null,
  search: '',
  authorFilter: 'all',
  moodFilter: 'all',
  composerCollapsed: false,
};

function loadProfile() {
  try {
    const raw = localStorage.getItem(STORAGE_PROFILE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && parsed.name) return parsed;
    }
  } catch {
    // ignore parse error
  }
  const randomTag = Math.floor(10 + Math.random() * 89);
  const initial = { name: `Người viết ${randomTag}`, color: '#C06C5B' };
  localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(initial));
  return initial;
}

function saveProfile(profile) {
  state.profile = profile;
  localStorage.setItem(STORAGE_PROFILE_KEY, JSON.stringify(profile));
}

// DOM refs
const connDot = document.getElementById('connDot');
const connText = document.getElementById('connText');
const presenceBar = document.getElementById('presenceBar');
const soundToggleBtn = document.getElementById('soundToggleBtn');
const installAppBtn = document.getElementById('installAppBtn');
const switchServerBtn = document.getElementById('switchServerBtn');
const pushModalBtn = document.getElementById('pushModalBtn');
const pushStatusText = document.getElementById('pushStatusText');
const pushModal = document.getElementById('pushModal');
const closePushModalBtn = document.getElementById('closePushModalBtn');
const pushWarningBox = document.getElementById('pushWarningBox');
const togglePushBtn = document.getElementById('togglePushBtn');
const testPushBtn = document.getElementById('testPushBtn');
const installGuideText = document.getElementById('installGuideText');
const shareMobileBtn = document.getElementById('shareMobileBtn');
const shareModal = document.getElementById('shareModal');
const closeShareModalBtn = document.getElementById('closeShareModalBtn');
const shareModalBody = document.getElementById('shareModalBody');
const profileBtn = document.getElementById('profileBtn');
const myAvatar = document.getElementById('myAvatar');
const myNameLabel = document.getElementById('myNameLabel');
const profilePanel = document.getElementById('profilePanel');
const closeProfileBtn = document.getElementById('closeProfileBtn');
const profileForm = document.getElementById('profileForm');
const nameInput = document.getElementById('nameInput');
const colorPicker = document.getElementById('colorPicker');

const livePeerContainer = document.getElementById('livePeerContainer');
const composerTitleHeading = document.getElementById('composerTitleHeading');
const todaySubtitle = document.getElementById('todaySubtitle');
const toggleComposerBtn = document.getElementById('toggleComposerBtn');
const diaryForm = document.getElementById('diaryForm');
const entryTitle = document.getElementById('entryTitle');
const entryLocation = document.getElementById('entryLocation');
const moodPills = document.getElementById('moodPills');
const entryContent = document.getElementById('entryContent');
const imageInput = document.getElementById('imageInput');
const imagePreviewGrid = document.getElementById('imagePreviewGrid');
const livePreviewToggle = document.getElementById('livePreviewToggle');
const cancelEditBtn = document.getElementById('cancelEditBtn');
const submitEntryBtn = document.getElementById('submitEntryBtn');

const searchInput = document.getElementById('searchInput');
const authorFilter = document.getElementById('authorFilter');
const moodFilter = document.getElementById('moodFilter');
const timeline = document.getElementById('timeline');

const lightbox = document.getElementById('lightbox');
const lightboxImg = document.getElementById('lightboxImg');
const lightboxClose = document.getElementById('lightboxClose');
const toastEl = document.getElementById('toast');

const socket = io();
let typingTimer = null;
let toastTimer = null;
let swRegistration = null;
let currentPushSubscription = null;
let deferredInstallPrompt = null;

function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.add('hidden'), 2800);
}

function playSoftChime() {
  if (!state.soundEnabled) return;
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(587.33, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(783.99, ctx.currentTime + 0.12);
    gain.gain.setValueAtTime(0.05, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.28);
  } catch {
    // ignore audio autoplay restriction
  }
}

function escapeHtml(str) {
  return String(str || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function getInitial(name) {
  const clean = (name || '?').trim();
  return clean ? clean[0].toUpperCase() : '?';
}

function formatDateHeading(isoStr) {
  const d = new Date(isoStr);
  const now = new Date();
  const sameDay = (a, b) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);

  const full = d.toLocaleDateString('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  if (sameDay(d, now)) return `Hôm nay — ${full}`;
  if (sameDay(d, yesterday)) return `Hôm qua — ${full}`;
  return full.charAt(0).toUpperCase() + full.slice(1);
}

function formatDayKey(isoStr) {
  const d = new Date(isoStr);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function formatTime(isoStr) {
  return new Date(isoStr).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' });
}

function renderProfileUI() {
  myAvatar.textContent = getInitial(state.profile.name);
  myAvatar.style.background = state.profile.color;
  myNameLabel.textContent = state.profile.name;
  nameInput.value = state.profile.name;

  colorPicker.querySelectorAll('.color-swatch').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.color === state.profile.color);
  });
}

function renderSoundUI() {
  soundToggleBtn.textContent = state.soundEnabled ? '🔔' : '🔕';
  soundToggleBtn.classList.toggle('muted-sound', !state.soundEnabled);
}

function renderMoodControls() {
  moodPills.innerHTML = MOODS.map(
    (m) => `
    <button
      type="button"
      class="mood-pill ${state.selectedMood.key === m.key ? 'active' : ''}"
      data-mood="${m.key}"
    >${m.emoji} ${m.label}</button>
  `
  ).join('');

  const currentVal = moodFilter.value || 'all';
  moodFilter.innerHTML =
    '<option value="all">Mọi tâm trạng</option>' +
    MOODS.map((m) => `<option value="${m.key}">${m.emoji} ${m.label}</option>`).join('');
  moodFilter.value = currentVal;
}

function renderImagePreviews() {
  if (state.uploadedImages.length === 0) {
    imagePreviewGrid.classList.add('hidden');
    imagePreviewGrid.innerHTML = '';
    return;
  }
  imagePreviewGrid.classList.remove('hidden');
  imagePreviewGrid.innerHTML = state.uploadedImages
    .map(
      (url, idx) => `
    <div class="preview-item">
      <img src="${escapeHtml(url)}" alt="Ảnh đính kèm ${idx + 1}" />
      <button type="button" class="preview-remove" data-remove-img="${idx}" title="Bỏ ảnh này">✕</button>
    </div>
  `
    )
    .join('');
}

function renderPresence() {
  const others = state.presence.filter((u) => u.socketId !== socket.id);
  const pills = state.presence.map((u) => {
    const isMe = u.socketId === socket.id;
    const label = isMe ? `${u.name} (Bạn)` : u.name;
    return `
      <span class="presence-pill ${u.isWriting ? 'writing' : ''}">
        <span class="presence-dot" style="background:${escapeHtml(u.color || '#2f9e62')}"></span>
        ${escapeHtml(label)}${u.isWriting ? ' ✍️' : ''}
      </span>
    `;
  });

  if (others.length === 0) {
    pills.push('<span class="muted small">Đang chờ người kia mở web...</span>');
  }
  presenceBar.innerHTML = pills.join('');
}

function renderLivePeers() {
  const activeDrafts = Array.from(state.peerDrafts.values()).filter((d) => d.isWriting);
  if (activeDrafts.length === 0) {
    livePeerContainer.classList.add('hidden');
    livePeerContainer.innerHTML = '';
    return;
  }

  livePeerContainer.classList.remove('hidden');
  livePeerContainer.innerHTML = activeDrafts
    .map((d) => {
      const moodHtml = d.mood
        ? `<span class="mood-badge">${escapeHtml(d.mood.emoji)} ${escapeHtml(d.mood.label)}</span>`
        : '';
      const hasContent = d.livePreviewEnabled && (d.title || d.content);
      return `
      <div class="live-peer-card">
        <div class="live-peer-header">
          <div class="live-badge">
            <span class="pulse-dot" style="background:${escapeHtml(d.color || '#c06c5b')}"></span>
            <span>✍️ ${escapeHtml(d.name)} đang viết nhật ký...</span>
          </div>
          ${moodHtml}
        </div>
        ${
          hasContent
            ? `<div class="live-draft-box">
                ${d.title ? `<div class="live-draft-title">${escapeHtml(d.title)}</div>` : ''}
                ${d.content ? `<div class="live-draft-content">${escapeHtml(d.content)}</div>` : ''}
              </div>`
            : `<div class="muted small">Đang soạn trang nhật ký mới (bản nháp trực tiếp đang ẩn)...</div>`
        }
      </div>
    `;
    })
    .join('');
}

function getFilteredEntries() {
  const q = state.search.trim().toLowerCase();
  return state.entries.filter((e) => {
    if (state.authorFilter === 'mine' && e.authorName !== state.profile.name) return false;
    if (state.authorFilter === 'others' && e.authorName === state.profile.name) return false;
    if (state.moodFilter !== 'all' && (!e.mood || e.mood.key !== state.moodFilter)) return false;

    if (q) {
      const haystack = [
        e.title,
        e.content,
        e.authorName,
        e.location,
        ...(e.comments || []).map((c) => `${c.authorName} ${c.text}`),
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

function renderTimeline() {
  const filtered = getFilteredEntries();
  if (filtered.length === 0) {
    timeline.innerHTML = `
      <div class="card empty-state">
        <div class="empty-emoji">📓</div>
        <p><strong>Chưa có trang nhật ký nào phù hợp.</strong></p>
        <p class="small">Hãy viết trang nhật ký đầu tiên để gửi lời nhắn gửi từ phương xa nhé!</p>
      </div>
    `;
    return;
  }

  let currentDay = '';
  const blocks = [];

  for (const entry of filtered) {
    const dayKey = formatDayKey(entry.createdAt);
    if (dayKey !== currentDay) {
      currentDay = dayKey;
      blocks.push(`<div class="date-divider">${escapeHtml(formatDateHeading(entry.createdAt))}</div>`);
    }

    const isMine = entry.authorName === state.profile.name;
    const mood = entry.mood || MOODS[0];
    const imgs = entry.images || [];
    const reactions = entry.reactions || {};
    const comments = entry.comments || [];

    const reactionHtml = REACTION_EMOJIS.map((emoji) => {
      const users = Array.isArray(reactions[emoji]) ? reactions[emoji] : [];
      const active = users.includes(state.profile.name);
      const countText = users.length > 0 ? ` <span>${users.length}</span>` : '';
      const title = users.length > 0 ? users.join(', ') : 'Thả cảm xúc';
      return `
        <button
          type="button"
          class="reaction-btn ${active ? 'active' : ''}"
          data-react-entry="${escapeHtml(entry.id)}"
          data-emoji="${emoji}"
          title="${escapeHtml(title)}"
        >${emoji}${countText}</button>
      `;
    }).join('');

    const commentsHtml = comments
      .map(
        (c) => `
      <div class="comment-item">
        <div class="comment-main">
          <span class="avatar-dot" style="background:${escapeHtml(c.authorColor || '#4f7a65')}">${escapeHtml(getInitial(c.authorName))}</span>
          <div>
            <div>
              <span class="comment-author">${escapeHtml(c.authorName)}</span>
              <span class="comment-time">${formatTime(c.createdAt)}</span>
            </div>
            <div class="comment-text">${escapeHtml(c.text)}</div>
          </div>
        </div>
        ${
          c.authorName === state.profile.name
            ? `<button type="button" class="text-btn" data-del-comment="${escapeHtml(c.id)}" data-entry="${escapeHtml(entry.id)}" title="Xóa bình luận">✕</button>`
            : ''
        }
      </div>
    `
      )
      .join('');

    blocks.push(`
      <article class="card entry-card" data-entry-id="${escapeHtml(entry.id)}">
        <div class="entry-header">
          <div class="entry-author">
            <span class="avatar-dot" style="background:${escapeHtml(entry.authorColor || '#c06c5b')}">${escapeHtml(getInitial(entry.authorName))}</span>
            <div>
              <div class="author-name">${escapeHtml(entry.authorName)}</div>
              <div class="entry-meta">
                <span>${formatTime(entry.createdAt)}</span>
                ${entry.location ? `<span>· 📍 ${escapeHtml(entry.location)}</span>` : ''}
                ${entry.updatedAt ? '<span>· (đã sửa)</span>' : ''}
              </div>
            </div>
          </div>
          <div class="entry-header-right">
            <span class="mood-badge">${escapeHtml(mood.emoji)} ${escapeHtml(mood.label)}</span>
            ${
              isMine
                ? `<div class="entry-actions">
                    <button type="button" class="text-btn" data-edit-entry="${escapeHtml(entry.id)}" title="Sửa bài">Sửa</button>
                    <button type="button" class="text-btn" data-del-entry="${escapeHtml(entry.id)}" title="Xóa bài">Xóa</button>
                  </div>`
                : ''
            }
          </div>
        </div>

        ${entry.title ? `<h3 class="entry-title">${escapeHtml(entry.title)}</h3>` : ''}
        <div class="entry-body">${escapeHtml(entry.content)}</div>

        ${
          imgs.length > 0
            ? `<div class="entry-images ${imgs.length === 1 ? 'single' : ''}">
                ${imgs.map((url) => `<img src="${escapeHtml(url)}" alt="Ảnh nhật ký" loading="lazy" data-zoom-src="${escapeHtml(url)}" />`).join('')}
              </div>`
            : ''
        }

        <div class="reactions-bar">${reactionHtml}</div>

        <div class="comments-section">
          <div class="comments-list">${commentsHtml}</div>
          <form class="comment-form" data-comment-form="${escapeHtml(entry.id)}">
            <input type="text" maxlength="1000" placeholder="Viết hồi âm cho trang nhật ký này..." required />
            <button type="submit" class="primary-btn">Gửi</button>
          </form>
        </div>
      </article>
    `);
  }

  timeline.innerHTML = blocks.join('');
}

function emitTypingState(forceOff = false) {
  const hasAnyText = Boolean(entryTitle.value.trim() || entryContent.value.trim());
  const isWriting = !forceOff && hasAnyText && !state.editingId;
  socket.emit('diary:typing', {
    isWriting,
    livePreviewEnabled: livePreviewToggle.checked,
    title: entryTitle.value,
    content: entryContent.value,
    mood: state.selectedMood,
    location: entryLocation.value,
  });
}

function scheduleTypingEmit() {
  clearTimeout(typingTimer);
  typingTimer = setTimeout(() => emitTypingState(false), 120);
}

function resetComposer() {
  state.editingId = null;
  state.uploadedImages = [];
  entryTitle.value = '';
  entryLocation.value = '';
  entryContent.value = '';
  state.selectedMood = MOODS[0];
  composerTitleHeading.textContent = 'Viết trang nhật ký hôm nay';
  submitEntryBtn.textContent = 'Đăng trang nhật ký ✨';
  cancelEditBtn.classList.add('hidden');
  renderMoodControls();
  renderImagePreviews();
  emitTypingState(true);
}

// Event Listeners
profileBtn.addEventListener('click', () => {
  profilePanel.classList.toggle('hidden');
  if (!profilePanel.classList.contains('hidden')) nameInput.focus();
});

closeProfileBtn.addEventListener('click', () => profilePanel.classList.add('hidden'));

colorPicker.addEventListener('click', (e) => {
  const btn = e.target.closest('.color-swatch');
  if (!btn) return;
  saveProfile({ ...state.profile, color: btn.dataset.color });
  renderProfileUI();
  socket.emit('user:join', state.profile);
});

profileForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const nextName = nameInput.value.trim().slice(0, 40);
  if (!nextName) return;
  saveProfile({ ...state.profile, name: nextName });
  renderProfileUI();
  renderTimeline();
  socket.emit('user:join', state.profile);
  if (currentPushSubscription) {
    fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        subscription: currentPushSubscription,
        userName: state.profile.name,
      }),
    }).catch(() => {});
  }
  profilePanel.classList.add('hidden');
  showToast(`Đã đổi tên hiển thị thành "${nextName}"`);
});

function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i++) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

function isIosDevice() {
  return /iphone|ipad|ipod/i.test(navigator.userAgent);
}

function isStandaloneMode() {
  return (
    window.matchMedia('(display-mode: standalone)').matches ||
    window.navigator.standalone === true
  );
}

function isAndroidNativeApp() {
  return navigator.userAgent.includes('SharedDiaryApp');
}

function updatePushUI() {
  if (isAndroidNativeApp()) {
    installAppBtn.classList.add('hidden');
    switchServerBtn.classList.remove('hidden');
    pushStatusText.textContent = 'Thông báo nền: Bật';
    pushModalBtn.classList.add('push-enabled-pill');
    togglePushBtn.classList.add('hidden');
    testPushBtn.classList.add('hidden');
    pushWarningBox.classList.add('hidden');
    installGuideText.textContent =
      '📱 Bạn đang dùng ứng dụng Android (.apk). Dịch vụ chạy nền sẽ tự báo thông báo khi có bài nhật ký hoặc hồi âm mới.';
    return;
  }
  if (window.desktopApp && window.desktopApp.isDesktop) {
    installAppBtn.classList.add('hidden');
    pushStatusText.textContent = 'Thông báo PC: Bật';
    pushModalBtn.classList.add('push-enabled-pill');
    togglePushBtn.classList.add('hidden');
    testPushBtn.classList.remove('hidden');
    pushWarningBox.classList.add('hidden');
    installGuideText.textContent =
      '🖥️ Bạn đang dùng phần mềm Desktop. Khi bấm đóng (X), app chạy ẩn dưới khay hệ thống và tự báo thông báo Windows khi có bài mới.';
    return;
  }
  const active = Boolean(currentPushSubscription);
  pushStatusText.textContent = active ? 'Thông báo: Bật' : 'Thông báo';
  pushModalBtn.classList.toggle('push-enabled-pill', active);
  togglePushBtn.textContent = active ? 'Tắt thông báo đẩy' : 'Bật thông báo đẩy';
  testPushBtn.classList.toggle('hidden', !active);

  const warnings = [];
  if (!window.isSecureContext) {
    warnings.push(
      'Bạn đang mở qua HTTP thường (ví dụ IP LAN). Trình duyệt chỉ cho phép thông báo nền và cài app qua HTTPS hoặc localhost trên máy tính.'
    );
  }
  if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
    if (isIosDevice() && !isStandaloneMode()) {
      warnings.push(
        'Trên iPhone/iPad: hãy bấm nút Chia sẻ (Share) ở dưới Safari → chọn "Thêm vào Màn hình chính", rồi mở app từ màn hình chính để bật thông báo đẩy.'
      );
    } else {
      warnings.push('Trình duyệt hiện tại chưa hỗ trợ Push API.');
    }
  }

  if (warnings.length > 0) {
    pushWarningBox.textContent = warnings.join(' ');
    pushWarningBox.classList.remove('hidden');
  } else {
    pushWarningBox.classList.add('hidden');
  }

  if (isStandaloneMode()) {
    installGuideText.textContent = '✅ Bạn đang mở Nhật Ký Chung ở chế độ ứng dụng độc lập.';
  } else if (isIosDevice()) {
    installGuideText.textContent =
      '📲 Cách cài thành app trên iPhone: bấm Chia sẻ (Share) trong Safari → "Thêm vào Màn hình chính".';
  } else {
    installGuideText.textContent =
      '📲 Cách cài thành app: bấm nút "📲 Cài app" trên thanh công cụ (hoặc biểu tượng Cài đặt trên thanh địa chỉ Chrome/Edge).';
  }
}

async function initPwaAndPush() {
  if (window.desktopApp && window.desktopApp.isDesktop) {
    installAppBtn.classList.add('hidden');
    pushStatusText.textContent = 'Thông báo PC: Bật';
    pushModalBtn.classList.add('push-enabled-pill');
    togglePushBtn.classList.add('hidden');
    testPushBtn.classList.remove('hidden');
    pushWarningBox.classList.add('hidden');
    installGuideText.textContent =
      '🖥️ Bạn đang dùng phần mềm Desktop. Khi bấm đóng (X), app chạy ẩn dưới khay hệ thống và tự báo thông báo Windows khi có bài mới.';
    return;
  }
  updatePushUI();
  if (!('serviceWorker' in navigator)) return;
  try {
    swRegistration = await navigator.serviceWorker.register('/sw.js');
    if ('PushManager' in window) {
      currentPushSubscription = await swRegistration.pushManager.getSubscription();
      if (currentPushSubscription) {
        await fetch('/api/push/subscribe', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            subscription: currentPushSubscription,
            userName: state.profile.name,
          }),
        });
      }
    }
  } catch (err) {
    console.warn('Service worker init warning:', err);
  }
  updatePushUI();
}

async function enablePushNotifications() {
  if (!window.isSecureContext) {
    showToast('Cần mở bằng link HTTPS (hoặc localhost) để bật thông báo.');
    return;
  }
  if (!swRegistration || !('PushManager' in window)) {
    showToast('Thiết bị này cần cài ra Màn hình chính hoặc dùng Chrome/Edge.');
    return;
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    showToast('Bạn đã từ chối quyền thông báo trên trình duyệt.');
    return;
  }

  const keyRes = await fetch('/api/push/vapid-public-key');
  const { publicKey } = await keyRes.json();
  const subscription = await swRegistration.pushManager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(publicKey),
  });

  const subRes = await fetch('/api/push/subscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      subscription,
      userName: state.profile.name,
    }),
  });
  if (!subRes.ok) throw new Error('Không thể lưu đăng ký thông báo.');

  currentPushSubscription = subscription;
  updatePushUI();
  showToast('🔔 Đã bật thông báo đẩy cho thiết bị này!');
}

async function disablePushNotifications() {
  if (!currentPushSubscription) return;
  const endpoint = currentPushSubscription.endpoint;
  await currentPushSubscription.unsubscribe();
  await fetch('/api/push/unsubscribe', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpoint }),
  });
  currentPushSubscription = null;
  updatePushUI();
  showToast('Đã tắt thông báo đẩy trên thiết bị này.');
}

window.addEventListener('beforeinstallprompt', (e) => {
  e.preventDefault();
  deferredInstallPrompt = e;
  installAppBtn.classList.remove('hidden');
});

window.addEventListener('appinstalled', () => {
  deferredInstallPrompt = null;
  installAppBtn.classList.add('hidden');
  updatePushUI();
  showToast('🎉 Đã cài đặt Nhật Ký Chung thành ứng dụng!');
});

switchServerBtn.addEventListener('click', () => {
  window.location.href = 'https://localhost/?edit=1';
});

installAppBtn.addEventListener('click', async () => {
  if (!deferredInstallPrompt) {
    pushModal.classList.remove('hidden');
    return;
  }
  deferredInstallPrompt.prompt();
  await deferredInstallPrompt.userChoice;
  deferredInstallPrompt = null;
  installAppBtn.classList.add('hidden');
});

pushModalBtn.addEventListener('click', () => {
  updatePushUI();
  pushModal.classList.remove('hidden');
});

closePushModalBtn.addEventListener('click', () => pushModal.classList.add('hidden'));
pushModal.addEventListener('click', (e) => {
  if (e.target === pushModal) pushModal.classList.add('hidden');
});

togglePushBtn.addEventListener('click', async () => {
  togglePushBtn.disabled = true;
  try {
    if (currentPushSubscription) {
      await disablePushNotifications();
    } else {
      await enablePushNotifications();
    }
  } catch (err) {
    showToast(err.message || 'Không thể thay đổi cài đặt thông báo.');
  } finally {
    togglePushBtn.disabled = false;
  }
});

testPushBtn.addEventListener('click', async () => {
  if (window.desktopApp && window.desktopApp.isDesktop) {
    window.desktopApp.notify({
      force: true,
      title: '📖 Nhật Ký Chung (PC)',
      body: 'Thông báo Windows đang hoạt động! Khi bạn đóng (X), app chạy ẩn ở khay hệ thống.',
    });
    showToast('Đã gửi thông báo thử trên Windows!');
    return;
  }
  if (!currentPushSubscription) return;
  testPushBtn.disabled = true;
  try {
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: currentPushSubscription.endpoint }),
    });
    if (!res.ok) throw new Error('Gửi thử thông báo thất bại.');
    showToast('Đã gửi thông báo thử! Hãy kiểm tra thanh thông báo.');
  } catch (err) {
    showToast(err.message);
  } finally {
    testPushBtn.disabled = false;
  }
});

soundToggleBtn.addEventListener('click', () => {
  state.soundEnabled = !state.soundEnabled;
  localStorage.setItem(STORAGE_SOUND_KEY, String(state.soundEnabled));
  renderSoundUI();
});

async function openShareModal() {
  shareModal.classList.remove('hidden');
  shareModalBody.innerHTML = '<p class="muted small">Đang lấy địa chỉ kết nối...</p>';
  try {
    const res = await fetch('/api/network-info');
    const info = await res.json();
    const parts = [];

    if (info.qrDataUrl) {
      parts.push(`
        <div class="qr-box">
          <img src="${escapeHtml(info.qrDataUrl)}" alt="Mã QR mở trên điện thoại" />
          <span class="muted small">Quét mã QR bằng camera điện thoại để mở nhanh</span>
        </div>
      `);
    }

    if (info.tunnelUrl) {
      parts.push(`
        <div>
          <div class="small"><strong>🌐 Link Online (4G/5G & người ở xa đều vào được):</strong></div>
          <div class="link-row" style="margin-top:6px;">
            <code>${escapeHtml(info.tunnelUrl)}</code>
            <button type="button" class="primary-btn" data-copy-url="${escapeHtml(info.tunnelUrl)}">Sao chép</button>
          </div>
        </div>
      `);
    } else {
      parts.push(`
        <div class="small muted">
          💡 Chưa bật chế độ Online qua Internet. Để vào bằng <strong>4G/5G hoặc gửi cho người ở xa</strong>, hãy chạy file <code>start-online.bat</code> trên máy tính.
        </div>
      `);
    }

    if (Array.isArray(info.lanUrls) && info.lanUrls.length > 0) {
      const lanRows = info.lanUrls
        .map(
          (item) => `
          <div class="link-row" style="margin-top:6px;">
            <code>${escapeHtml(item.url)}</code>
            <button type="button" class="ghost-btn" data-copy-url="${escapeHtml(item.url)}">Sao chép</button>
          </div>
        `
        )
        .join('');
      parts.push(`
        <div>
          <div class="small"><strong>📶 Link Wi-Fi nội bộ (cùng mạng Wi-Fi):</strong></div>
          ${lanRows}
          <div class="muted small" style="margin-top:6px;">
            Nếu điện thoại cùng Wi-Fi vẫn không mở được IP này, hãy bấm chuột phải chạy <code>mo-cong-lan-admin.bat</code> (Run as administrator) để mở cổng 3000 trên tường lửa Windows.
          </div>
        </div>
      `);
    }

    shareModalBody.innerHTML = parts.join('');
  } catch {
    shareModalBody.innerHTML = '<p class="muted small">Không lấy được thông tin mạng.</p>';
  }
}

shareMobileBtn.addEventListener('click', openShareModal);
closeShareModalBtn.addEventListener('click', () => shareModal.classList.add('hidden'));
shareModal.addEventListener('click', (e) => {
  if (e.target === shareModal) shareModal.classList.add('hidden');
  const copyBtn = e.target.closest('[data-copy-url]');
  if (copyBtn) {
    const url = copyBtn.dataset.copyUrl;
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(() => showToast('Đã sao chép đường dẫn!'));
    } else {
      showToast(url);
    }
  }
});

toggleComposerBtn.addEventListener('click', () => {
  state.composerCollapsed = !state.composerCollapsed;
  diaryForm.classList.toggle('hidden', state.composerCollapsed);
  toggleComposerBtn.textContent = state.composerCollapsed ? 'Mở viết bài' : 'Thu gọn';
});

moodPills.addEventListener('click', (e) => {
  const pill = e.target.closest('.mood-pill');
  if (!pill) return;
  const found = MOODS.find((m) => m.key === pill.dataset.mood);
  if (found) {
    state.selectedMood = found;
    renderMoodControls();
    scheduleTypingEmit();
  }
});

entryTitle.addEventListener('input', scheduleTypingEmit);
entryContent.addEventListener('input', scheduleTypingEmit);
entryLocation.addEventListener('input', scheduleTypingEmit);
livePreviewToggle.addEventListener('change', () => emitTypingState(false));

imageInput.addEventListener('change', async (e) => {
  const files = Array.from(e.target.files || []);
  if (files.length === 0) return;

  const remaining = 6 - state.uploadedImages.length;
  if (remaining <= 0) {
    showToast('Mỗi trang nhật ký đính kèm tối đa 6 ảnh.');
    imageInput.value = '';
    return;
  }

  const formData = new FormData();
  files.slice(0, remaining).forEach((f) => formData.append('images', f));

  try {
    submitEntryBtn.disabled = true;
    const res = await fetch('/api/upload', { method: 'POST', body: formData });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || 'Tải ảnh thất bại');
    state.uploadedImages.push(...(data.urls || []));
    renderImagePreviews();
  } catch (err) {
    showToast(err.message);
  } finally {
    submitEntryBtn.disabled = false;
    imageInput.value = '';
  }
});

imagePreviewGrid.addEventListener('click', (e) => {
  const btn = e.target.closest('[data-remove-img]');
  if (!btn) return;
  const idx = Number(btn.dataset.removeImg);
  state.uploadedImages.splice(idx, 1);
  renderImagePreviews();
});

cancelEditBtn.addEventListener('click', resetComposer);

diaryForm.addEventListener('submit', (e) => {
  e.preventDefault();
  const content = entryContent.value.trim();
  if (!content) {
    showToast('Hãy viết vài dòng tâm sự trước khi đăng nhé.');
    return;
  }

  submitEntryBtn.disabled = true;

  if (state.editingId) {
    socket.emit(
      'diary:update',
      {
        id: state.editingId,
        title: entryTitle.value,
        location: entryLocation.value,
        mood: state.selectedMood,
        content,
        images: state.uploadedImages,
      },
      (res) => {
        submitEntryBtn.disabled = false;
        if (!res || !res.ok) {
          showToast((res && res.error) || 'Không thể cập nhật bài viết.');
          return;
        }
        resetComposer();
        showToast('Đã cập nhật trang nhật ký.');
      }
    );
    return;
  }

  socket.emit(
    'diary:create',
    {
      authorName: state.profile.name,
      authorColor: state.profile.color,
      title: entryTitle.value,
      location: entryLocation.value,
      mood: state.selectedMood,
      content,
      images: state.uploadedImages,
      pushEndpoint: currentPushSubscription ? currentPushSubscription.endpoint : null,
    },
    (res) => {
      submitEntryBtn.disabled = false;
      if (!res || !res.ok) {
        showToast((res && res.error) || 'Không thể đăng bài viết.');
        return;
      }
      resetComposer();
      showToast('Đã gửi trang nhật ký!');
    }
  );
});

searchInput.addEventListener('input', () => {
  state.search = searchInput.value;
  renderTimeline();
});
authorFilter.addEventListener('change', () => {
  state.authorFilter = authorFilter.value;
  renderTimeline();
});
moodFilter.addEventListener('change', () => {
  state.moodFilter = moodFilter.value;
  renderTimeline();
});

timeline.addEventListener('click', (e) => {
  const reactBtn = e.target.closest('[data-react-entry]');
  if (reactBtn) {
    socket.emit('diary:react', {
      entryId: reactBtn.dataset.reactEntry,
      emoji: reactBtn.dataset.emoji,
      userName: state.profile.name,
    });
    return;
  }

  const editBtn = e.target.closest('[data-edit-entry]');
  if (editBtn) {
    const entry = state.entries.find((item) => item.id === editBtn.dataset.editEntry);
    if (!entry) return;
    state.editingId = entry.id;
    state.selectedMood = entry.mood || MOODS[0];
    state.uploadedImages = [...(entry.images || [])];
    entryTitle.value = entry.title || '';
    entryLocation.value = entry.location || '';
    entryContent.value = entry.content || '';
    composerTitleHeading.textContent = 'Chỉnh sửa trang nhật ký';
    submitEntryBtn.textContent = 'Lưu thay đổi ✓';
    cancelEditBtn.classList.remove('hidden');
    if (state.composerCollapsed) {
      state.composerCollapsed = false;
      diaryForm.classList.remove('hidden');
      toggleComposerBtn.textContent = 'Thu gọn';
    }
    renderMoodControls();
    renderImagePreviews();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    entryContent.focus();
    return;
  }

  const delBtn = e.target.closest('[data-del-entry]');
  if (delBtn) {
    if (!window.confirm('Bạn có chắc muốn xóa trang nhật ký này không?')) return;
    socket.emit('diary:delete', { id: delBtn.dataset.delEntry });
    return;
  }

  const delCommentBtn = e.target.closest('[data-del-comment]');
  if (delCommentBtn) {
    socket.emit('diary:delete_comment', {
      entryId: delCommentBtn.dataset.entry,
      commentId: delCommentBtn.dataset.delComment,
    });
    return;
  }

  const zoomImg = e.target.closest('[data-zoom-src]');
  if (zoomImg) {
    lightboxImg.src = zoomImg.dataset.zoomSrc;
    lightbox.classList.remove('hidden');
  }
});

timeline.addEventListener('submit', (e) => {
  const form = e.target.closest('[data-comment-form]');
  if (!form) return;
  e.preventDefault();
  const input = form.querySelector('input');
  const text = input.value.trim();
  if (!text) return;

  socket.emit(
    'diary:comment',
    {
      entryId: form.dataset.commentForm,
      authorName: state.profile.name,
      authorColor: state.profile.color,
      text,
      pushEndpoint: currentPushSubscription ? currentPushSubscription.endpoint : null,
    },
    (res) => {
      if (res && res.ok) {
        input.value = '';
      }
    }
  );
});

lightboxClose.addEventListener('click', () => lightbox.classList.add('hidden'));
lightbox.addEventListener('click', (e) => {
  if (e.target === lightbox) lightbox.classList.add('hidden');
});

// Socket.IO Real-Time handlers
socket.on('connect', () => {
  connDot.className = 'status-dot online';
  connText.textContent = 'Đang kết nối trực tuyến';
  socket.emit('user:join', state.profile);
});

socket.on('disconnect', () => {
  connDot.className = 'status-dot offline';
  connText.textContent = 'Mất kết nối, đang thử lại...';
});

socket.on('diary:init', (data) => {
  state.entries = data.entries || [];
  state.presence = data.presence || [];
  renderPresence();
  renderTimeline();
});

socket.on('presence:update', (presence) => {
  state.presence = presence || [];
  renderPresence();
});

socket.on('diary:peer_typing', (payload) => {
  if (!payload || !payload.socketId) return;
  if (payload.isWriting) {
    state.peerDrafts.set(payload.socketId, payload);
  } else {
    state.peerDrafts.delete(payload.socketId);
  }
  renderLivePeers();
});

socket.on('diary:created', (entry) => {
  state.entries.unshift(entry);
  renderTimeline();
  if (entry.authorName !== state.profile.name) {
    playSoftChime();
    showToast(`📖 ${entry.authorName} vừa viết một trang nhật ký mới!`);
    if (window.desktopApp && window.desktopApp.isDesktop) {
      const snippet = entry.title ? `${entry.title}: ${entry.content}` : entry.content;
      window.desktopApp.notify({
        title: `📖 ${entry.authorName} vừa viết nhật ký mới`,
        body: String(snippet || '').slice(0, 120),
      });
    }
  }
});

socket.on('diary:updated', (entry) => {
  const idx = state.entries.findIndex((e) => e.id === entry.id);
  if (idx !== -1) {
    state.entries[idx] = entry;
    renderTimeline();
  }
});

socket.on('diary:deleted', ({ id }) => {
  state.entries = state.entries.filter((e) => e.id !== id);
  renderTimeline();
});

socket.on('diary:reacted', ({ entryId, reactions }) => {
  const entry = state.entries.find((e) => e.id === entryId);
  if (entry) {
    entry.reactions = reactions;
    renderTimeline();
  }
});

socket.on('diary:commented', ({ entryId, comment }) => {
  const entry = state.entries.find((e) => e.id === entryId);
  if (entry) {
    if (!Array.isArray(entry.comments)) entry.comments = [];
    entry.comments.push(comment);
    renderTimeline();
    if (comment.authorName !== state.profile.name) {
      playSoftChime();
      showToast(`💬 ${comment.authorName} vừa hồi âm một trang nhật ký`);
      if (window.desktopApp && window.desktopApp.isDesktop) {
        window.desktopApp.notify({
          title: `💬 ${comment.authorName} vừa hồi âm`,
          body: String(comment.text || '').slice(0, 120),
        });
      }
    }
  }
});

socket.on('diary:comment_deleted', ({ entryId, commentId }) => {
  const entry = state.entries.find((e) => e.id === entryId);
  if (entry && Array.isArray(entry.comments)) {
    entry.comments = entry.comments.filter((c) => c.id !== commentId);
    renderTimeline();
  }
});

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && !socket.connected) {
    socket.connect();
  }
});

// Init UI
todaySubtitle.textContent = new Date().toLocaleDateString('vi-VN', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});
renderProfileUI();
renderSoundUI();
renderMoodControls();
initPwaAndPush();
