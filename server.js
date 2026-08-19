const express = require('express');
const cors = require('cors');
const multer = require('multer');
const path = require('path');
const fileManager = require('./fileManager');
const userManager = require('./userManager');

require('dotenv').config();

const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.static('public'));
app.use(express.json());

// Make io available to routes
app.use((req, res, next) => {
    req.io = io;
    next();
});

// Authentication extraction & Effective Access Policy middleware
app.use((req, res, next) => {
    let token = null;
    const authHeader = req.headers['authorization'];
    if (authHeader && authHeader.startsWith('Bearer ')) {
        token = authHeader.slice(7).trim();
    } else if (req.headers['x-auth-token']) {
        token = req.headers['x-auth-token'];
    } else if (req.query && req.query.authToken) {
        token = req.query.authToken;
    }

    req.user = token ? userManager.getSession(token) : null;
    req.authToken = token;

    if (req.user) {
        if (req.user.role === 'admin') {
            req.accessPolicy = {
                role: 'admin',
                username: 'admin',
                permissions: {
                    read: true,
                    upload: true,
                    rename: true,
                    move: true,
                    delete: true,
                    mkdir: true
                },
                accessMode: 'all',
                paths: []
            };
        } else {
            req.accessPolicy = {
                role: 'user',
                username: req.user.username,
                permissions: req.user.permissions || userManager.DEFAULT_PERMISSIONS,
                accessMode: req.user.accessMode || 'all',
                paths: req.user.paths || []
            };
        }
    } else {
        // Guest (Kayıtsız / Public) policy
        const guestPolicy = userManager.getGuestPolicy();
        req.accessPolicy = {
            role: 'guest',
            username: 'guest',
            permissions: guestPolicy.permissions,
            accessMode: guestPolicy.accessMode,
            paths: guestPolicy.paths
        };
    }

    next();
});

// Permission check middleware
function requirePermission(perm) {
    return (req, res, next) => {
        const policy = req.accessPolicy;
        if (!policy) return res.status(403).json({ error: 'Access denied' });

        if (policy.role === 'admin') {
            return next();
        }

        if (perm && (!policy.permissions || !policy.permissions[perm])) {
            if (policy.role === 'guest') {
                return res.status(403).json({
                    error: `This action is restricted for guest visitors: [${perm}]. Please log in with an authorized account.`
                });
            }
            return res.status(403).json({
                error: `You do not have permission for this action: [${perm}]`
            });
        }

        next();
    };
}

// Admin only middleware
function requireAdmin(req, res, next) {
    const user = req.user;
    if (!user || user.role !== 'admin') {
        return res.status(403).json({ error: 'Administrator access required' });
    }
    next();
}

// Configure Multer for temp storage
const upload = multer({ dest: 'uploads/' });

// Helper for MIME types
function getMimeType(filename) {
    const ext = path.extname(filename).toLowerCase();
    const mimeMap = {
        // Audio
        '.mp3':  'audio/mpeg',
        '.wav':  'audio/wav',
        '.ogg':  'audio/ogg',
        '.flac': 'audio/flac',
        '.aac':  'audio/aac',
        '.m4a':  'audio/mp4',
        '.opus': 'audio/ogg',
        '.weba': 'audio/webm',
        '.wma':  'audio/x-ms-wma',
        '.mid':  'audio/midi',
        '.midi': 'audio/midi',

        // Video
        '.mp4':  'video/mp4',
        '.webm': 'video/webm',
        '.mkv':  'video/x-matroska',
        '.mov':  'video/quicktime',
        '.avi':  'video/x-msvideo',
        '.m4v':  'video/mp4',
        '.ogv':  'video/ogg',

        // Images
        '.png':  'image/png',
        '.jpg':  'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.gif':  'image/gif',
        '.webp': 'image/webp',
        '.svg':  'image/svg+xml',
        '.bmp':  'image/bmp',
        '.ico':  'image/x-icon',
        '.avif': 'image/avif',

        // Text & Code
        '.txt':  'text/plain; charset=utf-8',
        '.md':   'text/markdown; charset=utf-8',
        '.json': 'application/json; charset=utf-8',
        '.js':   'text/javascript; charset=utf-8',
        '.css':  'text/css; charset=utf-8',
        '.html': 'text/html; charset=utf-8',
        '.xml':  'application/xml; charset=utf-8',
        '.py':   'text/plain; charset=utf-8',
        '.sh':   'text/plain; charset=utf-8',
        '.bat':  'text/plain; charset=utf-8',
        '.ps1':  'text/plain; charset=utf-8',
        '.c':    'text/plain; charset=utf-8',
        '.cpp':  'text/plain; charset=utf-8',
        '.h':    'text/plain; charset=utf-8',
        '.log':  'text/plain; charset=utf-8',

        // Documents & Archives
        '.pdf':  'application/pdf',
        '.zip':  'application/zip',
        '.tar':  'application/x-tar',
        '.gz':   'application/gzip',
        '.7z':   'application/x-7z-compressed',
        '.rar':  'application/vnd.rar'
    };
    return mimeMap[ext] || 'application/octet-stream';
}

