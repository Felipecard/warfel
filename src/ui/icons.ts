const paths = {
  population: '<circle cx="9" cy="7" r="3.5"/><path d="M2 20v-2a7 6 0 0 1 14 0v2ZM16 4a3.5 3.5 0 0 1 0 7m2 2q4 1 4 5v2h-3"/>',
  book: '<path d="M12 6q-5-4-10-2v15q5-2 10 2 5-4 10-2V4q-5-2-10 2v15"/>',
  expand: '<path d="M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6"/>',
  check: '<path d="m5 12 5 5 10-11" stroke-width="3"/>',
  arrow: '<path d="m6 9 6 6 6-6"/>',
  shuffle: '<path d="M3 6h2c6 0 8 12 14 12h2m-4-4 4 4-4 4M3 18h2q2 0 4-3m5-6q2-3 5-3h2m-4-4 4 4-4 4"/>',
  swords: '<path d="m3 3 4 1 12 13-2 2L4 7Zm18 18-3-3m-3 3 6-6M14 8l3-4 4-1-1 4-4 4M9 14l-4 3 2 2 4-4m-8 6 3-3m-3-3 6 6"/>',
  pause: '<path d="M8 5v14m8-14v14" stroke-width="4"/>',
  coin: '<circle cx="12" cy="12" r="10" fill="#ba7926" stroke="#ffdf86"/><circle cx="12" cy="12" r="7" fill="#ecae35" stroke="#955720"/><path d="m12 6 4 6-4 6-4-6Z" fill="#ffe288" stroke="none"/>',
  time: '<circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/>',
  humans: '<path fill="currentColor" stroke="none" d="m12 1 2 3v5l-1 5c2-8 7-10 9-6 2 4-2 6-4 5 2-3-2-4-4 1h3v2h-3q1 3 4 2-1 4-5 0l-1 5-1-5q-4 4-5 0 3 1 4-2H7v-2h3c-2-5-6-4-4-1-2 1-6-1-4-5 2-4 7-2 9 6L10 9V4Z"/>',
  orcs: '<path fill="currentColor" stroke="none" fill-rule="evenodd" d="M1 2q1 5 6 4 5-5 10 0 5 1 6-4 0 6-4 8l-1 5 3-2q-1 5-5 6l-1 3H9l-1-3q-4-1-5-6l3 2-1-5Q1 8 1 2Zm6 8q1 6 4 2Zm10 0-4 2q3 4 4-2Zm-5 4-1 2h2Z"/>',
  elves: '<path d="M12 22V5m0 10 6-6m-6 9-6-6M12 2q-3 5-9 7 1 9 9 11 8-2 9-11-6-2-9-7Z"/><path d="M6 4 4 2m14 2 2-2"/>'
}
export function icon(name: keyof typeof paths) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round" stroke-linecap="round">${paths[name]}</svg>`
}
