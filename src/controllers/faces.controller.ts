import { Request, Response } from 'express';
import FormData from 'form-data';
import axios from 'axios';
import { prisma } from '../lib/prisma';
import { uploadToCloudinary } from '../services/cloudinary.service';
import { z } from 'zod';

const registerSchema = z.object({
  name: z.string().min(2),
  phone: z.string().optional(),
  email: z.string().email(),
  eventId: z.string(),
});

export const registerFace = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = registerSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
      return;
    }

    if (!req.file) {
      res.status(400).json({ error: 'Selfie image is required' });
      return;
    }

    const { name, phone, email, eventId } = parsed.data;

    // Verify event exists and is active
    const event = await prisma.event.findFirst({
      where: { OR: [{ id: eventId }, { slug: eventId }], isActive: true },
    });

    if (!event) {
      res.status(404).json({ error: 'Event not found or inactive' });
      return;
    }

    if (event.expiresAt && new Date() > event.expiresAt) {
      res.status(410).json({ error: 'Event has expired' });
      return;
    }

    // Check if already registered
    const existing = await prisma.guest.findUnique({
      where: { email_eventId: { email, eventId: event.id } },
    });

    if (existing) {
      res.status(409).json({ error: 'You are already registered for this event' });
      return;
    }

    // Upload selfie to Cloudinary
    const selfieResult = await uploadToCloudinary(req.file.buffer, {
      folder: `events/${event.id}/selfies`,
      public_id: `selfie_${email.replace('@', '_at_')}_${Date.now()}`,
    });

    // Send selfie to AI service for embedding
    const formData = new FormData();
    formData.append('image', req.file.buffer, {
      filename: 'selfie.jpg',
      contentType: req.file.mimetype,
    });

    let embedding: number[] = [];
    try {
      const aiResponse = await axios.post(
        `${process.env.AI_SERVICE_URL}/embed`,
        formData,
        { headers: formData.getHeaders(), timeout: 30000 }
      );
      embedding = aiResponse.data.embedding;
    } catch (aiErr) {
      console.error('AI service error:', aiErr);
      // Still register without embedding if AI fails
    }

    // Create guest and embedding in DB
    const guest = await prisma.guest.create({
      data: {
        name,
        phone,
        email,
        selfieUrl: selfieResult.secure_url,
        eventId: event.id,
        ...(embedding.length > 0 && {
          embeddings: {
            create: { vector: embedding, modelName: 'ArcFace' },
          },
        }),
      },
      include: { embeddings: true },
    });

    res.status(201).json({
      message: 'Registered successfully! You will receive your photos via email.',
      guest: {
        id: guest.id,
        name: guest.name,
        email: guest.email,
        hasEmbedding: guest.embeddings.length > 0,
      },
    });
  } catch (err) {
    console.error('Face register error:', err);
    res.status(500).json({ error: 'Registration failed' });
  }
};

export const getFaceStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const { guestId } = req.params;
    const guest = await prisma.guest.findUnique({
      where: { id: guestId },
      include: {
        embeddings: { select: { id: true, modelName: true, createdAt: true } },
        _count: { select: { matches: true } },
      },
    });

    if (!guest) {
      res.status(404).json({ error: 'Guest not found' });
      return;
    }

    res.json({
      status: {
        hasEmbedding: guest.embeddings.length > 0,
        embeddingModel: guest.embeddings[0]?.modelName,
        matchedPhotos: guest._count.matches,
      },
    });
  } catch (err) {
    console.error('Face status error:', err);
    res.status(500).json({ error: 'Failed to get status' });
  }
};