// ── Admin UI Route ──
app.get('/admin', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'admin.html'));
});

// ── Authentication Routes ──

// Admin password login
app.post('/api/auth/admin/login', (req, res) => {
    try {
        const { password } = req.body;
        if (!password) {
            return res.status(400).json({ error: 'Password is required' });
        }

        const ok = userManager.verifyAdmin(password);
        if (!ok) {
            return res.status(401).json({ error: 'Invalid admin password' });
        }

        const session = userManager.createSession({
            role: 'admin',
            username: 'admin',
            permissions: {
                read: true,
                upload: true,
                rename: true,
                move: true,
                delete: true,
                mkdir: true
            }
        });

        res.json({
            success: true,
            token: session.token,
            user: session.user
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// User (or Admin) login
app.post('/api/auth/login', (req, res) => {
    try {
        const { username, password } = req.body;
        if (!username || !password) {
            return res.status(400).json({ error: 'Username and password are required' });
        }

        if (username.trim().toLowerCase() === 'admin') {
            const ok = userManager.verifyAdmin(password);
            if (!ok) return res.status(401).json({ error: 'Invalid admin password' });

            const session = userManager.createSession({
                role: 'admin',
                username: 'admin',
                permissions: {
                    read: true,
                    upload: true,
                    rename: true,
                    move: true,
                    delete: true,
                    mkdir: true
                }
            });

            return res.json({
                success: true,
                token: session.token,
                user: session.user
            });
        }

        const user = userManager.verifyUser(username, password);
        if (!user) {
            return res.status(401).json({ error: 'Invalid username or password' });
        }

        const session = userManager.createSession(user);
        res.json({
            success: true,
            token: session.token,
            user: session.user
        });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// Check current user session
app.get('/api/auth/me', (req, res) => {
    res.json({
        user: req.user || null,
        guestPolicy: userManager.getGuestPolicy(),
        effectivePolicy: req.accessPolicy,
        hasUsers: userManager.hasAnyUsers()
    });
});

// Logout
app.post('/api/auth/logout', (req, res) => {
    if (req.authToken) {
        userManager.revokeSession(req.authToken);
    }
    res.json({ success: true });
});

// ── Admin Guest Policy & User Management Routes ──

// Get Guest Policy
app.get('/api/admin/guest-policy', requireAdmin, (req, res) => {
    try {
        const policy = userManager.getGuestPolicy();
        res.json(policy);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Update Guest Policy
app.put('/api/admin/guest-policy', requireAdmin, (req, res) => {
    try {
        const { permissions, accessMode, paths } = req.body;
        const updated = userManager.updateGuestPolicy({ permissions, accessMode, paths });
        res.json({ success: true, guestPolicy: updated });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// List all users
app.get('/api/admin/users', requireAdmin, (req, res) => {
    try {
        const users = userManager.getAllUsers();
        res.json(users);
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// Create new user
app.post('/api/admin/users', requireAdmin, (req, res) => {
    try {
        const { username, password, permissions, accessMode, paths, isActive } = req.body;
        const newUser = userManager.createUser({ username, password, permissions, accessMode, paths, isActive });
        res.json({ success: true, user: newUser });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// Update user
app.put('/api/admin/users/:id', requireAdmin, (req, res) => {
    try {
        const { password, permissions, accessMode, paths, isActive } = req.body;
        const updated = userManager.updateUser(req.params.id, { password, permissions, accessMode, paths, isActive });
        res.json({ success: true, user: updated });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// Delete user
app.delete('/api/admin/users/:id', requireAdmin, (req, res) => {
    try {
        userManager.deleteUser(req.params.id);
        res.json({ success: true });
    } catch (e) {
        res.status(400).json({ error: e.message });
    }
});

// Admin Stats
app.get('/api/admin/stats', requireAdmin, (req, res) => {
    try {
        const fileStats = fileManager.getStats();
        const users = userManager.getAllUsers();
        const activeUsers = users.filter(u => u.isActive).length;

        res.json({
            ...fileStats,
            totalUsers: users.length,
            activeUsers
        });
    } catch (e) {
        res.status(500).json({ error: e.message });
    }
});

// ── File & Folder Routes ──

// Get files and folders (supports ?folder=/... query or flat list)
app.get('/api/files', requirePermission('read'), (req, res) => {
    try {
        const folder = req.query.folder;
        if (folder !== undefined) {
            const contents = fileManager.getFolderContents(folder, false, req.accessPolicy);
            res.json(contents);
        } else {
            const files = fileManager.getFiles(false, req.accessPolicy);
            res.json(files);
        }
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get all folder paths
app.get('/api/folders', requirePermission('read'), (req, res) => {
    try {
        const folders = fileManager.getFolders(req.accessPolicy);
        res.json(folders);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Create virtual folder
app.post('/api/mkdir', requirePermission('mkdir'), async (req, res) => {
    try {
        const { folder } = req.body;
        if (!folder) return res.status(400).json({ error: 'Folder name is required' });
        if (!userManager.isPathWritable(folder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to create folders in this location' });
        }
        await fileManager.mkdir(folder);
        res.json({ success: true, folder });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Rename a file
app.post('/api/rename', requirePermission('rename'), async (req, res) => {
    try {
        const { id, newName } = req.body;
        if (!id || !newName) return res.status(400).json({ error: 'id and newName are required' });
        const meta = fileManager.getFileMetadata(id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy) || !userManager.isPathWritable(meta.folder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to rename this file' });
        }
        const updated = await fileManager.renameFile(id, newName);
        res.json({ success: true, file: updated });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Move file(s) to another folder
app.post('/api/move', requirePermission('move'), async (req, res) => {
    try {
        const { id, targetFolder } = req.body;
        if (!id || targetFolder === undefined) {
            return res.status(400).json({ error: 'id and targetFolder are required' });
        }
        if (!userManager.isPathWritable(targetFolder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to move to the target folder' });
        }
        const ids = Array.isArray(id) ? id : [id];
        for (const fileId of ids) {
            const meta = fileManager.getFileMetadata(fileId);
            if (meta) {
                if (!userManager.isFileAccessible(meta, req.accessPolicy) || !userManager.isPathWritable(meta.folder, req.accessPolicy)) {
                    return res.status(403).json({ error: `You do not have permission to move "${meta.filename}"` });
                }
            }
        }
        const result = await fileManager.moveFiles(ids, targetFolder);
        res.json({ success: true, ...result });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Delete a folder
app.post('/api/delete-folder', requirePermission('delete'), async (req, res) => {
    try {
        const { folder } = req.body;
        if (!folder) return res.status(400).json({ error: 'Folder path is required' });
        if (!userManager.isPathWritable(folder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to delete this folder' });
        }
        await fileManager.deleteFolder(folder);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Get Server & Storage Stats
app.get('/api/stats', (req, res) => {
    try {
        const stats = fileManager.getStats();
        res.json(stats);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Initialize Upload
app.post('/api/upload/init', requirePermission('upload'), async (req, res) => {
    try {
        const { filename, size, totalChunks, password, folder } = req.body;
        const targetFolder = folder || '/';
        if (!userManager.isPathWritable(targetFolder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to upload files into this folder' });
        }
        const result = await fileManager.initUpload(filename, size, totalChunks, password, targetFolder);
        res.json(result);
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Upload Chunk
app.post('/api/upload/chunk', requirePermission('upload'), upload.single('chunk'), async (req, res) => {
    if (!req.file) return res.status(400).json({ error: 'No chunk uploaded' });

    const { uploadId, chunkIndex, totalChunks } = req.body;

    try {
        const buffer = require('fs').readFileSync(req.file.path);

        await fileManager.uploadChunk(uploadId, chunkIndex, buffer);

        // Cleanup chunk file
        require('fs').unlinkSync(req.file.path);

        res.json({ success: true });
    } catch (error) {
        console.error(error);
        if (req.file) require('fs').unlinkSync(req.file.path);
        res.status(500).json({ error: error.message });
    }
});

// Complete Upload
app.post('/api/upload/complete', requirePermission('upload'), async (req, res) => {
    const { uploadId } = req.body;
    try {
        await fileManager.markUploadComplete(uploadId);
        res.json({ success: true });
    } catch (error) {
        res.status(500).json({ error: error.message });
    }
});

// Prepare Download / Stream Auth
app.post('/api/download/prepare', requirePermission('read'), async (req, res) => {
    const { id, password } = req.body;
    try {
        const meta = fileManager.getFileMetadata(id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to access this file' });
        }
        const token = await fileManager.prepareDownload(id, password);
        res.json({ token, required: !!token });
    } catch (error) {
        res.status(403).json({ error: error.message });
    }
});

// Download a file
app.get('/api/download/:id', requirePermission('read'), async (req, res) => {
    const ac = new AbortController();
    req.on('close', () => {
        if (!res.writableEnded) ac.abort();
    });

    try {
        const meta = fileManager.getFileMetadata(req.params.id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy)) {
            return res.status(403).send('You do not have permission to access this file');
        }

        const token = req.query.token;
        const { filename, buffer } = await fileManager.getFileStream(req.params.id, token, ac.signal);

        res.setHeader('Content-Disposition', `attachment; filename="${encodeURIComponent(filename)}"`);
        res.setHeader('Content-Type', 'application/octet-stream');
        res.send(buffer);
    } catch (error) {
        if (ac.signal.aborted) {
            console.log(`[DiCopy] Client aborted download for file ${req.params.id}`);
            return;
        }
        console.error(error);
        if (!res.headersSent) res.status(500).send('Download failed: ' + error.message);
    }
});

// Raw preview for images, text, code, markdown, pdf
app.get('/api/raw/:id', requirePermission('read'), async (req, res) => {
    const ac = new AbortController();
    req.on('close', () => {
        if (!res.writableEnded) ac.abort();
    });

    try {
        const meta = fileManager.getFileMetadata(req.params.id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy)) {
            return res.status(403).send('You do not have permission to access this file');
        }

        const token = req.query.token;
        const { filename, buffer } = await fileManager.getFileStream(req.params.id, token, ac.signal);

        const mimeType = getMimeType(filename);
        res.setHeader('Content-Type', mimeType);
        res.setHeader('Content-Disposition', `inline; filename="${encodeURIComponent(filename)}"`);
        res.setHeader('Cache-Control', 'private, max-age=3600');
        res.send(buffer);
    } catch (error) {
        if (ac.signal.aborted) {
            console.log(`[DiCopy] Client aborted raw preview for file ${req.params.id}`);
            return;
        }
        console.error(error);
        if (!res.headersSent) res.status(500).send('Preview failed: ' + error.message);
    }
});

// Stream a media file (audio/video) with on-demand chunk streaming & Range support
app.get('/api/stream/:id', requirePermission('read'), async (req, res) => {
    const ac = new AbortController();
    req.on('close', () => {
        if (!res.writableEnded) ac.abort();
    });

    try {
        const meta = fileManager.getFileMetadata(req.params.id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy)) {
            return res.status(403).send('You do not have permission to access this file');
        }

        const token = req.query.token;
        const rangeHeader = req.headers['range'];

        await fileManager.streamFileRange(req.params.id, token, rangeHeader, res, ac.signal, getMimeType);
    } catch (error) {
        if (ac.signal.aborted) {
            console.log(`[DiCopy] Client aborted media stream for file ${req.params.id}`);
            return;
        }
        console.error(error);
        if (!res.headersSent) res.status(500).send('Stream failed: ' + error.message);
    }
});

// Delete a file
app.delete('/api/delete/:id', requirePermission('delete'), async (req, res) => {
    try {
        const meta = fileManager.getFileMetadata(req.params.id);
        if (!meta || !userManager.isFileAccessible(meta, req.accessPolicy) || !userManager.isPathWritable(meta.folder, req.accessPolicy)) {
            return res.status(403).json({ error: 'You do not have permission to delete this file' });
        }
        await fileManager.deleteFile(req.params.id);
        res.json({ success: true });
    } catch (error) {
        console.error(error);
        res.status(500).json({ error: 'Delete failed: ' + error.message });
    }
});

server.listen(PORT, () => {
    console.log(`[DiCopy] Server running at http://localhost:${PORT}`);
});
