import { Request, Response } from 'express';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import { prisma } from '../lib/prisma';
import { sendOtpEmail } from '../services/email.service';
import { z } from 'zod';

const adminRegisterSchema = z.object({
  name: z.string().min(2),
  email: z.string().email(),
  password: z.string().min(8),
});

const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string(),
});

const otpRequestSchema = z.object({
  email: z.string().email(),
  eventId: z.string(),
});

const otpVerifySchema = z.object({
  email: z.string().email(),
  eventId: z.string(),
  otp: z.string().length(6),
});

export const adminRegister = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = adminRegisterSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input', details: parsed.error.issues });
      return;
    }

    const { name, email, password } = parsed.data;

    const existing = await prisma.admin.findUnique({ where: { email } });
    if (existing) {
      res.status(409).json({ error: 'Admin already exists with this email' });
      return;
    }

    const passwordHash = await bcrypt.hash(password, 12);
    const admin = await prisma.admin.create({
      data: { name, email, passwordHash },
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    });

    const token = jwt.sign(
      { id: admin.id, email: admin.email, role: admin.role, type: 'admin' },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    res.status(201).json({ admin, token });
  } catch (err) {
    console.error('Admin register error:', err);
    res.status(500).json({ error: 'Failed to register admin' });
  }
};

export const adminLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = adminLoginSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input' });
      return;
    }

    const { email, password } = parsed.data;

    const admin = await prisma.admin.findUnique({ where: { email } });
    if (!admin) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const isValid = await bcrypt.compare(password, admin.passwordHash);
    if (!isValid) {
      res.status(401).json({ error: 'Invalid credentials' });
      return;
    }

    const token = jwt.sign(
      { id: admin.id, email: admin.email, role: admin.role, type: 'admin' },
      process.env.JWT_SECRET!,
      { expiresIn: '7d' }
    );

    res.json({
      admin: { id: admin.id, name: admin.name, email: admin.email, role: admin.role },
      token,
    });
  } catch (err) {
    console.error('Admin login error:', err);
    res.status(500).json({ error: 'Login failed' });
  }
};

export const requestGuestOtp = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = otpRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input' });
      return;
    }

    const { email, eventId } = parsed.data;

    // Check guest exists for this event
    const guest = await prisma.guest.findUnique({
      where: { email_eventId: { email, eventId } },
    });

    if (!guest) {
      res.status(404).json({ error: 'No registration found. Please register first.' });
      return;
    }

    // Generate 6-digit OTP
    const otp = Math.floor(100000 + Math.random() * 900000).toString();
    const otpExpiry = new Date(Date.now() + 10 * 60 * 1000); // 10 minutes

    await prisma.guest.update({
      where: { id: guest.id },
      data: { otpCode: otp, otpExpiry },
    });

    await sendOtpEmail(email, otp, guest.name);

    res.json({ message: 'OTP sent to your email' });
  } catch (err) {
    console.error('OTP request error:', err);
    res.status(500).json({ error: 'Failed to send OTP' });
  }
};

export const verifyGuestOtp = async (req: Request, res: Response): Promise<void> => {
  try {
    const parsed = otpVerifySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid input' });
      return;
    }

    const { email, eventId, otp } = parsed.data;

    const guest = await prisma.guest.findUnique({
      where: { email_eventId: { email, eventId } },
    });

    if (!guest || !guest.otpCode || !guest.otpExpiry) {
      res.status(400).json({ error: 'Invalid or expired OTP' });
      return;
    }

    if (guest.otpCode !== otp) {
      res.status(400).json({ error: 'Incorrect OTP' });
      return;
    }

    if (new Date() > guest.otpExpiry) {
      res.status(400).json({ error: 'OTP has expired. Please request a new one.' });
      return;
    }

    // Mark as verified, clear OTP
    await prisma.guest.update({
      where: { id: guest.id },
      data: { isVerified: true, otpCode: null, otpExpiry: null },
    });

    const token = jwt.sign(
      { id: guest.id, email: guest.email, eventId: guest.eventId, type: 'guest' },
      process.env.JWT_SECRET!,
      { expiresIn: '30d' }
    );

    res.json({
      guest: { id: guest.id, name: guest.name, email: guest.email },
      token,
    });
  } catch (err) {
    console.error('OTP verify error:', err);
    res.status(500).json({ error: 'Failed to verify OTP' });
  }
};
