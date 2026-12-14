import { createClient } from '@supabase/supabase-js';
import './env.js';
import { logger } from './logger.js';

const supabaseUrl = process.env.SUPABASE_URL;
const supabaseServiceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceRoleKey) {
  logger.warn('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY environment variables are missing on the server.');
}

export const supabase = createClient(supabaseUrl || '', supabaseServiceRoleKey || '');
