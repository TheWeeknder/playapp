/** Counts requests made in this run, printed at exit (to watch the unpublished rate limits). */
export const callCounts = {
  api: 0, // api.spotify.com requests, retries included
  token: 0, // accounts.spotify.com/api/token requests (login, refresh)
};
