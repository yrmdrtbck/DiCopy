const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { v4: uuidv4 } = require('uuid');

const USERS_FILE = path.join(__dirname, 'users.json');
const SETTINGS_FILE = path.join(__dirname, 'settings.json');

// Default permissions schema
const DEFAULT_PERMISSIONS = {
    read: true,
    upload: true,
    rename: true,
    move: true,
    delete: false,
    mkdir: true
};

// Default policy for unauthenticated / guest visitors
const DEFAULT_GUEST_POLICY = {
    permissions: {
        read: true,
        upload: true,
        rename: false,
        move: false,
        mkdir: false,
        delete: false
    },
    accessMode: 'all', // 'all' | 'whitelist' | 'blacklist'
    paths: [] // e.g. ['/diğerleri'] or ['/public']
};

// In-memory active sessions: token -> { user, expiresAt }
const sessions = new Map();
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

// Helper to normalize path
function normalizePath(p) {
    if (!p || typeof p !== 'string') return '/';
    let clean = p.trim().replace(/\\/g, '/');
    try {
        clean = decodeURIComponent(clean);
    } catch (e) {}
    if (!clean.startsWith('/')) clean = '/' + clean;
    clean = clean.replace(/\/+/g, '/');
    if (clean.length > 1 && clean.endsWith('/')) {
        clean = clean.slice(0, -1);
    }
    return clean;
}

// ── Settings & Guest Policy Storage ──
function loadSettings() {
    try {
        if (!fs.existsSync(SETTINGS_FILE)) {
            const initial = { guestPolicy: DEFAULT_GUEST_POLICY };
            fs.writeFileSync(SETTINGS_FILE, JSON.stringify(initial, null, 2), 'utf8');
            return initial;
        }
        const data = fs.readFileSync(SETTINGS_FILE, 'utf8');
        return JSON.parse(data) || { guestPolicy: DEFAULT_GUEST_POLICY };
    } catch (e) {
        console.error('[DiCopy] Failed to load settings.json:', e);
        return { guestPolicy: DEFAULT_GUEST_POLICY };
    }
}

function saveSettings(settings) {
    try {
        fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settings, null, 2), 'utf8');
    } catch (e) {
        console.error('[DiCopy] Failed to save settings.json:', e);
        throw new Error('Failed to save settings file');
    }
}

function getGuestPolicy() {
    const settings = loadSettings();
    const gp = settings.guestPolicy || DEFAULT_GUEST_POLICY;
    return {
        role: 'guest',
        permissions: { ...DEFAULT_GUEST_POLICY.permissions, ...(gp.permissions || {}) },
        accessMode: gp.accessMode || 'all',
        paths: Array.isArray(gp.paths) ? gp.paths.map(normalizePath).filter(Boolean) : []
    };
}

function updateGuestPolicy({ permissions, accessMode, paths }) {
    const settings = loadSettings();
    const current = settings.guestPolicy || DEFAULT_GUEST_POLICY;

    if (permissions && typeof permissions === 'object') {
        current.permissions = {
            read: permissions.read !== undefined ? Boolean(permissions.read) : current.permissions.read,
            upload: permissions.upload !== undefined ? Boolean(permissions.upload) : current.permissions.upload,
            rename: permissions.rename !== undefined ? Boolean(permissions.rename) : current.permissions.rename,
            move: permissions.move !== undefined ? Boolean(permissions.move) : current.permissions.move,
            delete: permissions.delete !== undefined ? Boolean(permissions.delete) : current.permissions.delete,
            mkdir: permissions.mkdir !== undefined ? Boolean(permissions.mkdir) : current.permissions.mkdir
        };
    }

    if (accessMode && ['all', 'whitelist', 'blacklist'].includes(accessMode)) {
        current.accessMode = accessMode;
    }

    if (paths !== undefined && Array.isArray(paths)) {
        current.paths = paths.map(normalizePath).filter(Boolean);
    }

    settings.guestPolicy = current;
    saveSettings(settings);
    return getGuestPolicy();
}

