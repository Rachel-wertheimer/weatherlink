// תחזית לדף הבית: התחזית שהמנהל כתב (אם יש) + התחזית הרשמית והאזהרות של שמ״י.
// העריכה נעשית ב-api/admin.js
import { open, getSetting, serial } from './store.js';
import { getIms } from './ims.js';

export const ICONS = ['sun', 'cloud', 'overcast', 'rain', 'storm'];

export default async function handler(req, res) {
  const out = { forecast: null, ims: null };
  try {
    out.forecast = await serial(async () => getSetting(await open(), 'forecast', null));
  } catch (err) { out.error = String(err.message || err); }
  try {
    const ims = await getIms();
    out.ims = { location: ims.location, days: ims.days, next24: ims.next24, warnings: ims.warnings, credit: ims.credit };
  } catch (err) { out.imsError = String(err.message || err); }
  res.setHeader('Cache-Control', 'no-cache');
  return res.status(200).json(out);
}
