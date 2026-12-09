const fs = require('fs');
const path = require('path');
const webpush = require('web-push');
const { getSupabase } = require('./supabaseClient');

const DATA_DIR = path.join(__dirname, 'data');
const VAPID_FILE = path.join(DATA_DIR, 'vapid.json');
const SUBS_FILE = path.join(DATA_DIR, 'subscriptions.json');

let vapidKeys = null;

function ensureDataDir() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

async function initPush() {
  const sb = getSupabase();
  if (!sb) {
    ensureDataDir();
    if (fs.existsSync(VAPID_FILE)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(VAPID_FILE, 'utf8'));
        if (parsed && parsed.publicKey && parsed.privateKey) {
          vapidKeys = parsed;
        }
      } catch {
        vapidKeys = null;
      }
    }
    if (!vapidKeys) {
      vapidKeys = webpush.generateVAPIDKeys();
      fs.writeFileSync(VAPID_FILE, JSON.stringify(vapidKeys, null, 2), 'utf8');
    }

    webpush.setVapidDetails(
      'mailto:shared-diary@localhost.local',
      vapidKeys.publicKey,
      vapidKeys.privateKey
    );

    if (!fs.existsSync(SUBS_FILE)) {
      fs.writeFileSync(SUBS_FILE, JSON.stringify({ subscriptions: [] }, null, 2), 'utf8');
    }
    return vapidKeys;
  }

  try {
    const { data } = await sb
      .from('app_settings')
      .select('value')
      .eq('key', 'vapid')
      .maybeSingle();
    if (data && data.value && data.value.publicKey && data.value.privateKey) {
      vapidKeys = data.value;
    }
  } catch {
    vapidKeys = null;
  }

  if (!vapidKeys) {
    vapidKeys = webpush.generateVAPIDKeys();
    await sb.from('app_settings').upsert({
      key: 'vapid',
      value: vapidKeys,
      updated_at: new Date().toISOString(),
    });
  }

  webpush.setVapidDetails(
    'mailto:shared-diary@localhost.local',
    vapidKeys.publicKey,
    vapidKeys.privateKey
  );
  return vapidKeys;
}

async function getPublicKey() {
  if (!vapidKeys) await initPush();
  return vapidKeys.publicKey;
}

async function readSubscriptions() {
  const sb = getSupabase();
  if (!sb) {
    ensureDataDir();
    try {
      const parsed = JSON.parse(fs.readFileSync(SUBS_FILE, 'utf8'));
      return Array.isArray(parsed.subscriptions) ? parsed.subscriptions : [];
    } catch {
      return [];
    }
  }
  const { data, error } = await sb.from('push_subscriptions').select('*');
  if (error) return [];
  return (data || []).map((row) => ({
    endpoint: row.endpoint,
    userName: row.user_name,
    subscription: row.subscription,
    updatedAt: row.updated_at,
  }));
}

function writeLocalSubscriptions(list) {
  ensureDataDir();
  const tmp = `${SUBS_FILE}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ subscriptions: list }, null, 2), 'utf8');
  fs.renameSync(tmp, SUBS_FILE);
}

async function saveSubscription(subscription, userName) {
  if (!subscription || !subscription.endpoint) return false;
  const cleanName = String(userName || 'Ẩn danh').trim().slice(0, 40);
  const sb = getSupabase();
  if (!sb) {
    const list = await readSubscriptions();
    const idx = list.findIndex((item) => item.endpoint === subscription.endpoint);
    const record = {
      endpoint: subscription.endpoint,
      userName: cleanName,
      subscription,
      updatedAt: new Date().toISOString(),
    };
    if (idx >= 0) list[idx] = record;
    else list.push(record);
    writeLocalSubscriptions(list);
    return true;
  }

  const { error } = await sb.from('push_subscriptions').upsert({
    endpoint: subscription.endpoint,
    user_name: cleanName,
    subscription,
    updated_at: new Date().toISOString(),
  });
  return !error;
}

async function removeSubscription(endpoint) {
  if (!endpoint) return false;
  const sb = getSupabase();
  if (!sb) {
    const list = await readSubscriptions();
    const filtered = list.filter((item) => item.endpoint !== endpoint);
    writeLocalSubscriptions(filtered);
    return filtered.length !== list.length;
  }
  const { error } = await sb.from('push_subscriptions').delete().eq('endpoint', endpoint);
  return !error;
}

async function sendToSubscriptions(targets, payload) {
  if (!vapidKeys) await initPush();
  const body = JSON.stringify(payload);
  const deadEndpoints = new Set();

  await Promise.all(
    targets.map(async (item) => {
      try {
        await webpush.sendNotification(item.subscription, body);
      } catch (err) {
        if (err && (err.statusCode === 404 || err.statusCode === 410)) {
          deadEndpoints.add(item.endpoint);
        } else {
          console.error('Web Push send error:', err && err.message ? err.message : err);
        }
      }
    })
  );

  if (deadEndpoints.size > 0) {
    for (const ep of deadEndpoints) {
      await removeSubscription(ep);
    }
  }
}

async function notifyPeers({ senderName, senderEndpoint, title, body, tag }) {
  const list = await readSubscriptions();
  const targets = list.filter((item) => {
    if (senderEndpoint && item.endpoint === senderEndpoint) return false;
    if (senderName && item.userName === senderName) return false;
    return true;
  });
  if (targets.length === 0) return 0;

  await sendToSubscriptions(targets, {
    title,
    body,
    tag: tag || 'shared-diary',
    url: '/',
    sentAt: Date.now(),
  });
  return targets.length;
}

async function sendTestNotification(endpoint) {
  const list = await readSubscriptions();
  const target = endpoint ? list.filter((item) => item.endpoint === endpoint) : list;
  if (target.length === 0) return 0;

  await sendToSubscriptions(target, {
    title: '📖 Nhật Ký Chung',
    body: 'Thông báo đẩy đang hoạt động! Bạn sẽ nhận tin ngay cả khi đóng ứng dụng.',
    tag: 'shared-diary-test',
    url: '/',
    sentAt: Date.now(),
  });
  return target.length;
}

module.exports = {
  initPush,
  getPublicKey,
  saveSubscription,
  removeSubscription,
  notifyPeers,
  sendTestNotification,
};
