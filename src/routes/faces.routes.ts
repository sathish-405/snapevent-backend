import { Router } from 'express';
import multer from 'multer';
import { registerFace, getFaceStatus } from '../controllers/faces.controller';

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) cb(null, true);
    else cb(new Error('Only image files allowed'));
  },
});

export const facesRouter = Router();

facesRouter.post('/register', upload.single('selfie'), registerFace);
facesRouter.get('/:guestId/status', getFaceStatus);
