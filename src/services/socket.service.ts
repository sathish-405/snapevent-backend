import { Server as SocketIOServer } from 'socket.io';

export const setupSocketIO = (io: SocketIOServer): void => {
  io.on('connection', (socket) => {
    console.log(`Socket connected: ${socket.id}`);

    // Join event room (admin/guest can subscribe to updates)
    socket.on('join:event', (eventId: string) => {
      socket.join(`event:${eventId}`);
      console.log(`Socket ${socket.id} joined event:${eventId}`);
    });

    // Join guest-specific room
    socket.on('join:guest', (guestId: string) => {
      socket.join(`guest:${guestId}`);
      console.log(`Socket ${socket.id} joined guest:${guestId}`);
    });

    socket.on('disconnect', () => {
      console.log(`Socket disconnected: ${socket.id}`);
    });
  });
};
