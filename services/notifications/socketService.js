import { Server } from 'socket.io';
import { config } from '../../config/index.js';

let io;
const userSockets = new Map(); // userId -> Set of socketIds

export const initSocket = (server) => {
    io = new Server(server, {
        cors: {
            // Allow direct connections from the Vite dev server (port 5173)
            // and any configured CORS origin for production.
            origin: [config.server.corsOrigin, 'http://localhost:5173'].filter(Boolean),
            methods: ['GET', 'POST'],
            credentials: true,
        }
    });

    io.on('connection', (socket) => {
        const userId = socket.handshake.query.userId;

        if (userId) {
            if (!userSockets.has(userId)) {
                userSockets.set(userId, new Set());
            }
            userSockets.get(userId).add(socket.id);
            console.log(`[socket] User ${userId} connected (Socket: ${socket.id})`);
        }

        socket.on('disconnect', () => {
            if (userId && userSockets.has(userId)) {
                userSockets.get(userId).delete(socket.id);
                if (userSockets.get(userId).size === 0) {
                    userSockets.delete(userId);
                }
                console.log(`[socket] User ${userId} disconnected (Socket: ${socket.id})`);
            }
        });
    });

    return io;
};

export const getIo = () => {
    if (!io) {
        throw new Error('Socket.io not initialized!');
    }
    return io;
};

export const emitToUser = (userId, event, data) => {
    if (userSockets.has(userId)) {
        userSockets.get(userId).forEach((socketId) => {
            io.to(socketId).emit(event, data);
        });
        return true;
    }
    return false;
};
