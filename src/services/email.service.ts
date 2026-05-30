import nodemailer from 'nodemailer';

const transporter = nodemailer.createTransport({
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: parseInt(process.env.EMAIL_PORT || '587'),
  secure: false,
  auth: {
    user: process.env.EMAIL_USER,
    pass: process.env.EMAIL_PASS,
  },
});

export const sendOtpEmail = async (
  to: string,
  otp: string,
  name: string
): Promise<void> => {
  await transporter.sendMail({
    from: `"SnapEvent 📸" <${process.env.EMAIL_USER}>`,
    to,
    subject: `Your SnapEvent login code: ${otp}`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #fff; padding: 40px 20px; margin: 0;">
        <div style="max-width: 480px; margin: 0 auto; background: #111; border-radius: 16px; padding: 40px; border: 1px solid #222;">
          <div style="text-align: center; margin-bottom: 32px;">
            <div style="font-size: 48px;">📸</div>
            <h1 style="color: #a855f7; margin: 8px 0; font-size: 24px;">SnapEvent</h1>
          </div>
          <h2 style="color: #fff; margin: 0 0 8px 0;">Hi ${name}! 👋</h2>
          <p style="color: #888; margin: 0 0 32px 0;">Here's your one-time login code for your photo gallery:</p>
          <div style="background: #1a1a2e; border: 1px solid #a855f7; border-radius: 12px; padding: 24px; text-align: center; margin-bottom: 32px;">
            <div style="font-size: 40px; font-weight: 700; letter-spacing: 12px; color: #a855f7; font-family: monospace;">${otp}</div>
          </div>
          <p style="color: #666; font-size: 14px; margin: 0; text-align: center;">This code expires in <strong style="color: #888;">10 minutes</strong></p>
          <hr style="border: none; border-top: 1px solid #222; margin: 32px 0;">
          <p style="color: #444; font-size: 12px; text-align: center; margin: 0;">If you didn't request this, you can safely ignore this email.</p>
        </div>
      </body>
      </html>
    `,
  });
};

export const sendPhotosReadyEmail = async (
  to: string,
  name: string,
  photoCount: number,
  galleryToken: string
): Promise<void> => {
  const galleryUrl = `${process.env.FRONTEND_URL}/gallery/${galleryToken}`;

  await transporter.sendMail({
    from: `"SnapEvent 📸" <${process.env.EMAIL_USER}>`,
    to,
    subject: `🎉 ${photoCount} photos of you are ready! - SnapEvent`,
    html: `
      <!DOCTYPE html>
      <html>
      <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; background: #0a0a0a; color: #fff; padding: 40px 20px; margin: 0;">
        <div style="max-width: 520px; margin: 0 auto; background: #111; border-radius: 16px; padding: 40px; border: 1px solid #222;">
          <div style="text-align: center; margin-bottom: 32px;">
            <div style="font-size: 56px;">🎉</div>
            <h1 style="color: #a855f7; margin: 8px 0; font-size: 28px;">Your Photos Are Ready!</h1>
          </div>
          <p style="color: #ccc; font-size: 16px;">Hi <strong>${name}</strong>,</p>
          <p style="color: #999;">Our AI has found <strong style="color: #a855f7; font-size: 20px;">${photoCount} photos</strong> of you from the event!</p>
          <div style="text-align: center; margin: 32px 0;">
            <a href="${galleryUrl}" style="display: inline-block; background: linear-gradient(135deg, #a855f7, #6366f1); color: #fff; text-decoration: none; padding: 16px 40px; border-radius: 12px; font-size: 18px; font-weight: 600;">View My Photos →</a>
          </div>
          <p style="color: #666; font-size: 14px; text-align: center;">You can download all your photos as a ZIP from the gallery.</p>
          <hr style="border: none; border-top: 1px solid #222; margin: 32px 0;">
          <p style="color: #444; font-size: 12px; text-align: center; margin: 0;">Powered by SnapEvent AI Photo Delivery</p>
        </div>
      </body>
      </html>
    `,
  });
};
