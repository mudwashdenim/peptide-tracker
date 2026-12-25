"use client";
/** Shown when a page can't load, for example while the database is out of reach. */
export default function Problem({ reset }: { reset: () => void }) {
  return (
    <main className="wrap page"><section className="card"><h1>That didn&apos;t load</h1>
      <p className="muted">Something went wrong on the site&apos;s side. What you&apos;ve already saved is safe. Wait a moment, then try again.</p>
      <button className="btn" onClick={() => reset()}>Try again</button></section></main>
  );
}
