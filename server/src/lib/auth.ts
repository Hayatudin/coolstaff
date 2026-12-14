import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import db from '../db';
import * as schema from '../db/schema';

const isProduction =
  process.env.NODE_ENV === 'production' ||
  process.env.BETTER_AUTH_URL?.includes('coolstaffagency.com') ||
  process.env.HOME?.includes('coolstou') ||
  process.env.USER === 'coolstou';

const defaultOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'https://coolstaffagency.com',
  'https://www.coolstaffagency.com',
  'https://api.coolstaffagency.com',
  'https://coolstaffagencyyy.vercel.app',
  'https://daera-agency.vercel.app',
];

const envOrigins = (process.env.TRUSTED_ORIGINS || '')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);

const trustedOrigins = Array.from(new Set([...defaultOrigins, ...envOrigins]));

const resolvedBaseURL = process.env.BETTER_AUTH_URL || 'https://api.coolstaffagency.com';
const useDomainCookie = Boolean(isProduction && resolvedBaseURL.includes('coolstaffagency.com'));

export const auth = betterAuth({
  secret: process.env.BETTER_AUTH_SECRET || '74RzhyeAPZVictmFaCAA/1TPEkfdE+469xOQtWgrPbI=',
  baseURL: resolvedBaseURL,
  database: drizzleAdapter(db, {
    provider: 'mysql',
    schema,
  }),

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 6,
  },

  session: {
    expiresIn: 18000, // 5 hours session lifetime
    updateAge: 3600,  // refresh session after 1 hour of activity
    cookieCache: {
      enabled: true,
      maxAge: 3600,   // 1 hour client-side caching
    },
  },

  trustedOrigins,

  advanced: {
    basePath: '/api/auth',
    disableCSRFCheck: true,
    useSecureCookies: isProduction,
    defaultCookieAttributes: {
      // SameSite=Lax works cleanly as first-party across *.coolstaffagency.com in all browsers
      // without being flagged by strict tracking prevention on laptops
      sameSite: useDomainCookie ? ('lax' as const) : isProduction ? ('none' as const) : ('lax' as const),
      secure: isProduction,
      domain: useDomainCookie ? '.coolstaffagency.com' : undefined,
    },
  },

  user: {
    additionalFields: {
      role: {
        type: 'string',
        defaultValue: 'user',
      },
      agency: {
        type: 'string',
        required: false,
      },
      majorAgency: {
        type: 'string',
        required: false,
      },
    },
  },
});

export type Session = typeof auth.$Infer.Session;
export type AuthUser = typeof auth.$Infer.Session.user;
