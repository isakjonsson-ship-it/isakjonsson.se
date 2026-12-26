// Vercel Web Analytics initialization
// This script loads and injects Vercel Analytics for the site
// Learn more: https://vercel.com/docs/analytics/quickstart

import { inject } from '@vercel/analytics';

// Inject analytics with auto mode
// - 'production' mode sends events to Vercel when deployed
// - 'development' mode logs events to console locally
inject({ mode: 'auto' });
