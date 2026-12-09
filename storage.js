const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { getSupabase } = require('./supabaseClient');

const DATA_DIR = path.join(__dirname, 'data');
const DATA_FILE = path.join(DATA_DIR, 'diary.json');
const UPLOADS_DIR = path.join(__dirname, 'uploads');
const BUCKET_NAME = process.env.SUPABASE_BUCKET || 'diary-images';

function ensureDirs() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  if (!fs.existsSync(DATA_FILE)) {
    fs.writeFileSync(DATA_FILE, JSON.stringify({ entries: [] }, null, 2), 'utf8');
  }
}

function readLocalStore() {
  ensureDirs();
  try {
    const raw = fs.readFileSync(DATA_FILE, 'utf8');
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed.entries) ? parsed : { entries: [] };
  } catch (err) {
    console.error('Failed to read diary store, resetting empty list:', err);
    return { entries: [] };
  }
}

function writeLocalStore(store) {
  ensureDirs();
  const tmpFile = `${DATA_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpFile, DATA_FILE);
}

function makeId() {
  return `${Date.now()}-${crypto.randomBytes(4).toString('hex')}`;
}

function rowToEntry(row) {
  if (!row) return null;
  return {
    id: row.id,
    authorName: row.author_name || 'Ẩn danh',
    authorColor: row.author_color || '#c06c5b',
    title: row.title || '',
    content: row.content || '',
    mood: row.mood && row.mood.key ? row.mood : { key: 'peaceful', emoji: '🌿', label: 'Bình yên' },
    location: row.location || '',
    images: Array.isArray(row.images) ? row.images : [],
    reactions: row.reactions && typeof row.reactions === 'object' ? row.reactions : {},
    comments: Array.isArray(row.comments) ? row.comments : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at || null,
  };
}

function entryToRow(entry) {
  return {
    id: entry.id,
    author_name: entry.authorName,
    author_color: entry.authorColor,
    title: entry.title,
    content: entry.content,
    mood: entry.mood,
    location: entry.location,
    images: entry.images,
    reactions: entry.reactions,
    comments: entry.comments,
    created_at: entry.createdAt,
    updated_at: entry.updatedAt,
  };
}

async function initStorage() {
  const sb = getSupabase();
  if (!sb) {
    ensureDirs();
    return;
  }
  const { error } = await sb.from('diary_entries').select('id').limit(1);
  if (error) {
    console.error('Supabase diary_entries check failed (did you run supabase/schema.sql?):', error.message);
  }
}

async function listEntries() {
  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    return store.entries.sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));
  }
  const { data, error } = await sb
    .from('diary_entries')
    .select('*')
    .order('created_at', { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map(rowToEntry);
}

async function createEntry({ authorName, authorColor, title, content, mood, location, images }) {
  const entry = {
    id: makeId(),
    authorName: String(authorName || 'Ẩn danh').trim().slice(0, 40),
    authorColor: authorColor || '#c06c5b',
    title: String(title || '').trim().slice(0, 140),
    content: String(content || '').trim(),
    mood: mood && mood.key ? mood : { key: 'peaceful', emoji: '🌿', label: 'Bình yên' },
    location: String(location || '').trim().slice(0, 80),
    images: Array.isArray(images) ? images.slice(0, 6) : [],
    reactions: {},
    comments: [],
    createdAt: new Date().toISOString(),
    updatedAt: null,
  };

  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    store.entries.unshift(entry);
    writeLocalStore(store);
    return entry;
  }

  const { data, error } = await sb
    .from('diary_entries')
    .insert(entryToRow(entry))
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToEntry(data);
}

async function updateEntry(id, { title, content, mood, location, images }) {
  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    const idx = store.entries.findIndex((e) => e.id === id);
    if (idx === -1) return null;

    const existing = store.entries[idx];
    const updated = {
      ...existing,
      title: title !== undefined ? String(title).trim().slice(0, 140) : existing.title,
      content: content !== undefined ? String(content).trim() : existing.content,
      mood: mood && mood.key ? mood : existing.mood,
      location: location !== undefined ? String(location).trim().slice(0, 80) : existing.location,
      images: Array.isArray(images) ? images.slice(0, 6) : existing.images,
      updatedAt: new Date().toISOString(),
    };
    store.entries[idx] = updated;
    writeLocalStore(store);
    return updated;
  }

  const { data: existingRow, error: findErr } = await sb
    .from('diary_entries')
    .select('*')
    .eq('id', id)
    .maybeSingle();
  if (findErr || !existingRow) return null;

  const existing = rowToEntry(existingRow);
  const patch = {
    title: title !== undefined ? String(title).trim().slice(0, 140) : existing.title,
    content: content !== undefined ? String(content).trim() : existing.content,
    mood: mood && mood.key ? mood : existing.mood,
    location: location !== undefined ? String(location).trim().slice(0, 80) : existing.location,
    images: Array.isArray(images) ? images.slice(0, 6) : existing.images,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await sb
    .from('diary_entries')
    .update(patch)
    .eq('id', id)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToEntry(data);
}

async function deleteEntry(id) {
  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    const idx = store.entries.findIndex((e) => e.id === id);
    if (idx === -1) return false;
    store.entries.splice(idx, 1);
    writeLocalStore(store);
    return true;
  }

  const { data, error } = await sb
    .from('diary_entries')
    .delete()
    .eq('id', id)
    .select('id');
  if (error) throw new Error(error.message);
  return Array.isArray(data) && data.length > 0;
}

async function toggleReaction(entryId, emoji, userName) {
  const cleanUser = String(userName || 'Ẩn danh').trim().slice(0, 40);
  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    const entry = store.entries.find((e) => e.id === entryId);
    if (!entry) return null;

    if (!entry.reactions || typeof entry.reactions !== 'object') entry.reactions = {};
    const users = Array.isArray(entry.reactions[emoji]) ? entry.reactions[emoji] : [];
    const existingIdx = users.indexOf(cleanUser);
    if (existingIdx >= 0) users.splice(existingIdx, 1);
    else users.push(cleanUser);

    if (users.length === 0) delete entry.reactions[emoji];
    else entry.reactions[emoji] = users;

    writeLocalStore(store);
    return entry;
  }

  const { data: row, error: findErr } = await sb
    .from('diary_entries')
    .select('*')
    .eq('id', entryId)
    .maybeSingle();
  if (findErr || !row) return null;

  const entry = rowToEntry(row);
  const reactions = entry.reactions && typeof entry.reactions === 'object' ? { ...entry.reactions } : {};
  const users = Array.isArray(reactions[emoji]) ? [...reactions[emoji]] : [];
  const existingIdx = users.indexOf(cleanUser);
  if (existingIdx >= 0) users.splice(existingIdx, 1);
  else users.push(cleanUser);

  if (users.length === 0) delete reactions[emoji];
  else reactions[emoji] = users;

  const { data, error } = await sb
    .from('diary_entries')
    .update({ reactions })
    .eq('id', entryId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToEntry(data);
}

async function addComment(entryId, { authorName, authorColor, text }) {
  const cleanText = String(text || '').trim();
  if (!cleanText) return null;

  const comment = {
    id: makeId(),
    authorName: String(authorName || 'Ẩn danh').trim().slice(0, 40),
    authorColor: authorColor || '#4f7a65',
    text: cleanText.slice(0, 1000),
    createdAt: new Date().toISOString(),
  };

  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    const entry = store.entries.find((e) => e.id === entryId);
    if (!entry) return null;
    if (!Array.isArray(entry.comments)) entry.comments = [];
    entry.comments.push(comment);
    writeLocalStore(store);
    return { entry, comment };
  }

  const { data: row, error: findErr } = await sb
    .from('diary_entries')
    .select('*')
    .eq('id', entryId)
    .maybeSingle();
  if (findErr || !row) return null;

  const entry = rowToEntry(row);
  const comments = Array.isArray(entry.comments) ? [...entry.comments, comment] : [comment];

  const { data, error } = await sb
    .from('diary_entries')
    .update({ comments })
    .eq('id', entryId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return { entry: rowToEntry(data), comment };
}

async function deleteComment(entryId, commentId) {
  const sb = getSupabase();
  if (!sb) {
    const store = readLocalStore();
    const entry = store.entries.find((e) => e.id === entryId);
    if (!entry || !Array.isArray(entry.comments)) return null;
    const idx = entry.comments.findIndex((c) => c.id === commentId);
    if (idx === -1) return null;
    entry.comments.splice(idx, 1);
    writeLocalStore(store);
    return entry;
  }

  const { data: row, error: findErr } = await sb
    .from('diary_entries')
    .select('*')
    .eq('id', entryId)
    .maybeSingle();
  if (findErr || !row) return null;

  const entry = rowToEntry(row);
  const comments = Array.isArray(entry.comments) ? entry.comments : [];
  const nextComments = comments.filter((c) => c.id !== commentId);
  if (nextComments.length === comments.length) return null;

  const { data, error } = await sb
    .from('diary_entries')
    .update({ comments: nextComments })
    .eq('id', entryId)
    .select('*')
    .single();
  if (error) throw new Error(error.message);
  return rowToEntry(data);
}

async function uploadImageToCloud(file) {
  const sb = getSupabase();
  if (!sb) {
    return `/uploads/${file.filename}`;
  }
  const ext = path.extname(file.originalname || '').toLowerCase() || '.jpg';
  const safeExt = ['.jpg', '.jpeg', '.png', '.gif', '.webp'].includes(ext) ? ext : '.jpg';
  const objectPath = `${Date.now()}-${crypto.randomBytes(4).toString('hex')}${safeExt}`;

  const { error } = await sb.storage
    .from(BUCKET_NAME)
    .upload(objectPath, file.buffer, {
      contentType: file.mimetype || 'image/jpeg',
      upsert: false,
    });
  if (error) throw new Error(`Upload ảnh thất bại: ${error.message}`);

  const { data } = sb.storage.from(BUCKET_NAME).getPublicUrl(objectPath);
  return data.publicUrl;
}

module.exports = {
  UPLOADS_DIR,
  ensureDirs,
  initStorage,
  listEntries,
  createEntry,
  updateEntry,
  deleteEntry,
  toggleReaction,
  addComment,
  deleteComment,
  uploadImageToCloud,
};
