import crypto from "node:crypto";
import { headers } from "next/headers";

export async function getApproximateGeo() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  let ip = forwarded || h.get("x-real-ip") || "";
  // In local development only, resolve the machine's public egress IP so localhost testing can show an approximate pin.
  if (!ip && process.env.NODE_ENV !== "production") {
    try {
      const response = await fetch("https://api.ipify.org?format=json", { cache: "no-store", signal: AbortSignal.timeout(2500) });
      const data = await response.json();
      if (typeof data.ip === "string") ip = data.ip;
    } catch { /* leave location unavailable when the lookup service cannot be reached */ }
  }
  const isPrivateIp = (value: string) => {
    const normalized = value.toLowerCase().replace(/^::ffff:/, "");
    return !normalized || normalized === "::1" || normalized === "localhost" ||
      /^(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(normalized) ||
      /^fe80:/i.test(normalized) || /^fc[0-9a-f]{2}:/i.test(normalized);
  };
  // Localhost/proxy-private addresses are not geolocatable. In development only,
  // resolve the machine's public egress IP so an opted-in test visitor can be plotted.
  if (isPrivateIp(ip) && process.env.NODE_ENV !== "production") {
    try {
      const response = await fetch("https://api.ipify.org?format=json", { cache: "no-store", signal: AbortSignal.timeout(2500) });
      const data = await response.json();
      if (typeof data.ip === "string") ip = data.ip;
    } catch { /* keep the private address; the caller will show location unavailable */ }
  }
  const privateIp = isPrivateIp(ip);
  const ipHash = ip ? crypto.createHash("sha256").update(ip + (process.env.SESSION_SECRET || "local")).digest("hex") : null;

  if (privateIp) return { city: "Local network", region: null, country: null, latitude: null, longitude: null, ipHash };

  try {
    const response = await fetch(`https://ipwho.is/${encodeURIComponent(ip)}`, { cache: "no-store", signal: AbortSignal.timeout(3500) });
    const data = await response.json();
    if (!data.success) throw new Error("IP lookup failed");
    return {
      city: data.city || null,
      region: data.region || null,
      country: data.country || null,
      latitude: typeof data.latitude === "number" ? data.latitude : null,
      longitude: typeof data.longitude === "number" ? data.longitude : null,
      ipHash
    };
  } catch {
    // Secondary provider: keep opted-in location plotting working if the primary lookup is unavailable.
    try {
      const response = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city,lat,lon`, { cache: "no-store", signal: AbortSignal.timeout(3500) });
      const data = await response.json();
      if (data.status === "success" && typeof data.lat === "number" && typeof data.lon === "number") {
        return { city: data.city || null, region: data.regionName || null, country: data.country || null, latitude: data.lat, longitude: data.lon, ipHash };
      }
    } catch { /* both geolocation providers failed */ }
    return { city: "Location unavailable", region: null, country: null, latitude: null, longitude: null, ipHash };
  }
}
