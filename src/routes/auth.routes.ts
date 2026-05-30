import { Router } from 'express';
import {
  adminLogin,
  adminRegister,
  requestGuestOtp,
  verifyGuestOtp,
} from '../controllers/auth.controller';

export const authRouter = Router();

// Admin routes
authRouter.post('/admin/register', adminRegister);
authRouter.post('/admin/login', adminLogin);

// Guest OTP routes
authRouter.post('/guest/request-otp', requestGuestOtp);
authRouter.post('/guest/verify-otp', verifyGuestOtp);
