import { Router } from 'express';
import {
  createEvent,
  listEvents,
  getEvent,
  getEventQR,
  updateEvent,
  deleteEvent,
  getEventStats,
} from '../controllers/events.controller';
import { authenticateAdmin } from '../middleware/auth';

export const eventsRouter = Router();

eventsRouter.post('/', authenticateAdmin, createEvent);
eventsRouter.get('/', authenticateAdmin, listEvents);
eventsRouter.get('/:id', getEvent);              // Public (for QR scan page)
eventsRouter.put('/:id', authenticateAdmin, updateEvent);
eventsRouter.delete('/:id', authenticateAdmin, deleteEvent);
eventsRouter.get('/:id/qr', authenticateAdmin, getEventQR);
eventsRouter.get('/:id/stats', authenticateAdmin, getEventStats);
