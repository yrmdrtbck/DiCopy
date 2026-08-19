# DiCopy 📁

A modern, fast, Copyparty-inspired file manager and cloud storage web server backed by Discord attachment chunking and chunked streaming.

---

## ✨ Features

- **Discord-Backed Storage**: Files are split into chunks, uploaded as Discord message attachments, and reassembled/streamed on demand.
- **Copyparty Look & Feel**: High-density utilitarian UI with customizable themes (`dark`, `nord`, `monokai`, `retro`, `light`).
- **Interactive Multi-User & Access Control Matrix**:
  - **Guest / Public Mode**: Set global public read, write, upload, delete, rename, and directory permissions.
  - **Path Filtering**: Granular `Blacklist` (hide specific folders) or `Whitelist` (allow only specific folders) with interactive folder pickers.
  - **Registered Users**: Create and manage individual user accounts with scoped permissions and folder access rules.
  - **Strict Write Isolation**: Prevents unauthorized uploads outside assigned paths.
- **Media Streaming & Instant Playback**:
  - Range request (`HTTP 206`) support for seamless audio/video seeking.
  - Pre-fetching and LRU memory chunk cache for immediate playback.
  - Built-in docked audio player and raw asset preview modal for code, images, text, and documents.
- **Table Sorting & Management**: Click table column headers to sort by Name, Size, or Date.
- **Chunked Resumable Uploads**: Upload large files with visual progress and drag-and-drop support.

---

## 🚀 Getting Started

### 1. Prerequisites
- [Node.js](https://nodejs.org/) (v18 or higher recommended)
- A Discord Bot Token and Channel ID

### 2. Configuration
Create a `.env` file in the root directory:

```env
DISCORD_TOKEN=YOUR_BOT_TOKEN_HERE
CHANNEL_ID=YOUR_DISCORD_CHANNEL_ID_HERE
ADMIN_PASSWORD=your_secure_admin_password
PORT=3000
```

### 3. Installation & Running
```bash
# Install dependencies
npm install

# Start the server
node server.js
```

Open your browser at:
- **File Explorer**: `http://localhost:3000`
- **Admin Panel**: `http://localhost:3000/admin`
