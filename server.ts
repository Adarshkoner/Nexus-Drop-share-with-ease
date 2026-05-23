import express from 'express';
import http from 'http';
import path from 'path';
import { Server } from 'socket.io';
import { createServer as createViteServer } from 'vite';

async function startServer() {
  const app = express();
  const PORT = 3000;
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: '*' }
  });

  const devices: Record<string, { id: string, name: string }> = {};

  const generateName = () => {
    const adjectives = ['Cyan', 'Neon', 'Quantum', 'Plasma', 'Aura', 'Stellar', 'Void', 'Flux', 'Crystal', 'Nova', 'Holo', 'Iso', 'Volt', 'Aero'];
    const nouns = ['Node', 'Link', 'Core', 'Sphere', 'Prism', 'Device', 'Matrix', 'Pulse', 'Shard', 'Grid', 'Drive', 'Deck', 'Relay'];
    return `${adjectives[Math.floor(Math.random() * adjectives.length)]} ${nouns[Math.floor(Math.random() * nouns.length)]}`;
  };

  io.on('connection', (socket) => {
    console.log('Client connected:', socket.id);
    const deviceName = generateName();
    devices[socket.id] = { id: socket.id, name: deviceName };

    // Send the assigned info back
    socket.emit('registered', devices[socket.id]);
    
    // Broadcast updated device list to all
    io.emit('devices', Object.values(devices));

    socket.on('offer', (data) => {
      io.to(data.target).emit('offer', {
        caller: socket.id,
        callerName: devices[socket.id]?.name,
        sdp: data.sdp,
        filesInfo: data.filesInfo
      });
    });

    socket.on('answer', (data) => {
      io.to(data.target).emit('answer', {
        caller: socket.id,
        sdp: data.sdp
      });
    });

    socket.on('ice-candidate', (data) => {
      io.to(data.target).emit('ice-candidate', {
        caller: socket.id,
        candidate: data.candidate
      });
    });
    
    socket.on('decline', (data) => {
      io.to(data.target).emit('declined', {
        caller: socket.id,
        reason: data.reason
      });
    });

    socket.on('rename', (data) => {
      if (devices[socket.id] && data.name && typeof data.name === 'string') {
        const cleanName = data.name.trim().substring(0, 30);
        if (cleanName) {
          devices[socket.id].name = cleanName;
          socket.emit('registered', devices[socket.id]);
          io.emit('devices', Object.values(devices));
        }
      }
    });

    socket.on('disconnect', () => {
      console.log('Client disconnected:', socket.id);
      delete devices[socket.id];
      io.emit('devices', Object.values(devices));
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
