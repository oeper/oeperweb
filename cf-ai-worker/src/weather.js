// GET /api/weather: today's weather where the person is, for epic AI's morning brief (Android). The place comes from the connection
// (Cloudflare's own city + coordinates for the request; nothing is stored), or ?lat=&lon= when the app sends them. The forecast is MET Norway's
// free API (api.met.no, allowed for any use with an identifying User-Agent); answers are cached for 30 minutes per rounded place.

const UA = 'epicai/1.0 (+https://oeper.dev)';

/** A forecast symbol ("lightrain_showers_day") in plain words. */
export function describe(symbol) {
  const s = String(symbol || '').replace(/_(day|night|polartwilight)$/, '');
  const map = {
    clearsky: 'clear', fair: 'mostly clear', partlycloudy: 'partly cloudy', cloudy: 'cloudy', fog: 'foggy',
    lightrain: 'light rain', rain: 'rain', heavyrain: 'heavy rain', lightrainshowers: 'light showers', rainshowers: 'showers', heavyrainshowers: 'heavy showers',
    lightsleet: 'light sleet', sleet: 'sleet', heavysleet: 'heavy sleet', lightsleetshowers: 'sleet showers', sleetshowers: 'sleet showers', heavysleetshowers: 'heavy sleet showers',
    lightsnow: 'light snow', snow: 'snow', heavysnow: 'heavy snow', lightsnowshowers: 'snow showers', snowshowers: 'snow showers', heavysnowshowers: 'heavy snow showers',
  };
  if (map[s]) return map[s];
  if (s.includes('thunder')) return 'thunderstorms';
  return s.replace(/([a-z])(showers|rain|snow|sleet)/, '$1 $2') || 'unknown';
}

/** Today's summary from MET Norway's compact timeseries, in the given time zone (IANA name). Pure, for the tests. */
export function summarize(data, tz, nowMs = Date.now()) {
  const series = (data && data.properties && data.properties.timeseries) || [];
  const dayOf = ms => { try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'UTC', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms)); } catch { return new Date(ms).toISOString().slice(0, 10); } };
  const hourOf = ms => { try { return Number(new Intl.DateTimeFormat('en-GB', { timeZone: tz || 'UTC', hour: '2-digit', hourCycle: 'h23' }).format(new Date(ms))); } catch { return new Date(ms).getUTCHours(); } };
  const today = dayOf(nowMs);
  let now = null, high = -Infinity, low = Infinity, rain = 0, symbol = '';
  const wetHours = [];
  for (const p of series) {
    const t = Date.parse(p.time);
    if (!(t >= nowMs - 3600000) || dayOf(t) !== today) continue;
    const d = p.data || {}, inst = (d.instant && d.instant.details) || {};
    const temp = inst.air_temperature;
    if (typeof temp === 'number') { if (now == null) now = temp; high = Math.max(high, temp); low = Math.min(low, temp); }
    const n1 = d.next_1_hours;
    if (!symbol) symbol = (d.next_6_hours && d.next_6_hours.summary && d.next_6_hours.summary.symbol_code) || (n1 && n1.summary && n1.summary.symbol_code) || '';
    const mm = n1 && n1.details && n1.details.precipitation_amount;
    if (typeof mm === 'number') { rain += mm; if (mm >= 0.2) wetHours.push(hourOf(t)); }
  }
  if (now == null) return null;
  return {
    now: Math.round(now), high: Math.round(high), low: Math.round(low), rainMm: Math.round(rain * 10) / 10,
    rainFrom: wetHours.length ? wetHours[0] : null, sky: describe(symbol), symbol,
  };
}

export async function handleWeather(request, env, url, json) {
  const cf = request.cf || {};
  let lat = Number(url.searchParams.get('lat')), lon = Number(url.searchParams.get('lon'));
  let place = String(url.searchParams.get('place') || '').slice(0, 60);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) {
    lat = Number(cf.latitude); lon = Number(cf.longitude); place = place || cf.city || '';
  }
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return json({ error: "Couldn't tell where you are." }, 422, request);
  const tz = String(url.searchParams.get('tz') || cf.timezone || 'UTC').slice(0, 60);
  const rl = n => Math.round(n * 100) / 100;   // ~1 km: better caching, and no exact location is sent on
  const api = `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${rl(lat)}&lon=${rl(lon)}`;
  let res;
  try { res = await fetch(api, { headers: { 'User-Agent': UA, Accept: 'application/json' }, cf: { cacheTtl: 1800, cacheEverything: true } }); }
  catch { return json({ error: 'The weather service could not be reached.' }, 502, request); }
  if (!res.ok) return json({ error: `The weather service answered ${res.status}.` }, 502, request);
  const s = summarize(await res.json(), tz);
  if (!s) return json({ error: 'No forecast for today.' }, 502, request);
  return json({ place, country: cf.country || '', tz, ...s, units: 'C' }, 200, request);
}
