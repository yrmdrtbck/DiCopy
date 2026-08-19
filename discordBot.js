const { Client, GatewayIntentBits } = require('discord.js');
require('dotenv').config();

const client = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.MessageContent
    ]
});

let channel = null;

client.once('ready', async () => {
    console.log(`Logged in as ${client.user.tag}`);
    try {
        channel = await client.channels.fetch(process.env.CHANNEL_ID);
        if (!channel) {
            console.error('Channel not found!');
        } else {
            console.log(`Bound to channel: ${channel.name}`);
        }
    } catch (error) {
        console.error('Error fetching channel:', error);
    }
});

async function uploadChunk(buffer, obfuscatedName, index) {
    if (!channel) throw new Error('Channel not ready');

    try {
        const message = await channel.send({
            content: `Segment #${index}`,
            files: [{
                attachment: buffer,
                name: `${obfuscatedName || 'chunk'}_${index}.dat`
            }]
        });
        return message.id;
    } catch (error) {
        console.error('Error uploading chunk:', error);
        throw error;
    }
}

async function downloadChunk(messageId, retries = 5, signal = null) {
    if (!channel) throw new Error('Channel not ready');

    let lastError;

    for (let i = 0; i < retries; i++) {
        if (signal && signal.aborted) {
            throw new Error('Download aborted');
        }

        try {
            const message = await channel.messages.fetch(messageId);
            if (signal && signal.aborted) throw new Error('Download aborted');

            const attachment = message.attachments.first();
            if (!attachment) throw new Error('No attachment found in message');

            const response = await fetch(attachment.url, { signal: signal || undefined });
            if (!response.ok) throw new Error(`HTTP error! status: ${response.status}`);
            const arrayBuffer = await response.arrayBuffer();
            return Buffer.from(arrayBuffer);
        } catch (error) {
            if (signal && signal.aborted) {
                throw new Error('Download aborted');
            }
            if (error.name === 'AbortError' || error.message.includes('aborted')) {
                throw error;
            }
            console.error(`Error downloading chunk (Attempt ${i + 1}/${retries}):`, error.message);
            lastError = error;
            // Wait before retrying (exponential backoff: 1s, 2s, 3s, 4s...)
            if (i < retries - 1) {
                await new Promise(resolve => setTimeout(resolve, 1000 * (i + 1)));
            }
        }
    }

    throw lastError;
}

async function deleteChunk(messageId) {
    if (!channel) throw new Error('Channel not ready');

    try {
        const message = await channel.messages.fetch(messageId);
        await message.delete();
    } catch (error) {
        console.error(`Error deleting message ${messageId}:`, error);
        // Don't throw here, just log, as the message might already be gone
    }
}

client.login(process.env.DISCORD_TOKEN);

module.exports = {
    client,
    uploadChunk,
    downloadChunk,
    deleteChunk
};
