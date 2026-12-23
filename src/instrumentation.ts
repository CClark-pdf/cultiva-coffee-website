export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || !process.env.DATABASE_URL) return;
  const { cleanupGuests } = await import('./lib/guest-expiry');
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try { await cleanupGuests(); }
    catch { console.error('Guest checkout cleanup failed. Will retry in 30 seconds.'); }
    finally { running = false; }
  }, 30000);
  timer.unref();
}