// ── Path & File Access Control Logic ──
function isPathAccessible(targetPath, policy) {
    if (!policy) return true;
    if (policy.role === 'admin') return true;

    const normTarget = normalizePath(targetPath);
    const accessMode = policy.accessMode || 'all';
    const paths = (policy.paths || []).map(normalizePath).filter(Boolean);

    if (accessMode === 'all' || paths.length === 0) {
        return true;
    }

    if (accessMode === 'blacklist') {
        // If target is in blacklist or inside a blacklisted folder, deny access
        for (const bPath of paths) {
            if (normTarget === bPath || normTarget.startsWith(bPath + '/')) {
                return false;
            }
        }
        return true;
    }

    if (accessMode === 'whitelist') {
        // Allow if target is in whitelist or inside whitelist path
        for (const wPath of paths) {
            if (normTarget === wPath || normTarget.startsWith(wPath + '/')) {
                return true;
            }
            // Allow parent navigation path to reach whitelist item
            if (wPath.startsWith(normTarget === '/' ? '/' : normTarget + '/')) {
                return true;
            }
        }
        return false;
    }

    return true;
}

// Check if a path can be modified / uploaded into / created into (Strict check without parent navigation allowance)
function isPathWritable(targetPath, policy) {
    if (!policy) return true;
    if (policy.role === 'admin') return true;

    const normTarget = normalizePath(targetPath);
    const accessMode = policy.accessMode || 'all';
    const paths = (policy.paths || []).map(normalizePath).filter(Boolean);

    if (accessMode === 'all' || paths.length === 0) {
        return true;
    }

    if (accessMode === 'blacklist') {
        for (const bPath of paths) {
            if (normTarget === bPath || normTarget.startsWith(bPath + '/')) {
                return false;
            }
        }
        return true;
    }

    if (accessMode === 'whitelist') {
        // Must be explicitly in whitelist or a subfolder of a whitelisted directory
        for (const wPath of paths) {
            if (normTarget === wPath || normTarget.startsWith(wPath + '/')) {
                return true;
            }
        }
        return false;
    }

    return true;
}

function isFileAccessible(file, policy) {
    if (!file) return false;
    if (!policy || policy.role === 'admin') return true;

    const fileFolder = normalizePath(file.folder || '/');
    const fullFilePath = normalizePath(fileFolder === '/' ? `/${file.filename}` : `${fileFolder}/${file.filename}`);

    const accessMode = policy.accessMode || 'all';
    const paths = (policy.paths || []).map(normalizePath).filter(Boolean);

    if (accessMode === 'all' || paths.length === 0) {
        return true;
    }

    if (accessMode === 'blacklist') {
        for (const bPath of paths) {
            if (fileFolder === bPath || fileFolder.startsWith(bPath + '/') || fullFilePath === bPath) {
                return false;
            }
        }
        return true;
    }

    if (accessMode === 'whitelist') {
        for (const wPath of paths) {
            if (fileFolder === wPath || fileFolder.startsWith(wPath + '/') || fullFilePath === wPath) {
                return true;
            }
        }
        return false;
    }

    return true;
}

// ── Helper to load users safely ──
function loadUsers() {
    try {
        if (!fs.existsSync(USERS_FILE)) {
            fs.writeFileSync(USERS_FILE, JSON.stringify([], null, 2), 'utf8');
            return [];
        }
        const data = fs.readFileSync(USERS_FILE, 'utf8');
        return JSON.parse(data) || [];
    } catch (e) {
        console.error('[DiCopy Users] Failed to load users.json:', e);
        return [];
    }
}

// Helper to save users safely
function saveUsers(users) {
    try {
        fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2), 'utf8');
    } catch (e) {
        console.error('[DiCopy Users] Failed to save users.json:', e);
        throw new Error('Failed to save user database');
    }
}

// Secure password hashing
function hashPassword(password, salt = null) {
    if (!salt) {
        salt = crypto.randomBytes(16).toString('hex');
    }
    const hash = crypto.scryptSync(password, salt, 64).toString('hex');
    return { hash, salt };
}

