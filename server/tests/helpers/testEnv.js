export function setupTestEnv() {
  process.env.NODE_ENV = 'test';
  process.env.JWT_SECRET = 'test_jwt_secret_key_for_unit_tests_32ch';
  process.env.OTP_PEPPER = 'test_otp_pepper_for_unit_tests_32ch';
  process.env.SUPABASE_URL = 'https://test.supabase.co';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-service-role-key';
  process.env.GROQ_API_KEY = 'gsk_test_key';
  process.env.OPENROUTER_API_KEY = 'sk-or-test';
  process.env.ALLOWED_ORIGINS = 'https://code-lens-ai-gray.vercel.app';
}
