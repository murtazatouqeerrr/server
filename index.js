import express from 'express';
import { createServer } from 'http';
import { Server } from 'socket.io';
import { Bonjour } from 'bonjour-service';
import cors from 'cors';

const app = express();
const httpServer = createServer(app);
const io = new Server(httpServer, {
  cors: { origin: '*' }
});

app.use(cors());
app.use(express.json());

// Store connected devices
const devices = new Map();

// mDNS/Bonjour service discovery (optional - for local network discovery)
try {
  const bonjour = new Bonjour();
  bonjour.publish({
    name: 'Battery Monitor Server',
    type: 'battery-monitor',
    port: 3000
  });
  console.log('📡 mDNS service published');
} catch (error) {
  console.log('⚠️  mDNS not available (optional feature)');
}

// REST endpoint for battery updates (fallback)
app.post('/api/battery', (req, res) => {
  const { deviceId, batteryData } = req.body;
  
  devices.set(deviceId, {
    ...batteryData,
    lastUpdate: Date.now(),
    connectionType: 'http'
  });
  
  // Broadcast to all connected dashboards
  io.emit('battery-update', { deviceId, ...batteryData });
  
  res.json({ success: true });
});

// Get all devices
app.get('/api/devices', (req, res) => {
  const deviceList = Array.from(devices.entries()).map(([id, data]) => ({
    id,
    ...data
  }));
  res.json(deviceList);
});

// WebSocket for real-time updates
io.on('connection', (socket) => {
  console.log('✅ Client connected:', socket.id);
  
  // Send current devices to new connection
  socket.emit('devices-list', Array.from(devices.entries()));
  
  // Handle battery updates via WebSocket
  socket.on('battery-update', (data) => {
    try {
      const { deviceId, ...batteryData } = data;
      
      devices.set(deviceId, {
        ...batteryData,
        lastUpdate: Date.now(),
        connectionType: 'websocket',
        socketId: socket.id
      });
      
      // Broadcast to all other clients
      socket.broadcast.emit('battery-update', data);
    } catch (error) {
      console.error('Error handling battery update:', error);
    }
  });
  
  socket.on('disconnect', () => {
    console.log('❌ Client disconnected:', socket.id);
    
    // Remove device if it was connected via this socket
    for (const [deviceId, data] of devices.entries()) {
      if (data.socketId === socket.id) {
        devices.delete(deviceId);
        io.emit('device-disconnected', deviceId);
      }
    }
  });
  
  socket.on('error', (error) => {
    console.error('Socket error:', error);
  });
});

const PORT = process.env.PORT || 3000;

// Handle server errors
httpServer.on('error', (error) => {
  console.error('Server error:', error);
});

// Handle uncaught errors
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
});

process.on('unhandledRejection', (error) => {
  console.error('Unhandled rejection:', error);
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`🚀 Server running on port ${PORT}`);
  console.log(`📱 Mobile devices can connect via:`);
  console.log(`   - Local: http://localhost:${PORT}`);
  console.log(`   - Network: http://192.168.100.72:${PORT}`);
  console.log(`   - Remote: http://YOUR_PUBLIC_IP:${PORT}`);
});
