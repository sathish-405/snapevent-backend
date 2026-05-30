import { Request, Response } from 'express';
import QRCode from 'qrcode';
import { prisma } from '../lib/prisma';
import { uploadToCloudinary } from '../services/cloudinary.service';
import { z } from 'zod';

const createEventSchema = z.object({
  name: z.string().min(2),
  description: z.string().optional(),
  venue: z.string().optional(),
  eventDate: z.string().optional(),
  expiresAt: z.string().optional(),
});

function generateSlug(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '') + '-' + Date.now().toString(36);
}

export const createEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = createEventSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
      return;
    }

    const adminId = req.admin!.id;
    const slug = generateSlug(parsed.data.name);
    const registrationUrl = `${process.env.FRONTEND_URL}/event/${slug}`;

    // Generate QR code as data URL
    const qrCode = await QRCode.toDataURL(registrationUrl, {
      width: 400,
      margin: 2,
      color: { dark: '#000000', light: '#FFFFFF' },
    });

    const event = await prisma.event.create({
      data: {
        ...parsed.data,
        slug,
        qrCode,
        adminId,
        eventDate: parsed.data.eventDate ? new Date(parsed.data.eventDate) : undefined,
        expiresAt: parsed.data.expiresAt ? new Date(parsed.data.expiresAt) : undefined,
      },
    });

    res.status(201).json({ event, registrationUrl });
  } catch (err) {
    console.error('Create event error:', err);
    res.status(500).json({ error: 'Failed to create event' });
  }
};

export const listEvents = async (req: Request, res: Response): Promise<void> => {
  try {
    const adminId = req.admin!.id;
    const events = await prisma.event.findMany({
      where: { adminId },
      include: {
        _count: { select: { guests: true, photos: true } },
      },
      orderBy: { createdAt: 'desc' },
    });
    res.json({ events });
  } catch (err) {
    console.error('List events error:', err);
    res.status(500).json({ error: 'Failed to fetch events' });
  }
};

export const getEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const event = await prisma.event.findFirst({
      where: { OR: [{ id }, { slug: id }], isActive: true },
      select: {
        id: true, name: true, description: true, slug: true,
        coverImage: true, venue: true, eventDate: true, expiresAt: true,
      },
    });

    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    // Check if expired
    if (event.expiresAt && new Date() > event.expiresAt) {
      res.status(410).json({ error: 'This event has expired' });
      return;
    }

    res.json({ event });
  } catch (err) {
    console.error('Get event error:', err);
    res.status(500).json({ error: 'Failed to fetch event' });
  }
};

export const getEventQR = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const event = await prisma.event.findFirst({
      where: { OR: [{ id }, { slug: id }], adminId: req.admin!.id },
      select: { qrCode: true, slug: true, name: true },
    });

    if (!event) {
      res.status(404).json({ error: 'Event not found' });
      return;
    }

    res.json({
      qrCode: event.qrCode,
      registrationUrl: `${process.env.FRONTEND_URL}/event/${event.slug}`,
    });
  } catch (err) {
    console.error('Get QR error:', err);
    res.status(500).json({ error: 'Failed to get QR code' });
  }
};

export const updateEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    const event = await prisma.event.update({
      where: { id, adminId: req.admin!.id },
      data: req.body,
    });
    res.json({ event });
  } catch (err) {
    console.error('Update event error:', err);
    res.status(500).json({ error: 'Failed to update event' });
  }
};

export const deleteEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;
    await prisma.event.delete({ where: { id, adminId: req.admin!.id } });
    res.json({ message: 'Event deleted' });
  } catch (err) {
    console.error('Delete event error:', err);
    res.status(500).json({ error: 'Failed to delete event' });
  }
};

export const getEventStats = async (req: Request, res: Response): Promise<void> => {
  try {
    const { id } = req.params;

    const [guestCount, photoCount, matchCount, processedCount] = await Promise.all([
      prisma.guest.count({ where: { eventId: id } }),
      prisma.photo.count({ where: { eventId: id } }),
      prisma.match.count({ where: { photo: { eventId: id } } }),
      prisma.photo.count({ where: { eventId: id, status: 'PROCESSED' } }),
    ]);

    const uniqueMatchedGuests = await prisma.match.groupBy({
      by: ['guestId'],
      where: { photo: { eventId: id } },
    });

    res.json({
      stats: {
        totalGuests: guestCount,
        totalPhotos: photoCount,
        processedPhotos: processedCount,
        pendingPhotos: photoCount - processedCount,
        totalMatches: matchCount,
        matchedGuests: uniqueMatchedGuests.length,
        processingRate: photoCount > 0 ? Math.round((processedCount / photoCount) * 100) : 0,
      },
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Failed to fetch stats' });
  }
};
