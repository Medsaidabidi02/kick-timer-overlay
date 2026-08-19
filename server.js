const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const Pusher = require('pusher-js');
const fs = require('fs');
const path = require('path');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });

// Serve static files (our overlay UI)
app.use(express.static(path.join(__dirname, 'public')));

// Persistent Time storage
const timeFile = path.join(__dirname, 'time.json');
let secondsLeft = 1800; // Default 30 minutes

// Reset endpoint
app.get('/reset', (req, res) => {
    // Allows optional ?time=seconds parameter, otherwise defaults to 30 mins (1800)
    const newTime = parseInt(req.query.time) || 1800;
    secondsLeft = newTime;
    io.emit('timeUpdate', secondsLeft);
    saveTime();
    res.send(`Timer successfully reset to ${newTime} seconds! You can close this page.`);
});

// Load saved time if it exists
if (fs.existsSync(timeFile)) {
    try {
        const data = fs.readFileSync(timeFile);
        secondsLeft = JSON.parse(data).secondsLeft;
        console.log(`Loaded saved time: ${secondsLeft} seconds`);
    } catch (e) {
        console.error("Error loading time.json", e);
    }
}

// Function to save time to disk
function saveTime() {
    fs.writeFile(timeFile, JSON.stringify({ secondsLeft }), (err) => {
        if (err) console.error("Failed to save time", err);
    });
}

// Timer Countdown Loop (runs every second)
setInterval(() => {
    if (secondsLeft > 0) {
        secondsLeft--;
        io.emit('timeUpdate', secondsLeft);
    }
}, 1000);

// Save time to disk every 10 seconds to prevent data loss on crash
setInterval(saveTime, 10000);

// Client connects to the server
io.on('connection', (socket) => {
    console.log('Overlay connected');
    // Send current time immediately
    socket.emit('timeUpdate', secondsLeft);
    
    // Optional: Allow admins to manually add/set time
    socket.on('addTime', (seconds) => {
        secondsLeft += seconds;
        io.emit('timeUpdate', secondsLeft);
        saveTime();
    });
});

// Connect to Kick Chat (Pusher)
const chatroomID = '28853353'; // vmpzin
const pusherKey = '32cbd69e4b950bf97679';

const pusher = new Pusher(pusherKey, {
    cluster: 'us2',
    forceTLS: true
});

const channel = pusher.subscribe(`chatrooms.${chatroomID}.v2`);

// Anti-spam configuration
let isAntiSpamEnabled = true;
let lastMessageContent = "";

// Toggle endpoint
app.get('/toggle', (req, res) => {
    isAntiSpamEnabled = !isAntiSpamEnabled;
    res.send(`Anti-spam filter is now ${isAntiSpamEnabled ? 'ON' : 'OFF'}. You can close this page.`);
});

channel.bind('App\\Events\\ChatMessageEvent', (data) => {
    try {
        const messageData = typeof data === 'string' ? JSON.parse(data) : data;
        const currentContent = messageData?.content?.trim();

        if (currentContent && isAntiSpamEnabled) {
            // Check if this message is identical to the very last message sent in chat
            if (currentContent.toLowerCase() === lastMessageContent.toLowerCase()) {
                // It's a consecutive duplicate, ignore it
                return;
            }

            // Update the last message content to the new one
            lastMessageContent = currentContent;
        }
    } catch (e) {
        console.error("Error parsing message for spam check:", e);
    }

    // Add 1 second on valid new chat message
    secondsLeft += 1;
    io.emit('timeUpdate', secondsLeft);
    io.emit('pulse'); // Tell frontend to show the glow pulse
});

// Start Server
const PORT = process.env.PORT || 8000;
server.listen(PORT, () => {
    console.log(`Timer backend running on port ${PORT}`);
});