function verifyPassword(password, storedHash, salt) {
    if (!password || !storedHash || !salt) return false;
    const { hash } = hashPassword(password, salt);
    try {
        const hashBuf = Buffer.from(hash, 'hex');
        const storedBuf = Buffer.from(storedHash, 'hex');
        if (hashBuf.length !== storedBuf.length) return false;
        return crypto.timingSafeEqual(hashBuf, storedBuf);
    } catch (e) {
        return false;
    }
}

// ── Admin Verification ──
function verifyAdmin(password) {
    const adminPw = process.env.ADMIN_PASSWORD || 'admin123';
    if (!password || !adminPw) return false;
    return password === adminPw;
}

// ── User CRUD ──
function getAllUsers() {
    const users = loadUsers();
    return users.map(u => ({
        id: u.id,
        username: u.username,
        permissions: { ...DEFAULT_PERMISSIONS, ...(u.permissions || {}) },
        accessMode: u.accessMode || 'all',
        paths: Array.isArray(u.paths) ? u.paths.map(normalizePath).filter(Boolean) : [],
        isActive: u.isActive !== false,
        createdAt: u.createdAt || new Date().toISOString()
    }));
}

function getUserById(id) {
    const users = loadUsers();
    const u = users.find(x => x.id === id);
    if (!u) return null;
    return {
        id: u.id,
        username: u.username,
        permissions: { ...DEFAULT_PERMISSIONS, ...(u.permissions || {}) },
        accessMode: u.accessMode || 'all',
        paths: Array.isArray(u.paths) ? u.paths.map(normalizePath).filter(Boolean) : [],
        isActive: u.isActive !== false,
        createdAt: u.createdAt
    };
}

function getUserByUsername(username) {
    if (!username) return null;
    const users = loadUsers();
    const normalized = username.trim().toLowerCase();
    return users.find(x => x.username.toLowerCase() === normalized) || null;
}

function createUser({ username, password, permissions = {}, accessMode = 'all', paths = [], isActive = true }) {
    if (!username || !username.trim()) {
        throw new Error('Username is required');
    }
    if (!password || password.length < 4) {
        throw new Error('Password must be at least 4 characters long');
    }

    const cleanUsername = username.trim();
    if (getUserByUsername(cleanUsername)) {
        throw new Error(`Username "${cleanUsername}" is already in use`);
    }

    const users = loadUsers();
    const { hash, salt } = hashPassword(password);

    const newUser = {
        id: uuidv4(),
        username: cleanUsername,
        passwordHash: hash,
        salt,
        permissions: {
            read: permissions.read !== undefined ? Boolean(permissions.read) : true,
            upload: permissions.upload !== undefined ? Boolean(permissions.upload) : true,
            rename: permissions.rename !== undefined ? Boolean(permissions.rename) : true,
            move: permissions.move !== undefined ? Boolean(permissions.move) : true,
            delete: permissions.delete !== undefined ? Boolean(permissions.delete) : false,
            mkdir: permissions.mkdir !== undefined ? Boolean(permissions.mkdir) : true
        },
        accessMode: ['all', 'whitelist', 'blacklist'].includes(accessMode) ? accessMode : 'all',
        paths: Array.isArray(paths) ? paths.map(normalizePath).filter(Boolean) : [],
        isActive: Boolean(isActive),
        createdAt: new Date().toISOString()
    };

    users.push(newUser);
    saveUsers(users);

    return {
        id: newUser.id,
        username: newUser.username,
        permissions: newUser.permissions,
        accessMode: newUser.accessMode,
        paths: newUser.paths,
        isActive: newUser.isActive,
        createdAt: newUser.createdAt
    };
}

