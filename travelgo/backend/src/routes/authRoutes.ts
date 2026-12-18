import { Router } from 'express';
import { AuthController } from '../controllers/authController.js';
import { authenticate } from '../middlewares/authMiddleware.js';
import { validateLogin, validateRegistration } from '../validators/validators.js';

const router = Router();
router.use((_req, res, next) => { res.setHeader('Cache-Control', 'no-store'); next(); });

router.post('/login', validateLogin, AuthController.login);
router.post('/login/verify', AuthController.verifyLogin);
router.post('/register', validateRegistration, AuthController.register);
router.post('/register/verify', AuthController.verifyRegistration);
router.post('/register/verification', AuthController.requestRegistrationVerification);
router.post('/otp/resend', AuthController.resend);
router.post('/password/forgot', AuthController.forgotPassword);
router.post('/password/reset/verify', AuthController.verifyPasswordReset);
router.post('/password/reset', AuthController.resetPassword);
router.get('/me', authenticate, AuthController.getProfile);
router.get('/profile', authenticate, AuthController.getProfile);
router.get('/profile/extras', authenticate, AuthController.getProfileExtras);
router.put('/profile', authenticate, AuthController.updateProfile);

export default router;
