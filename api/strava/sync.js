import { getAuthedUser } from '../_lib/auth.js';
import { syncUser } from '../_lib/strava.js';

// Brings in any new Strava activities for the signed-in member.
export default async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  const user = await getAuthedUser(req);
  if (!user) return res.status(401).json({ error: 'Not authenticated' });
  try {
    res.status(200).json(await syncUser(user.id));
  } catch (err) {
    console.error('strava sync failed', err);
    // Say what is actually wrong: a revoked or expired connection needs a fresh sign-in, a busy Strava just needs a pause.
    const msg = String(err && err.message || '');
    const detail = msg.slice(0, 160);
    if (/rate limit|429/i.test(msg)) {
      return res.status(429).json({ error: `Strava is busy right now. Try again in a few minutes. (${detail})` });
    }
    if (/^(token|activities) (400|401|403)/i.test(msg)) {
      return res.status(401).json({ error: `Strava needs you to sign in again. Tap Disconnect, then Connect Strava. (${detail})` });
    }
    res.status(500).json({ error: `Couldn’t reach Strava. Try again in a moment. (${detail})` });
  }
}