function updateUser(id, { password, permissions, accessMode, paths, isActive }) {
    const users = loadUsers();
    const idx = users.findIndex(u => u.id === id);
    if (idx === -1) {
        throw new Error('User not found');
    }

    const user = users[idx];

    if (password && password.trim()) {
        if (password.length < 4) {
            throw new Error('Password must be at least 4 characters long');
        }
        const { hash, salt } = hashPassword(password.trim());
        user.passwordHash = hash;
        user.salt = salt;
    }

    if (permissions && typeof permissions === 'object') {
        user.permissions = {
            read: permissions.read !== undefined ? Boolean(permissions.read) : user.permissions.read,
            upload: permissions.upload !== undefined ? Boolean(permissions.upload) : user.permissions.upload,
            rename: permissions.rename !== undefined ? Boolean(permissions.rename) : user.permissions.rename,
            move: permissions.move !== undefined ? Boolean(permissions.move) : user.permissions.move,
            delete: permissions.delete !== undefined ? Boolean(permissions.delete) : user.permissions.delete,
            mkdir: permissions.mkdir !== undefined ? Boolean(permissions.mkdir) : user.permissions.mkdir
        };
    }

    if (accessMode && ['all', 'whitelist', 'blacklist'].includes(accessMode)) {
        user.accessMode = accessMode;
    }

    if (paths !== undefined && Array.isArray(paths)) {
        user.paths = paths.map(normalizePath).filter(Boolean);
    }

    if (isActive !== undefined) {
        user.isActive = Boolean(isActive);
    }

    users[idx] = user;
    saveUsers(users);

    // Update in-memory session user object if active
    for (const [token, session] of sessions.entries()) {
        if (session.user && session.user.id === id) {
            session.user.permissions = user.permissions;
            session.user.accessMode = user.accessMode;
            session.user.paths = user.paths;
            session.user.isActive = user.isActive;
        }
    }

    return {
        id: user.id,
        username: user.username,
        permissions: user.permissions,
        accessMode: user.accessMode,
        paths: user.paths,
        isActive: user.isActive,
        createdAt: user.createdAt
    };
}

function deleteUser(id) {
    const users = loadUsers();
    const filtered = users.filter(u => u.id !== id);
    if (filtered.length === users.length) {
        throw new Error('User to delete not found');
    }
    saveUsers(filtered);

    // Invalidate any sessions of this user
    for (const [token, session] of sessions.entries()) {
        if (session.user && session.user.id === id) {
            sessions.delete(token);
        }
    }

    return true;
}

function verifyUser(username, password) {
    const user = getUserByUsername(username);
    if (!user) return null;
    if (user.isActive === false) {
        throw new Error('This user account has been disabled');
    }

    const ok = verifyPassword(password, user.passwordHash, user.salt);
    if (!ok) return null;

    return {
        id: user.id,
        username: user.username,
        role: 'user',
        permissions: { ...DEFAULT_PERMISSIONS, ...(user.permissions || {}) },
        accessMode: user.accessMode || 'all',
        paths: Array.isArray(user.paths) ? user.paths.map(normalizePath).filter(Boolean) : [],
        isActive: user.isActive !== false
    };
}

// ── Session Management ──
function createSession(userOrAdmin) {
    const token = crypto.randomBytes(32).toString('hex');
    const expiresAt = Date.now() + SESSION_TTL_MS;

    sessions.set(token, {
        user: userOrAdmin,
        expiresAt
    });

    return { token, user: userOrAdmin, expiresAt };
}

function getSession(token) {
    if (!token || typeof token !== 'string') return null;
    const session = sessions.get(token);
    if (!session) return null;

    if (Date.now() > session.expiresAt) {
        sessions.delete(token);
        return null;
    }

    return session.user;
}

function revokeSession(token) {
    if (token) {
        sessions.delete(token);
    }
    return true;
}

function hasAnyUsers() {
    const users = loadUsers();
    return users.length > 0;
}

module.exports = {
    DEFAULT_PERMISSIONS,
    DEFAULT_GUEST_POLICY,
    getGuestPolicy,
    updateGuestPolicy,
    isPathAccessible,
    isPathWritable,
    isFileAccessible,
    verifyAdmin,
    getAllUsers,
    getUserById,
    getUserByUsername,
    createUser,
    updateUser,
    deleteUser,
    verifyUser,
    createSession,
    getSession,
    revokeSession,
    hasAnyUsers
};
