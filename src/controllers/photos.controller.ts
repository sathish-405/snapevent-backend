import { Request, Response } from 'express';
import FormData from 'form-data';
import axios from 'axios';
import { prisma } from '../lib/prisma';
import { uploadToCloudinary, deleteFromCloudinary } from '../services/cloudinary.service';
import { sendPhotosReadyEmail } from '../services/email.service';

export const uploadPhotos = async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId } = req.body;
    if (!eventId) {
      res.status(400).json({ error: 'eventId is required' });
      return;
    }

    const files = req.files as Express.Multer.File[];
    if (!files || files.length === 0) {
      res.status(400).json({ error: 'No photos uploaded' });
      return;
    }

    const event = await prisma.event.findFirst({
      where: { OR: [{ id: eventId }, { slug: eventId }], adminId: req.admin!.id },
    });

    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    const io = req.app.get('io');
    const uploadedPhotos = [];
    let uploaded = 0;

    for (const file of files) {
      try {
        const result = await uploadToCloudinary(file.buffer, {
          folder: `events/${event.id}/photos`,
          transformation: [{ quality: 'auto', fetch_format: 'auto' }],
        });

        const photo = await prisma.photo.create({
          data: {
            eventId: event.id,
            url: result.secure_url,
            thumbnailUrl: result.secure_url.replace('/upload/', '/upload/w_400,q_70/'),
            publicId: result.public_id,
          },
        });

        uploadedPhotos.push(photo);
        uploaded++;

        // Emit progress update
        io?.to(`event:${event.id}`).emit('upload:progress', {
          uploaded,
          total: files.length,
          percentage: Math.round((uploaded / files.length) * 100),
        });
      } catch (fileErr) {
        console.error(`Failed to upload file ${file.originalname}:`, fileErr);
      }
    }

    io?.to(`event:${event.id}`).emit('upload:complete', {
      uploaded: uploadedPhotos.length,
      total: files.length,
    });

    res.status(201).json({
      message: `${uploadedPhotos.length} photos uploaded successfully`,
      uploaded: uploadedPhotos.length,
      failed: files.length - uploadedPhotos.length,
      photos: uploadedPhotos,
    });
  } catch (err) {
    console.error('Upload photos error:', err);
    res.status(500).json({ error: 'Failed to upload photos' });
  }
};

export const processEventPhotos = async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId } = req.params;

    const event = await prisma.event.findFirst({
      where: { OR: [{ id: eventId }, { slug: eventId }], adminId: req.admin!.id },
    });

    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    // Get all guests with embeddings
    const guests = await prisma.guest.findMany({
      where: { eventId: event.id },
      include: { embeddings: true },
    });

    const guestsWithEmbeddings = guests.filter(g => g.embeddings.length > 0);

    if (guestsWithEmbeddings.length === 0) {
      res.status(400).json({ error: 'No registered guests with face embeddings found' });
      return;
    }

    // Get all pending photos
    const pendingPhotos = await prisma.photo.findMany({
      where: { eventId: event.id, status: 'PENDING' },
    });

    if (pendingPhotos.length === 0) {
      res.status(400).json({ error: 'No pending photos to process' });
      return;
    }

    const io = req.app.get('io');

    // Respond immediately, process asynchronously
    res.json({
      message: `Processing ${pendingPhotos.length} photos against ${guestsWithEmbeddings.length} registered guests`,
      photosToProcess: pendingPhotos.length,
    });

    // Async processing
    processPhotosAsync(event.id, pendingPhotos, guestsWithEmbeddings, io);
  } catch (err) {
    console.error('Process photos error:', err);
    res.status(500).json({ error: 'Failed to start processing' });
  }
};

