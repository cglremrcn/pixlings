// What the time of year changes: winter eggs, the snowman the day's commits build, New Year's Eve.
// All by the person's local clock.

/** December through February. */
export const isWinter = (at: number): boolean => [11, 0, 1].includes(new Date(at).getMonth())

/** The year that began today, on January 1; null on any other day. */
export const newYear = (at: number): number | null => {
  const d = new Date(at)
  return d.getMonth() === 0 && d.getDate() === 1 ? d.getFullYear() : null
}

/** Commits in a day that finish the snowman. */
export const SNOWMAN_COMMITS = 8

/** How far the day's snowman is, 0 (bare ground) to 6 (hat and scarf). */
export const snowStage = (commits: number): number =>
  commits <= 0 ? 0 : commits === 1 ? 1 : commits === 2 ? 2 : commits <= 4 ? 3 : commits <= 6 ? 4 : commits < SNOWMAN_COMMITS ? 5 : 6
