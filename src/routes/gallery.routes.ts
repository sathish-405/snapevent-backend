import { Router } from 'express';
import { getGallery, downloadGalleryZip } from '../controllers/gallery.controller';
import { authenticateGuest } from '../middleware/auth';

export const galleryRouter = Router();

galleryRouter.get('/:token', getGallery);
galleryRouter.get('/:token/download', authenticateGuest, downloadGalleryZip);