async function processPhotosAsync(
  eventId: string,
  photos: Array<{ id: string; url: string; publicId: string }>,
  guests: Array<{ id: string; name: string; email: string; embeddings: Array<{ vector: unknown }> }>,
  io: unknown
): Promise<void> {
  const socketIo = io as { to: (room: string) => { emit: (event: string, data: unknown) => void } } | null;
  let processed = 0;
  const matchesByGuest = new Map<string, number>();

  // Prepare guest embeddings payload
  const guestEmbeddings = guests.map(g => ({
    guestId: g.id,
    embedding: g.embeddings[0].vector,
  }));

  for (const photo of photos) {
    try {
      // Mark as processing
      await prisma.photo.update({
        where: { id: photo.id },
        data: { status: 'PROCESSING' },
      });

      // Call AI service
      const response = await axios.post(
        `${process.env.AI_SERVICE_URL}/match`,
        {
          imageUrl: photo.url,
          guestEmbeddings,
          threshold: parseFloat(process.env.SIMILARITY_THRESHOLD || '0.6'),
        },
        { timeout: 60000 }
      );

      const { matches, faceCount, blurScore, isDuplicate } = response.data;

      // Save matches
      if (matches && matches.length > 0) {
        const matchData = matches.map((m: { guestId: string; confidence: number; faceBox: unknown }) => ({
          photoId: photo.id,
          guestId: m.guestId,
          confidence: m.confidence,
          faceBox: m.faceBox,
        }));

        await prisma.match.createMany({ data: matchData, skipDuplicates: true });

        matches.forEach((m: { guestId: string }) => {
          matchesByGuest.set(m.guestId, (matchesByGuest.get(m.guestId) || 0) + 1);
        });
      }

      // Update photo status
      await prisma.photo.update({
        where: { id: photo.id },
        data: {
          status: 'PROCESSED',
          faceCount: faceCount || 0,
          blurScore: blurScore || null,
          isBlurry: blurScore !== undefined ? blurScore < 100 : false,
          isDuplicate: isDuplicate || false,
          processedAt: new Date(),
        },
      });

      processed++;

      socketIo?.to(`event:${eventId}`).emit('processing:progress', {
        processed,
        total: photos.length,
        percentage: Math.round((processed / photos.length) * 100),
        currentPhoto: photo.url,
      });
    } catch (err) {
      console.error(`Error processing photo ${photo.id}:`, err);
      await prisma.photo.update({
        where: { id: photo.id },
        data: { status: 'FAILED' },
      });
    }
  }

  // Notify matched guests via email
  for (const [guestId, count] of matchesByGuest.entries()) {
    try {
      const guest = await prisma.guest.findUnique({ where: { id: guestId } });
      if (guest) {
        const galleryToken = Buffer.from(`${guest.id}:${guest.eventId}`).toString('base64');
        await sendPhotosReadyEmail(guest.email, guest.name, count, galleryToken);
      }
    } catch (emailErr) {
      console.error(`Failed to notify guest ${guestId}:`, emailErr);
    }
  }

  socketIo?.to(`event:${eventId}`).emit('processing:complete', {
    processed,
    total: photos.length,
    matchedGuests: matchesByGuest.size,
  });
}

export const getProcessingStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId } = req.params;

    const [pending, processing, processed, failed, totalMatches] = await Promise.all([
      prisma.photo.count({ where: { eventId, status: 'PENDING' } }),
      prisma.photo.count({ where: { eventId, status: 'PROCESSING' } }),
      prisma.photo.count({ where: { eventId, status: 'PROCESSED' } }),
      prisma.photo.count({ where: { eventId, status: 'FAILED' } }),
      prisma.match.count({ where: { photo: { eventId } } }),
    ]);

    res.json({
      status: { pending, processing, processed, failed, totalMatches },
      isComplete: pending === 0 && processing === 0,
    });
  } catch (err) {
    console.error('Processing status error:', err);
    res.status(500).json({ error: 'Failed to get status' });
  }
};

export const listEventPhotos = async (req: Request, res: Response): Promise<void> => {
  try {
    const { eventId } = req.params;
    const page = parseInt(req.query.page as string) || 1;
    const limit = parseInt(req.query.limit as string) || 20;
    const skip = (page - 1) * limit;

    const [photos, total] = await Promise.all([
      prisma.photo.findMany({
        where: { eventId },
        include: { _count: { select: { matches: true } } },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
      prisma.photo.count({ where: { eventId } }),
    ]);

    res.json({ photos, total, page, pages: Math.ceil(total / limit) });
  } catch (err) {
    console.error('List photos error:', err);
    res.status(500).json({ error: 'Failed to fetch photos' });
  }
};

export const deletePhoto = async (req: Request, res: Response): Promise<void> => {
  try {
    const { photoId } = req.params;
    const photo = await prisma.photo.findFirst({
      where: { id: photoId, event: { adminId: req.admin!.id } },
    });

    if (!photo) {
      res.status(404).json({ error: 'Photo not found' });
      return;
    }

    await deleteFromCloudinary(photo.publicId);
    await prisma.photo.delete({ where: { id: photoId } });

    res.json({ message: 'Photo deleted' });
  } catch (err) {
    console.error('Delete photo error:', err);
    res.status(500).json({ error: 'Failed to delete photo' });
  }
};
