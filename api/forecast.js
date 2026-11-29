// התחזית שהמנהל כותב – קריאה ציבורית (העריכה ב-api/admin.js)
import { open, getSetting, serial } from './store.js';

export const ICONS = ['sun', 'cloud', 'overcast', 'rain', 'storm'];

export default async function handler(req, res) {
  try {
    const f = await serial(async () => getSetting(await open(), 'forecast', null));
    res.setHeader('Cache-Control', 'no-cache');
    return res.status(200).json({ forecast: f });
  } catch (err) {
    return res.status(200).json({ forecast: null, error: String(err.message || err) });
  }
}
