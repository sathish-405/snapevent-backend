import { Router } from 'express';
import multer from 'multer';
import {
  uploadPhotos,
  processEventPhotos,
  getProcessingStatus,
  listEventPhotos,
  deletePhoto,
} from '../controllers/photos.controller';
import { authenticateAdmin } from '../middleware/auth';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024 }, // 20MB per photo
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files allowed'));
  },
});

export const photosRouter = Router();

photosRouter.post('/upload', authenticateAdmin, upload.array('photos', 100), uploadPhotos);
photosRouter.post('/:eventId/process', authenticateAdmin, processEventPhotos);
photosRouter.get('/:eventId/status', authenticateAdmin, getProcessingStatus);
photosRouter.get('/:eventId', authenticateAdmin, listEventPhotos);
photosRouter.delete('/:photoId', authenticateAdmin, deletePhoto);
