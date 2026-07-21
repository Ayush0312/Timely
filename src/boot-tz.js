// Pin the process timezone to India (IST) so "today", timestamps, and week/month
// boundaries are ALWAYS Indian time — completely independent of the host machine's clock.
// Imported first in server.js. (All users are in India; if a different zone is ever
// needed, change it here — it is deliberately not driven by the ambient TZ env.)
process.env.TZ = 'Asia/Kolkata';
