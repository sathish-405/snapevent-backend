import { Request, Response } from 'express';
import archiver from 'archiver';
import axios from 'axios';
import { prisma } from '../lib/prisma';

function decodeGalleryToken(token: string): { guestId: string; eventId: string } | null {
  try {
    const decoded = Buffer.from(token, 'base64').toString('utf-8');
    const [guestId, eventId] = decoded.split(':');
    if (!guestId || !eventId) return null;
    return { guestId, eventId };
  } catch {
    return null;
  }
}

export const getGallery = async (req: Request, res: Response): Promise<void> => {
  try {
    const { token } = req.params;

    const decoded = decodeGalleryToken(token);
    if (!decoded) {
      res.status(400).json({ error: 'Invalid gallery token' });
      return;
    }

    const { guestId } = decoded;

    const guest = await prisma.guest.findUnique({
      where: { id: guestId },
      include: {
        event: {
          select: { id: true, name: true, eventDate: true, coverImage: true },
        },
        matches: {
          include: {
            photo: {
              select: { id: true, url: true, thumbnailUrl: true, createdAt: true },
            },
          },
          orderBy: { confidence: 'desc' },
        },
      },
    });

    if (!guest) {
      res.status(404).json({ error: 'Gallery not found' });
      return;
    }

    const photos = guest.matches.map(match => ({
      id: match.photo.id,
      url: match.photo.url,
      thumbnailUrl: match.photo.thumbnailUrl,
      confidence: Math.round(match.confidence * 100),
      createdAt: match.photo.createdAt,
    }));

    res.json({
      guest: { name: guest.name, email: guest.email },
      event: guest.event,
      photos,
      total: photos.length,
    });
  } catch (err) {
    console.error('Get gallery error:', err);
    res.status(500).json({ error: 'Failed to fetch gallery' });
  }
};

export const downloadGalleryZip = async (req: Request, res: Response): Promise<void> => {
  try {
    const guestId = req.guest!.id;

    const matches = await prisma.match.findMany({
      where: { guestId },
      include: { photo: { select: { url: true, id: true } } },
    });

    if (matches.length === 0) {
      res.status(404).json({ error: 'No photos found' });
      return;
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', 'attachment; filename="my-event-photos.zip"');

    const archive = archiver('zip', { zlib: { level: 5 } });
    archive.pipe(res);

    for (let i = 0; i < matches.length; i++) {
      const { photo } = matches[i];
      try {
        const response = await axios.get(photo.url, { responseType: 'stream' });
        const ext = photo.url.split('.').pop()?.split('?')[0] || 'jpg';
        archive.append(response.data, { name: `photo_${i + 1}.${ext}` });
      } catch (dlErr) {
        console.error(`Failed to download photo ${photo.id}:`, dlErr);
      }
    }

    await archive.finalize();
  } catch (err) {
    console.error('Download ZIP error:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: 'Failed to create download' });
    }
  }
};
